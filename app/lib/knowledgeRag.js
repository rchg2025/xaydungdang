// =============================================
// RAG Knowledge Base Helpers for Party Development Regulations
// =============================================

import { GoogleGenAI } from '@google/genai';
import prisma from './prisma';
import { normalizeVietnamese } from './textUtils';

export const DEFAULT_PARTY_KNOWLEDGE_DOCS = [
  {
    title: 'Quy trình tiếp nhận & xử lý hồ sơ kết nạp Đảng (9–10 bước)',
    category: 'Quy trình nghiệp vụ',
    sourceRef: 'Quy trình chuẩn Đảng bộ Phường Chánh Hưng',
    content: `Hệ thống theo dõi quy trình kết nạp Đảng viên qua từng bước tuần tự (tùy cấu hình quy trình mẫu 9 hoặc 10 bước trên hệ thống):
1. Giới thiệu cảm tình Đảng / Nộp đơn xin vào Đảng: Quần chúng ưu tú được tổ chức đoàn thể hoặc Chi bộ phát hiện, bồi dưỡng và làm đơn tự nguyện xin vào Đảng.
2. Học lớp bồi dưỡng nhận thức về Đảng: Quần chúng tham gia lớp nhận thức về Đảng và được cấp Giấy chứng nhận (có giá trị trong vòng 60 tháng / 5 năm kể từ ngày cấp).
3. Viết lý lịch của người xin vào Đảng và phân công Đảng viên chính thức theo dõi, giúp đỡ.
4. Thẩm tra, xác minh lý lịch của người xin vào Đảng tại các địa phương/cơ quan liên quan theo quy định.
5. Chi bộ tổ chức xét, lấy ý kiến nơi cư trú/công tác và ra Nghị quyết đề nghị kết nạp Đảng viên.
6. Đảng ủy cơ sở xem xét, thẩm định hồ sơ và đề nghị Ban Thường vụ Đảng ủy cấp trên xét duyệt.
7. Ban Thường vụ Đảng ủy cấp trên xét duyệt, ra Quyết định kết nạp Đảng viên.
8. Chi bộ tổ chức Lễ kết nạp Đảng viên mới theo đúng nghi thức Điều lệ Đảng.
9. Theo dõi giai đoạn Đảng viên dự bị (12 tháng) và làm thủ tục xét công nhận Đảng viên chính thức khi hết thời gian dự bị.`,
  },
  {
    title: 'Thời hạn Giấy chứng nhận học lớp Nhận thức về Đảng (60 tháng)',
    category: 'Quy định thời hạn',
    sourceRef: 'Hướng dẫn thi hành Điều lệ Đảng',
    content: `Giấy chứng nhận đã học lớp bồi dưỡng nhận thức về Đảng có giá trị sử dụng trong thời hạn 60 tháng (05 năm) kể từ ngày cấp giấy chứng nhận.
- Trên phần mềm, khi nhập "Thời gian học lớp nhận thức Đảng" theo định dạng ngày/tháng/năm, hệ thống tự động tính "Thời gian hết hạn" cộng thêm 05 năm.
- Trường hợp hồ sơ có giấy chứng nhận còn dưới 06 tháng (<= 180 ngày) đến ngày hết hạn sẽ được gắn cảnh báo "Sắp hết hạn" để Chi bộ và Văn phòng Đảng ủy ưu tiên đôn đốc hoàn thiện thủ tục kết nạp trước khi quá hạn.
- Nếu quá 60 tháng kể từ ngày được cấp giấy chứng nhận mà Chi bộ chưa tổ chức kết nạp được, quần chúng phải học lại lớp bồi dưỡng nhận thức về Đảng để được cấp giấy chứng nhận mới theo quy định trước khi xem xét kết nạp.`,
  },
  {
    title: 'Thẩm tra, xác minh lý lịch người xin vào Đảng',
    category: 'Hồ sơ & Thẩm tra',
    sourceRef: 'Quy định thi hành Điều lệ Đảng',
    content: `Hồ sơ lý lịch của người xin vào Đảng phải được khai trung thực, đầy đủ, rõ ràng các giai đoạn lịch sử bản thân và gia đình (cha mẹ đẻ, cha mẹ nuôi/người nuôi dưỡng, vợ/chồng, anh chị em ruột...).
- Việc thẩm tra, xác minh lý lịch do Chi bộ hoặc cấp ủy cơ sở cử Đảng viên đi thẩm tra hoặc gửi công văn xác minh đến cấp ủy nơi cư trú, nơi làm việc hoặc quê quán theo đúng phân cấp.
- Văn bản xác nhận thẩm tra lý lịch phải có chữ ký của người có thẩm quyền và đóng dấu xác nhận của cấp ủy có thẩm quyền.
- Nếu hồ sơ bị trả lại hoặc thiếu xác minh, cần ghi rõ lý do bổ sung vào phần ghi chú bước để Chi bộ kịp thời hoàn thiện.`,
  },
  {
    title: 'Thời gian Đảng viên dự bị (12 tháng) và chuyển Đảng chính thức',
    category: 'Đảng viên dự bị',
    sourceRef: 'Điều 5 Điều lệ Đảng Cộng sản Việt Nam',
    content: `Người được kết nạp vào Đảng phải trải qua thời kỳ dự bị 12 tháng, tính từ ngày Chi bộ tổ chức Lễ kết nạp.
- Trong thời gian dự bị, Chi bộ tiếp tục phân công Đảng viên chính thức theo dõi, giúp đỡ và sinh hoạt định kỳ.
- Khi hết thời gian dự bị 12 tháng, Chi bộ tổ chức xét công nhận Đảng viên chính thức; nếu đủ tư cách thì đề nghị cấp ủy có thẩm quyền quyết định công nhận chính thức.
- Trường hợp Đảng viên dự bị chuyển sinh hoạt Đảng sang đơn vị khác trong thời gian dự bị thì cấp ủy nơi tiếp nhận tiếp tục theo dõi đủ 12 tháng để xét chuyển chính thức theo quy định.`,
  },
  {
    title: 'Hướng dẫn tra cứu và phân quyền theo dõi tiến độ trên hệ thống',
    category: 'Hướng dẫn sử dụng',
    sourceRef: 'Tài liệu vận hành hệ thống Xây dựng Đảng',
    content: `Quy tắc tra cứu và sử dụng dữ liệu trên Hệ thống Theo dõi tiến độ phát triển Đảng:
- Trang Tra cứu công khai (/): Quần chúng có thể nhập số CCCD (12 số), Họ và tên (hỗ trợ không dấu) hoặc chọn Chi bộ/Đảng bộ để theo dõi nhanh bước hiện tại của hồ sơ.
- Tài khoản Thành viên (thanh_vien): Khi đăng nhập vào Quản trị hoặc sử dụng Chatbox AI, hệ thống tự động giới hạn chỉ hiển thị và tra cứu các hồ sơ thuộc đúng đơn vị Chi bộ/Đảng bộ được cấp tài khoản.
- Tài khoản Biên tập viên (bien_tap_vien) và Quản trị viên (admin): Theo dõi tổng hợp toàn Đảng bộ, cập nhật tiến độ từng bước (chờ gửi thông báo email tự động cho Chi bộ), xuất báo cáo Excel và sử dụng các công cụ trợ lý Gemini AI.`,
  },
];

