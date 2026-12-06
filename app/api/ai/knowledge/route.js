import prisma from '../../../lib/prisma';
import { resolveActor, recordAuditLog } from '../../../lib/auditLog';
import {
  getGeminiConfigMap,
  GeminiExecutionError,
  runMultimodalStructuredGemini,
} from '../../../lib/geminiAi';
import {
  ingestKnowledgeDoc,
  seedDefaultPartyKnowledgeIfEmpty,
} from '../../../lib/knowledgeRag';

const VALID_ROLES = new Set(['admin', 'bien_tap_vien', 'thanh_vien']);
const ALLOWED_DOC_MIME = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain', 'text/markdown']);

const EXTRACT_DOC_SCHEMA = {
  type: 'object',
  properties: {
    suggestedTitle: { type: 'string' },
    extractedText: { type: 'string', description: 'Toàn bộ nội dung văn bản trích xuất sạch, giữ nguyên đầu mục và điều khoản tiếng Việt' },
  },
  required: ['suggestedTitle', 'extractedText'],
};

export async function GET(request) {
  try {
    const actor = await resolveActor(request);
    if (!VALID_ROLES.has(actor.actorRole) || !actor.active) {
      return Response.json({ error: 'Vui lòng đăng nhập tài khoản cán bộ.' }, { status: 401 });
    }

    const cfg = await getGeminiConfigMap();
    const docs = await prisma.knowledgeDoc.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { chunks: true } },
        chunks: { select: { embeddingJson: true }, take: 1 },
      },
    });

    const formatted = docs.map((d) => ({
      id: d.id,
      title: d.title,
      category: d.category,
      sourceRef: d.sourceRef || '',
      contentPreview: d.content.slice(0, 220),
      contentLength: d.content.length,
      chunkCount: d._count.chunks,
      hasEmbeddings: Boolean(d.chunks?.[0]?.embeddingJson),
      active: d.active,
      createdBy: d.createdBy || '',
      createdAt: d.createdAt,
    }));

    return Response.json({
      ragEnabled: cfg.ragEnabled,
      docs: formatted,
    });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin' || !actor.active) {
      return Response.json(
        { error: 'Chỉ Quản trị viên (Admin) mới có quyền thêm hoặc nạp Kho tri thức quy định.' },
        { status: 403 }
      );
    }

    const cfg = await getGeminiConfigMap();
    const contentType = request.headers.get('content-type') || '';

    // 1. Multipart upload (.txt, .md, .pdf, image)
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      let title = String(formData.get('title') || '').trim();
      const category = String(formData.get('category') || 'Quy định chung').trim();
      const sourceRef = String(formData.get('sourceRef') || '').trim();

      if (!file || typeof file.arrayBuffer !== 'function') {
        return Response.json({ error: 'Vui lòng chọn tệp tài liệu để tải lên.' }, { status: 400 });
      }

      const fileName = String(file.name || 'document');
      const mimeType = String(file.type || '').toLowerCase() ||
        (fileName.endsWith('.md') ? 'text/markdown' : fileName.endsWith('.txt') ? 'text/plain' : '');

      const buf = Buffer.from(await file.arrayBuffer());
      if (buf.length > 8 * 1024 * 1024) {
        return Response.json({ error: 'Kích thước tài liệu tối đa 8 MB.' }, { status: 400 });
      }

      let finalContent = '';
      if (mimeType === 'text/plain' || mimeType === 'text/markdown' || fileName.endsWith('.txt') || fileName.endsWith('.md')) {
        finalContent = buf.toString('utf8').trim();
        if (!title) title = fileName.replace(/\.(txt|md)$/i, '');
      } else if (ALLOWED_DOC_MIME.has(mimeType) || fileName.endsWith('.pdf')) {
        if (!cfg.enabled || !cfg.hasApiKey) {
          return Response.json(
            { error: 'Cần bật Trợ lý Gemini AI và có API Key để trích xuất văn bản từ file PDF/ảnh.' },
            { status: 400 }
          );
        }
        const effectiveMime = mimeType || 'application/pdf';
        const aiExtract = await runMultimodalStructuredGemini({
          apiKey: cfg.apiKey,
          model: cfg.fastModel,
          preferFast: true,
          autoFallback: cfg.autoFallback,
          systemInstruction:
            'Hãy trích xuất toàn bộ nội dung văn bản tiếng Việt từ tài liệu PDF/ảnh được cung cấp, giữ nguyên các mục, điều khoản, số liệu thời hạn.',
          promptText: `Trích xuất nội dung đầy đủ từ tệp "${fileName}" phục vụ kho tra cứu nghiệp vụ phát triển Đảng.`,
          files: [{ mimeType: effectiveMime, base64: buf.toString('base64'), name: fileName }],
          schema: EXTRACT_DOC_SCHEMA,
          validateData: (d) =>
            d && String(d.extractedText || '').trim().length >= 20
              ? { ok: true }
              : { ok: false, reason: 'Không trích xuất đủ văn bản từ tệp.' },
        });
        finalContent = String(aiExtract.data.extractedText || '').trim();
        if (!title) title = String(aiExtract.data.suggestedTitle || fileName.replace(/\.pdf$/i, '')).trim();
      } else {
        return Response.json(
          { error: 'Chỉ hỗ trợ tệp TXT, MD, PDF hoặc ảnh JPG/PNG/WEBP.' },
          { status: 400 }
        );
      }

      if (!finalContent) {
        return Response.json({ error: 'Nội dung tài liệu trống.' }, { status: 400 });
      }

      const created = await ingestKnowledgeDoc({
        title: title || fileName,
        category,
        sourceRef: sourceRef || fileName,
        content: finalContent,
        createdBy: actor.actorName || 'Admin',
        apiKey: cfg.enabled && cfg.hasApiKey ? cfg.apiKey : '',
      });

      await recordAuditLog({
        module: 'ai',
        action: 'rag',
        entityId: created.id,
        entityName: created.title,
        actor,
        summary: `Tải tài liệu RAG "${created.title}" (${created._count.chunks} đoạn)`,
      });

      return Response.json({ success: true, doc: created });
    }

    // 2. JSON body: seed defaults or add text doc
    const body = await request.json().catch(() => ({}));
    if (body?.action === 'seed') {
      const res = await seedDefaultPartyKnowledgeIfEmpty({
        createdBy: actor.actorName || 'Admin',
        apiKey: cfg.enabled && cfg.hasApiKey ? cfg.apiKey : '',
      });
      if (res.seeded) {
        await recordAuditLog({
          module: 'ai',
          action: 'rag',
          entityName: 'Kho tri thức mặc định',
          actor,
          summary: `Nạp ${res.count} tài liệu quy định phát triển Đảng mặc định vào Kho tri thức RAG`,
        });
      }
      return Response.json({ success: true, ...res });
    }

    const title = String(body?.title || '').trim();
    const category = String(body?.category || 'Quy định chung').trim();
    const sourceRef = String(body?.sourceRef || '').trim();
    const content = String(body?.content || '').trim();

    if (!title || !content) {
      return Response.json({ error: 'Vui lòng nhập tiêu đề và nội dung tài liệu.' }, { status: 400 });
    }

    const created = await ingestKnowledgeDoc({
      title,
      category,
      sourceRef,
      content,
      createdBy: actor.actorName || 'Admin',
      apiKey: cfg.enabled && cfg.hasApiKey ? cfg.apiKey : '',
    });

    await recordAuditLog({
      module: 'ai',
      action: 'rag',
      entityId: created.id,
      entityName: created.title,
      actor,
      summary: `Thêm tài liệu RAG "${created.title}" (${created._count.chunks} đoạn)`,
    });

    return Response.json({ success: true, doc: created });
  } catch (err) {
    if (err instanceof GeminiExecutionError) {
      return Response.json({ error: err.message, errorCode: err.errorCode }, { status: err.status });
    }
    return Response.json({ error: `Lỗi quản lý Kho tri thức RAG: ${err.message}` }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const actor = await resolveActor(request);
    if (actor.actorRole !== 'admin' || !actor.active) {
      return Response.json({ error: 'Chỉ Quản trị viên mới được xóa tài liệu RAG.' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = String(searchParams.get('id') || '').trim();
    if (!id) {
      return Response.json({ error: 'Thiếu ID tài liệu.' }, { status: 400 });
    }

    const existing = await prisma.knowledgeDoc.findUnique({ where: { id } });
    if (!existing) {
      return Response.json({ error: 'Không tìm thấy tài liệu.' }, { status: 404 });
    }

    await prisma.knowledgeDoc.delete({ where: { id } });

    await recordAuditLog({
      module: 'ai',
      action: 'rag',
      entityId: id,
      entityName: existing.title,
      actor,
      summary: `Xóa tài liệu RAG "${existing.title}"`,
    });

    return Response.json({ success: true });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
}
