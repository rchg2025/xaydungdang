'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  createKnowledgeDoc,
  deleteKnowledgeDoc,
  fetchKnowledgeDocs,
  seedDefaultKnowledgeDocs,
} from '../lib/apiClient';
import { formatDateDDMMYYYY } from '../lib/dateUtils';
import SmartCombobox from './SmartCombobox';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';

const CATEGORY_OPTIONS = [
  'Quy định chung',
  'Quy trình nghiệp vụ',
  'Quy định thời hạn',
  'Hồ sơ & Thẩm tra',
  'Đảng viên dự bị',
  'Hướng dẫn sử dụng',
];

export default function AiKnowledgePanel({ onAlert }) {
  const [loading, setLoading] = useState(true);
  const [docs, setDocs] = useState([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [seeding, setSeeding] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [mode, setMode] = useState('text'); // 'text' | 'file'

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Quy định chung');
  const [sourceRef, setSourceRef] = useState('');
  const [content, setContent] = useState('');
  const [uploadFile, setUploadFile] = useState(null);

  const loadDocs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchKnowledgeDocs();
      setDocs(Array.isArray(res.docs) ? res.docs : []);
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [onAlert]);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const res = await seedDefaultKnowledgeDocs();
      onAlert?.({
        type: 'success',
        message: res.seeded
          ? `Đã nạp ${res.count} tài liệu quy định phát triển Đảng chuẩn!`
          : `Kho tri thức đã có ${res.count} tài liệu.`,
      });
      await loadDocs();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setSeeding(false);
    }
  };

  const handleAddDoc = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === 'file') {
        if (!uploadFile) throw new Error('Vui lòng chọn tệp tài liệu.');
        const fd = new FormData();
        fd.append('file', uploadFile);
        if (title.trim()) fd.append('title', title.trim());
        fd.append('category', category);
        if (sourceRef.trim()) fd.append('sourceRef', sourceRef.trim());
        await createKnowledgeDoc(fd);
      } else {
        await createKnowledgeDoc({
          title,
          category,
          sourceRef,
          content,
        });
      }
      onAlert?.({ type: 'success', message: 'Đã thêm tài liệu vào Kho tri thức RAG!' });
      setTitle('');
      setSourceRef('');
      setContent('');
      setUploadFile(null);
      await loadDocs();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (doc) => {
    try {
      await deleteKnowledgeDoc(doc.id);
      onAlert?.({ type: 'success', message: `Đã xóa "${doc.title}" khỏi Kho tri thức.` });
      await loadDocs();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h4 style={{ margin: 0 }}>📚 Kho Tri thức Quy định Phát triển Đảng (RAG)</h4>
          <p style={{ margin: '4px 0 0', fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
            Lưu trữ văn bản Điều lệ Đảng, hướng dẫn nghiệp vụ và quy trình nội bộ để Chatbox AI trả lời có trích dẫn nguồn chính xác.
          </p>
        </div>
        {docs.length === 0 && (
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={handleSeed}
            disabled={seeding}
          >
            {seeding ? '⏳ Đang nạp...' : '🌱 Nạp 5 tài liệu nghiệp vụ chuẩn'}
          </button>
        )}
      </div>

      {/* Add Document Form */}
      <form
        onSubmit={handleAddDoc}
        style={{
          padding: '1rem',
          borderRadius: '10px',
          background: 'var(--color-bg-secondary)',
          border: '1px solid var(--color-border)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '0.85rem' }}>
          <strong style={{ fontSize: 'var(--text-sm)' }}>➕ Thêm văn bản / tài liệu mới</strong>
          <div className="dashboard-segmented">
            <button
              type="button"
              className={`dashboard-seg-btn ${mode === 'text' ? 'active' : ''}`}
              onClick={() => setMode('text')}
            >
              Nhập / Dán văn bản
            </button>
            <button
              type="button"
              className={`dashboard-seg-btn ${mode === 'file' ? 'active' : ''}`}
              onClick={() => setMode('file')}
            >
              Tải PDF / Ảnh / TXT
            </button>
          </div>
        </div>

        <div className="danhmuc-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem' }}>
          <div className="form-group">
            <label>Tiêu đề văn bản {mode === 'text' ? '*' : '(tự nhận nếu để trống)'}</label>
            <input
              type="text"
              className="form-input"
              required={mode === 'text'}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Hướng dẫn 01-HD/TW về thủ tục kết nạp..."
            />
          </div>
          <div className="form-group">
            <label>Nhóm nội dung</label>
            <SmartCombobox
              allowCustom
              options={CATEGORY_OPTIONS}
              value={category}
              onChange={(val) => setCategory(val || 'Quy định chung')}
            />
          </div>
          <div className="form-group">
            <label>Số hiệu / Nguồn trích dẫn</label>
            <input
              type="text"
              className="form-input"
              value={sourceRef}
              onChange={(e) => setSourceRef(e.target.value)}
              placeholder="VD: Hướng dẫn 01-HD/TW, Điều 4 Điều lệ Đảng"
            />
          </div>
        </div>

        {mode === 'file' ? (
          <div className="form-group">
            <label>Chọn tệp PDF, ảnh chụp văn bản hoặc file .TXT/.MD (tối đa 8 MB)</label>
            <input
              type="file"
              className="form-input"
              accept=".pdf,.txt,.md,image/png,image/jpeg,image/webp"
              onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
            />
          </div>
        ) : (
          <div className="form-group">
            <label>Nội dung chi tiết *</label>
            <textarea
              rows={4}
              className="form-input"
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Dán nội dung điều khoản, hướng dẫn nghiệp vụ tại đây..."
            />
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-sm btn-primary" disabled={submitting}>
            {submitting ? '⏳ Đang xử lý & lập chỉ mục...' : '💾 Lưu vào Kho tri thức RAG'}
          </button>
        </div>
      </form>

      {/* Docs List */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--color-text-muted)' }}>
          ⏳ Đang tải danh sách tài liệu...
        </div>
      ) : docs.length === 0 ? (
        <div className="empty-state" style={{ padding: '1.5rem' }}>
          <p>Chưa có tài liệu nào trong Kho tri thức RAG. Bạn có thể bấm <strong>Nạp 5 tài liệu nghiệp vụ chuẩn</strong> ở trên hoặc thêm văn bản mới.</p>
        </div>
      ) : (() => {
        const effSize = pageSize >= docs.length ? Math.max(1, docs.length) : pageSize;
        const totalPages = Math.max(1, Math.ceil(docs.length / effSize));
        const safePage = Math.min(page, totalPages);
        const pagedDocs = docs.slice((safePage - 1) * effSize, safePage * effSize);
        return (
        <>
        <div className="data-table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Tiêu đề tài liệu</th>
                <th>Nhóm / Nguồn trích dẫn</th>
                <th>Phân đoạn (Chunks)</th>
                <th>Ngày tạo</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {pagedDocs.map((d) => (
                <tr key={d.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{d.title}</div>
                    <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                      {d.contentPreview}...
                    </div>
                  </td>
                  <td style={{ fontSize: 'var(--text-xs)' }}>
                    <div><strong>{d.category}</strong></div>
                    {d.sourceRef && <div style={{ color: 'var(--color-text-muted)' }}>{d.sourceRef}</div>}
                  </td>
                  <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>
                    <span>{d.chunkCount} đoạn</span>
                    <div style={{ fontSize: '11px', color: d.hasEmbeddings ? '#16a34a' : 'var(--color-text-muted)' }}>
                      {d.hasEmbeddings ? '✅ Vector + Từ khóa' : '🔤 Từ khóa'}
                    </div>
                  </td>
                  <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>
                    {formatDateDDMMYYYY(d.createdAt)}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-xs btn-secondary"
                      style={{ color: '#ef4444' }}
                      onClick={() => handleDelete(d)}
                    >
                      🗑️ Xóa
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination
          page={safePage}
          totalItems={docs.length}
          pageSize={pageSize}
          unitLabel="tài liệu"
          onPage={setPage}
          onPageSizeChange={(next) => { setPageSize(next); setPage(1); }}
        />
        </>
        );
      })()}
    </div>
  );
}