export function chunkKnowledgeText(rawText, docTitle = '') {
  const clean = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  const paragraphs = clean.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks = [];
  let buffer = '';
  let currentHeading = docTitle || '';

  const flush = () => {
    const txt = buffer.trim();
    if (txt) {
      chunks.push({ heading: currentHeading, content: txt });
      buffer = '';
    }
  };

  for (const para of paragraphs) {
    const firstLine = para.split('\n')[0].trim();
    if (/^(?:#{1,3}\s+|[IVX]+\.\s+|\d+\.\s+[A-ZÀ-Ỹ])/.test(firstLine) && firstLine.length < 110) {
      if (buffer.length > 350) flush();
      currentHeading = firstLine.replace(/^#{1,3}\s+/, '');
    }

    if (buffer.length + para.length + 2 > 850 && buffer.length > 0) {
      flush();
    }

    if (para.length > 900) {
      // Split overly long single paragraph safely by lines or sentences
      const lines = para.split('\n');
      for (const line of lines) {
        if (buffer.length + line.length + 1 > 850 && buffer.length > 0) {
          flush();
        }
        buffer = buffer ? `${buffer}\n${line}` : line;
      }
      flush();
    } else {
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    }
  }
  flush();

  return chunks;
}

export async function embedTextsWithFallback(apiKey, texts = []) {
  if (!apiKey || !Array.isArray(texts) || texts.length === 0) return null;
  const client = new GoogleGenAI({ apiKey });
  for (const model of ['gemini-embedding-001', 'gemini-embedding-2']) {
    try {
      const resp = await client.models.embedContent({
        model,
        contents: texts,
      });
      const vecs = (resp?.embeddings || []).map((e) => e?.values || []);
      if (vecs.length === texts.length && vecs.every((v) => Array.isArray(v) && v.length > 0)) {
        return vecs;
      }
    } catch {
      // Try next embedding model or fall back to keyword retrieval gracefully
    }
  }
  return null;
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export async function ingestKnowledgeDoc({
  title,
  category = 'Quy định chung',
  sourceRef = '',
  content,
  createdBy = '',
  apiKey = '',
}) {
  const chunks = chunkKnowledgeText(content, title);
  const effectiveChunks = chunks.length > 0 ? chunks : [{ heading: title, content: String(content || '').trim() }];
  const vectors = apiKey
    ? await embedTextsWithFallback(
        apiKey,
        effectiveChunks.map((c) => `${title}\n${c.heading}\n${c.content}`)
      )
    : null;

  return prisma.knowledgeDoc.create({
    data: {
      title: String(title || '').trim(),
      category: String(category || 'Quy định chung').trim(),
      sourceRef: String(sourceRef || '').trim(),
      content: String(content || '').trim(),
      createdBy: String(createdBy || ''),
      chunks: {
        create: effectiveChunks.map((c, idx) => ({
          chunkIndex: idx,
          heading: c.heading || title,
          content: c.content,
          embeddingJson: vectors?.[idx] ? JSON.stringify(vectors[idx]) : '',
        })),
      },
    },
    include: {
      _count: { select: { chunks: true } },
    },
  });
}

export async function seedDefaultPartyKnowledgeIfEmpty({ createdBy = 'Hệ thống', apiKey = '' } = {}) {
  const existing = await prisma.knowledgeDoc.count();
  if (existing > 0) return { seeded: false, count: existing };

  for (const item of DEFAULT_PARTY_KNOWLEDGE_DOCS) {
    await ingestKnowledgeDoc({
      ...item,
      createdBy,
      apiKey,
    });
  }
  return { seeded: true, count: DEFAULT_PARTY_KNOWLEDGE_DOCS.length };
}

export async function retrieveKnowledgeChunks(query, { apiKey = '', topK = 4 } = {}) {
  const chunks = await prisma.knowledgeChunk.findMany({
    where: { doc: { active: true } },
    include: {
      doc: {
        select: { id: true, title: true, category: true, sourceRef: true },
      },
    },
  });

  if (chunks.length === 0) return [];

  const normQuery = normalizeVietnamese(query);
  const queryTokens = normQuery
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  const hasAnyEmbedding = chunks.some((c) => c.embeddingJson && c.embeddingJson.length > 10);
  let queryVec = null;
  if (hasAnyEmbedding && apiKey) {
    const vecs = await embedTextsWithFallback(apiKey, [query]);
    if (vecs && vecs[0]) queryVec = vecs[0];
  }

  const scored = chunks.map((ch) => {
    const haystack = normalizeVietnamese(`${ch.doc.title} ${ch.heading || ''} ${ch.content}`);
    let kwHits = 0;
    for (const tok of queryTokens) {
      if (haystack.includes(tok)) kwHits += 1;
    }
    const kwScore = queryTokens.length > 0 ? kwHits / queryTokens.length : 0;

    let vecScore = 0;
    if (queryVec && ch.embeddingJson) {
      try {
        const parsed = JSON.parse(ch.embeddingJson);
        vecScore = Math.max(0, cosineSimilarity(queryVec, parsed));
      } catch {
        vecScore = 0;
      }
    }

    const totalScore = queryVec ? vecScore * 0.65 + kwScore * 0.35 : kwScore;
    return {
      chunkId: ch.id,
      docId: ch.doc.id,
      title: ch.doc.title,
      category: ch.doc.category,
      sourceRef: ch.doc.sourceRef || ch.doc.category,
      heading: ch.heading || '',
      content: ch.content,
      score: Number(totalScore.toFixed(4)),
    };
  });

  return scored
    .filter((item) => item.score > 0.08)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
