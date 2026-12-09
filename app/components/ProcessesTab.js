'use client';

import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import {
  fetchGeminiAiStatus,
  updateProcessStepAPI,
  getCurrentStep,
  fetchStepRequestsAPI,
  reviewStepRequestAPI,
  getApplicantDocumentFileUrl,
  sendZaloNoticeAPI,
} from '../lib/apiClient';
import { sendChiBoStatusNotification } from '../lib/emailService';
import { STATUS_LABELS, STATUSES } from '../lib/constants';
import { DEFAULT_SMART_FILTERS, filterApplicants, getApplicantStatus, isApprovedApplicant } from '../lib/applicantFilters';
import { getProbationMeta } from '../lib/dateUtils';
import { getStepSlaInfo, buildQuickZaloReminderPayload } from '../lib/notificationService';
import { evaluateApplicantDocCompleteness, evaluateStepDocChecklist, parseRequiredDocTypes } from '../lib/docChecklist';
import SmartFilterBar from './SmartFilterBar';
import SmartCombobox from './SmartCombobox';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';

const HistoryModal = dynamic(() => import('./HistoryModal'), { ssr: false });
const ProcessAiModals = dynamic(() => import('./ProcessAiModals'), { ssr: false });
const ApplicantDocumentsModal = dynamic(() => import('./ApplicantDocumentsModal'), { ssr: false });
const PartyFormsDocxModal = dynamic(() => import('./PartyFormsDocxModal'), { ssr: false });

// =============================================
// Processes Tab — quản lý quy trình từng quần chúng
// =============================================
export default function ProcessesTab({
  applicants,
  chiBoList = [],
  processTemplates = [],
  userIsAdmin,
  currentUser,
  onAlert,
  onReload,
  notificationFocus = null,
  onClearNotificationFocus,
}) {
  const templateSlaMap = useMemo(
    () => new Map((processTemplates || []).map((t) => [t.soThuTu, Number(t.slaDays || 0)])),
    [processTemplates]
  );
  const templateReqDocsMap = useMemo(
    () => new Map((processTemplates || []).map((t) => [t.soThuTu, parseRequiredDocTypes(t.requiredDocTypes)])),
    [processTemplates]
  );
  const [filters, setFilters] = useState({ ...DEFAULT_SMART_FILTERS });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [expandedId, setExpandedId] = useState(null);
  const [editingStep, setEditingStep] = useState(null); // { applicantId, soThuTu, value, lyDo }
  const [isUpdating, setIsUpdating] = useState(false);
  const [historyTarget, setHistoryTarget] = useState(null);
  const [aiStatus, setAiStatus] = useState({ enabled: false, configured: false, draftingEnabled: false, ocrEnabled: false });
  const [emailAiTarget, setEmailAiTarget] = useState(null);
  const [precheckTarget, setPrecheckTarget] = useState(null);
  const [precheckSeedDocs, setPrecheckSeedDocs] = useState({ docIds: [], step: '' });
  const [docApplicant, setDocApplicant] = useState(null);
  const [formDocxApplicant, setFormDocxApplicant] = useState(null);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [reviewBusyId, setReviewBusyId] = useState('');
  const [reviewNotes, setReviewNotes] = useState({});
  const [zaloSendingId, setZaloSendingId] = useState('');
  const lastFocusNonceRef = useRef(0);

  useEffect(() => {
    if (!notificationFocus || notificationFocus.targetTab !== 'processes') return;
    if (lastFocusNonceRef.current === notificationFocus.nonce) return;
    lastFocusNonceRef.current = notificationFocus.nonce;

    const targetApp = (applicants || []).find((a) => a.id === notificationFocus.applicantId);
    const searchName = targetApp?.hoTen || notificationFocus.hoTen || '';
    const nextFilters = {
      ...DEFAULT_SMART_FILTERS,
      searchTerm: searchName,
    };

    Promise.resolve().then(() => {
      setFilters(nextFilters);
      setPage(1);
      if (notificationFocus.applicantId) {
        setExpandedId(notificationFocus.applicantId);
      }
      onClearNotificationFocus?.();
      setTimeout(() => {
        if (notificationFocus.applicantId) {
          document
            .getElementById(`process-card-${notificationFocus.applicantId}`)
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 120);
    });
  }, [notificationFocus, applicants, onClearNotificationFocus]);

  const canReviewRequests = currentUser?.role === 'admin' || currentUser?.role === 'bien_tap_vien';

  const loadPendingRequests = useCallback(async () => {
    if (!canReviewRequests) return;
    try {
      const rows = await fetchStepRequestsAPI({ status: 'pending' });
      setPendingRequests(Array.isArray(rows) ? rows : []);
    } catch {
      // ignore background error
    }
  }, [canReviewRequests]);

  useEffect(() => {
    loadPendingRequests();
  }, [loadPendingRequests, applicants]);

  const handleReviewStepRequest = async (reqId, decision) => {
    setReviewBusyId(reqId);
    try {
      await reviewStepRequestAPI(reqId, decision, reviewNotes[reqId] || '');
      onAlert({
        type: 'success',
        message: decision === 'approve'
          ? 'Đã duyệt đề nghị và cập nhật bước quy trình!'
          : 'Đã từ chối đề nghị chuyển bước.',
      });
      await loadPendingRequests();
      onReload();
    } catch (err) {
      onAlert({ type: 'error', message: err.message || 'Xử lý đề nghị thất bại' });
    } finally {
      setReviewBusyId('');
    }
  };

  const handleQuickZaloNotice = async (applicant) => {
    setZaloSendingId(applicant.id);
    try {
      const payload = buildQuickZaloReminderPayload(applicant, processTemplates);
      const res = await sendZaloNoticeAPI(payload);
      onAlert({ type: 'success', message: res.message || `Đã gửi nhắc Zalo cho ${applicant.hoTen}!` });
    } catch (err) {
      onAlert({ type: 'error', message: err.message || 'Gửi nhắc Zalo thất bại' });
    } finally {
      setZaloSendingId('');
    }
  };

  useEffect(() => {
    let cancelled = false;
    fetchGeminiAiStatus()
      .then((st) => {
        if (!cancelled && st) setAiStatus(st);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const handleFiltersChange = (next) => {
    setFilters(next);
    setPage(1);
  };

  // Sort newest first + smart filter (only approved files can proceed through workflow)
  const sorted = useMemo(
    () =>
      [...(applicants || [])]
        .filter(isApprovedApplicant)
        .sort((a, b) => new Date(b.ngayTao) - new Date(a.ngayTao)),
    [applicants]
  );
  const filtered = useMemo(() => filterApplicants(sorted, filters), [sorted, filters]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleUpdateStep = async (applicantId, soThuTu, trangThai, lyDo = '') => {
    if (trangThai === STATUSES.DA_NHAN_PHAN_HOI) {
      const targetApp = (applicants || []).find((x) => x.id === applicantId);
      const reqTypes = templateReqDocsMap.get(soThuTu) || [];
      if (targetApp && reqTypes.length > 0) {
        const chk = evaluateStepDocChecklist({ documents: targetApp.documents || [], requiredDocTypes: reqTypes });
        if (chk.missingLabels.length > 0) {
          const ok = window.confirm(
            `Bước ${soThuTu} còn thiếu ${chk.missingLabels.length} giấy tờ bắt buộc trên Hồ sơ số:\n• ${chk.missingLabels.join('\n• ')}\n\nBạn vẫn muốn đánh dấu "Đã xong"?`
          );
          if (!ok) return;
        }
      }
    }
    setIsUpdating(true);
    try {
      const ghiChu = trangThai === STATUSES.HUY_HO_SO && lyDo.trim()
        ? `Lý do từ chối: ${lyDo.trim()}`
        : lyDo.trim();
      const updatedApplicant = await updateProcessStepAPI(applicantId, soThuTu, trangThai, ghiChu, currentUser?.hoTen || '');
      
      // Update local state instantly and hide input
      onAlert({ type: 'success', message: `Đã cập nhật bước ${soThuTu}!` });
      setEditingStep(null);
      setIsUpdating(false);
      onReload(); // reload parent
      
      // Send email notification dynamically IN THE BACKGROUND (without await)
      const stepObj = (updatedApplicant.quyTrinh || []).find(s => s.soThuTu === soThuTu);
      if (stepObj) {
        const overallStatus = getApplicantStatus(updatedApplicant);
        sendChiBoStatusNotification(
            updatedApplicant, 
            { soThuTu, tenQuyTrinh: stepObj.tenQuyTrinh }, 
            STATUS_LABELS[trangThai], 
            currentUser?.hoTen || '', 
            overallStatus
        ).catch(emailErr => console.error('Email failed: ', emailErr));
      }

    } catch (err) {
      setIsUpdating(false);
      onAlert({ type: 'error', message: err.message });
    }
  };

  const getProgressPercent = (a) => {
    const quyTrinh = a.quyTrinh || [];
    if (quyTrinh.length === 0) return 0;
    const completed = quyTrinh.filter(s => s.trangThai === STATUSES.DA_NHAN_PHAN_HOI).length;
    return Math.round((completed / quyTrinh.length) * 100);
  };

  return (
    <>
      {/* Smart Search & Filter */}
      {canReviewRequests && pendingRequests.length > 0 && (
        <div
          className="card"
          style={{
            marginBottom: '14px',
            padding: '14px',
            borderLeft: '4px solid var(--color-primary)',
            background: 'var(--color-surface)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '8px', flexWrap: 'wrap' }}>
            <h4 style={{ margin: 0, fontSize: 'var(--text-base)' }}>
              📥 Đề xuất chuyển bước từ Chi bộ ({pendingRequests.length})
            </h4>
            <button type="button" className="btn btn-sm btn-secondary" onClick={loadPendingRequests}>
              ↻ Làm mới
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {pendingRequests.map((req) => (
              <div
                key={req.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  flexWrap: 'wrap',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  border: '1px solid var(--color-border)',
                  background: 'var(--color-bg-secondary)',
                }}
              >
                <div style={{ flex: '1 1 260px' }}>
                  <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                    {req.applicant?.hoTen || 'Quần chúng'} · <span style={{ color: 'var(--color-text-muted)', fontWeight: 400 }}>{req.chiBoDangBo}</span>
                  </div>
                  <div style={{ fontSize: 'var(--text-xs)', marginTop: '3px' }}>
                    Đề nghị <strong>Bước {req.soThuTu} ({req.tenQuyTrinh})</strong> →{' '}
                    <span className={`status-badge status-${req.targetStatus}`}>
                      {STATUS_LABELS[req.targetStatus] || req.targetStatus}
                    </span>
                  </div>
                  <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '3px' }}>
                    Người gửi: {req.requestedBy}{req.note ? ` · Ghi chú: "${req.note}"` : ''}
                    {(() => {
                      const docComp = evaluateApplicantDocCompleteness(a, processTemplates);
                      if (docComp.totalRequired <= 0) return null;
                      return (
                        <span
                          className={`status-badge ${docComp.missingCount === 0 ? 'status-da_nhan_phan_hoi' : 'status-da_gui'}`}
                          title={`Checklist giấy tờ bắt buộc theo quy trình: ${docComp.totalCompleted}/${docComp.totalRequired}`}
                        >
                          📑 Hồ sơ {docComp.totalCompleted}/{docComp.totalRequired}
                        </span>
                      );
                    })()}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  {req.documentId && (
                    <a
                      href={getApplicantDocumentFileUrl(req.documentId)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-sm btn-secondary"
                    >
                      📎 {req.documentName || 'Minh chứng'}
                    </a>
                  )}
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Ghi chú duyệt (tùy chọn)"
                    value={reviewNotes[req.id] || ''}
                    onChange={(e) => setReviewNotes((prev) => ({ ...prev, [req.id]: e.target.value }))}
                    style={{ width: '165px', padding: '5px 8px', fontSize: 'var(--text-xs)' }}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={reviewBusyId === req.id}
                    onClick={() => handleReviewStepRequest(req.id, 'approve')}
                  >
                    ✅ Duyệt
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    disabled={reviewBusyId === req.id}
                    onClick={() => handleReviewStepRequest(req.id, 'reject')}
                  >
                    ❌ Từ chối
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <SmartFilterBar
        filters={filters}
        onChange={handleFiltersChange}
        totalCount={sorted.length}
        filteredCount={filtered.length}
        chiBoList={chiBoList}
        applicants={applicants}
        rightActions={
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
              {filtered.length} hồ sơ
            </span>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => setHistoryTarget({ title: '🕒 Lịch sử thay đổi — Tiến độ hồ sơ', subtitle: 'Toàn bộ lịch sử cập nhật trạng thái các bước quy trình', entityId: '' })}
              title="Xem lịch sử thay đổi tiến độ hồ sơ"
            >
              🕒 Lịch sử
            </button>
          </div>
        }
      />

      {filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">📋</div>
          <h3>Không tìm thấy hồ sơ phù hợp</h3>
          <p>{sorted.length === 0 ? 'Hãy thêm quần chúng trước' : 'Thử điều chỉnh từ khóa hoặc bộ lọc thông minh'}</p>
        </div>
      ) : (
        <>
          {/* Cards */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {pageItems.map(a => {
          const step = getCurrentStep(a);
          const isCancelled = step === -1;
          const progress = getProgressPercent(a);
          const isExpanded = expandedId === a.id;

          return (
            <div key={a.id} id={`process-card-${a.id}`} className="process-card">
              {/* Card header */}
              <div className="process-card-header">
                <div className="process-card-info">
                  <div className="process-card-name">{a.hoTen}</div>
                  <div className="process-card-meta">
                    <span>🪪 {a.cccd || 'Chưa có CCCD'}</span>
                    <span>🏛️ {a.chiBoDangBo}</span>
                    {isCancelled ? (
                      <span className="status-badge status-huy_ho_so">✕ Hồ sơ bị từ chối</span>
                    ) : (
                      <span className="status-badge status-dang_xu_ly">Bước {step}/{(a.quyTrinh || []).length} · {progress}%</span>
                    )}
                    {(a.nguoiHuongDan1 || a.nguoiHuongDan2) && (
                      <span>🤝 {[a.nguoiHuongDan1, a.nguoiHuongDan2].filter(Boolean).join(', ')}</span>
                    )}
                    {(() => {
                      const pm = getProbationMeta(a);
                      if (pm.status === 'overdue') {
                        return <span className="status-badge status-huy_ho_so">⏰ Quá hạn 12th dự bị</span>;
                      }
                      if (pm.status === 'due_soon') {
                        return <span className="status-badge status-da_gui">⏰ Còn {pm.daysRemaining}ng chuyển chính thức</span>;
                      }
                      if (pm.status === 'official') {
                        return <span className="status-badge status-da_nhan_phan_hoi">🎖️ Chính thức ({pm.officialDate})</span>;
                      }
                      if (pm.dueDate) {
                        return <span>🎖️ Dự bị → {pm.dueDate}</span>;
                      }
                      return null;
                    })()}
                    {(() => {
                      const sla = getStepSlaInfo(a, templateSlaMap);
                      if (!sla || sla.slaDays <= 0) return null;
                      if (sla.status === 'overdue') {
                        return (
                          <span className="status-badge status-huy_ho_so" title={`Định mức ${sla.slaDays} ngày`}>
                            ⏱️ Quá SLA {sla.daysElapsed}/{sla.slaDays}ng
                          </span>
                        );
                      }
                      if (sla.status === 'warning') {
                        return (
                          <span className="status-badge status-da_gui" title={`Định mức ${sla.slaDays} ngày`}>
                            ⏱️ Sắp chạm SLA ({sla.daysElapsed}/{sla.slaDays}ng)
                          </span>
                        );
                      }
                      return (
                        <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
                          ⏱️ SLA {sla.daysElapsed}/{sla.slaDays}ng
                        </span>
                      );
                    })()}
                    {(() => {
                      const docComp = evaluateApplicantDocCompleteness(a, processTemplates);
                      if (docComp.totalRequired <= 0) return null;
                      return (
                        <span
                          className={`status-badge ${docComp.missingCount === 0 ? 'status-da_nhan_phan_hoi' : 'status-da_gui'}`}
                          title={`Checklist giấy tờ bắt buộc theo quy trình: ${docComp.totalCompleted}/${docComp.totalRequired}`}
                        >
                          📑 Hồ sơ {docComp.totalCompleted}/{docComp.totalRequired}
                        </span>
                      );
                    })()}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => setFormDocxApplicant(a)}
                    title="Xuất Công văn / Tờ trình chuẩn Hướng dẫn 05-HD/VPTW (.docx)"
                  >
                    📄 Mẫu 05-HD
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => setDocApplicant(a)}
                    title="Quản lý tệp hồ sơ PDF / ảnh chụp trên Google Drive"
                  >
                    📁 Hồ sơ số{(a._count?.documents || 0) > 0 ? ` (${a._count.documents})` : ''}
                  </button>
                  {canReviewRequests && !isCancelled && progress < 100 && (
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => handleQuickZaloNotice(a)}
                      disabled={zaloSendingId === a.id}
                      title="Gửi tin nhắn nhắc tiến độ & giấy tờ thiếu 1 chạm qua Zalo Bot tới Chi bộ / Quần chúng"
                    >
                      {zaloSendingId === a.id ? '⏳ Đang gửi...' : '💬 Nhắc Zalo'}
                    </button>
                  )}
                  {aiStatus.enabled && aiStatus.configured && aiStatus.draftingEnabled && (
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => setEmailAiTarget(a)}
                      title="Dùng Gemini AI soạn email nhắc tiến độ gửi Chi bộ"
                    >
                      ✉️ Nhắc việc AI
                    </button>
                  )}
                  {aiStatus.enabled && aiStatus.configured && aiStatus.ocrEnabled && (
                    <button
                      type="button"
                      className="btn btn-sm btn-secondary"
                      onClick={() => {
                        setPrecheckSeedDocs({ docIds: [], step: '' });
                        setPrecheckTarget(a);
                      }}
                      title="Chọn tài liệu từ Drive hoặc tải file mới để Gemini AI tiền kiểm"
                    >
                      📋 Tiền kiểm AI
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => setHistoryTarget({
                      title: `🕒 Lịch sử tiến độ — ${a.hoTen}`,
                      subtitle: `Chi bộ: ${a.chiBoDangBo}${a.cccd ? ` · CCCD: ${a.cccd}` : ''}`,
                      entityId: a.id,
                    })}
                    title="Xem lịch sử thay đổi tiến độ hồ sơ này"
                  >
                    🕒 Lịch sử
                  </button>
                  <button
                    className={`expand-btn ${isExpanded ? 'expanded' : ''}`}
                    onClick={() => setExpandedId(isExpanded ? null : a.id)}
                  >
                    <span className="expand-btn-icon">{isExpanded ? '▲' : '▼'}</span>
                    {isExpanded ? 'Thu gọn' : 'Cập nhật bước'}
                  </button>
                </div>
              </div>

              {/* Progress bar */}
              {!isCancelled && (
                <div className="process-card-progress">
                  <div className="process-card-bar">
                    <div className="process-card-bar-fill" style={{ width: `${progress}%` }} />
                  </div>
                </div>
              )}

              {/* Expanded steps */}
              {isExpanded && (
                <div className="process-card-steps">
                  {(a.quyTrinh || []).map(s => {
                    const isEditing = editingStep?.applicantId === a.id && editingStep?.soThuTu === s.soThuTu;
                    return (
                      <div key={s.soThuTu} className={`process-step-row process-step-${s.trangThai}`}>
                        <div className="process-step-head">
                          <div className="process-step-number">{s.soThuTu}</div>
                          <div className="process-step-info">
                            <div className="process-step-name" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                              <span>{s.tenQuyTrinh}</span>
                              {(() => {
                                const reqDocs = templateReqDocsMap.get(s.soThuTu) || [];
                                if (reqDocs.length === 0) return null;
                                const chk = evaluateStepDocChecklist({ documents: a.documents || [], requiredDocTypes: reqDocs });
                                return (
                                  <span
                                    className={`status-badge ${chk.missingTypes.length === 0 ? 'status-da_nhan_phan_hoi' : 'status-da_gui'}`}
                                    style={{ fontSize: '11px', padding: '1px 6px' }}
                                    title={chk.missingLabels.length > 0 ? `Còn thiếu: ${chk.missingLabels.join(', ')}` : 'Đã đủ giấy tờ bắt buộc'}
                                  >
                                    📁 {chk.completed}/{chk.total} giấy tờ
                                  </span>
                                );
                              })()}
                            </div>
                            {s.nguoiCapNhat && (
                              <div className="process-step-audit">
                                👤 {s.nguoiCapNhat}
                                {s.gioCapNhat && ` · ${s.gioCapNhat}`}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Status badge or editable select */}
                        {isEditing ? (
                          <div className="process-step-editor">
                            <SmartCombobox
                              compact
                              allowCustom={false}
                              options={Object.entries(STATUS_LABELS).map(([k, v]) => ({ value: k, label: v }))}
                              value={editingStep.value}
                              onChange={val => setEditingStep({ ...editingStep, value: val, lyDo: val !== STATUSES.HUY_HO_SO ? '' : (editingStep.lyDo || '') })}
                              placeholder="Chọn trạng thái"
                            />
                            {editingStep.value === STATUSES.HUY_HO_SO && (
                              <input
                                type="text"
                                className="form-input"
                                style={{ fontSize: 'var(--text-xs)', padding: '6px 10px' }}
                                placeholder="Nhập lý do từ chối..."
                                value={editingStep.lyDo || ''}
                                onChange={e => setEditingStep({ ...editingStep, lyDo: e.target.value })}
                              />
                            )}
                            <div style={{ display: 'flex', gap: '6px' }}>
                              <button
                                className="btn btn-sm btn-primary"
                                onClick={() => handleUpdateStep(a.id, s.soThuTu, editingStep.value, editingStep.lyDo || '')}
                                disabled={isUpdating || (editingStep.value === STATUSES.HUY_HO_SO && !editingStep.lyDo?.trim())}
                              >
                                {isUpdating ? '⏳' : '✓'} Xác nhận
                              </button>
                              <button
                                className="btn btn-sm btn-secondary"
                                onClick={() => setEditingStep(null)}
                              >✕</button>
                            </div>
                          </div>
                        ) : (
                          <div className="process-step-actions">
                            <span className={`status-badge status-${s.trangThai}`}>
                              {STATUS_LABELS[s.trangThai]}
                            </span>
                            <button
                              className="btn btn-sm btn-secondary"
                              onClick={() => setEditingStep({ applicantId: a.id, soThuTu: s.soThuTu, value: s.trangThai })}
                              title="Thay đổi trạng thái"
                            >✏️</button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
          </div>

          <Pagination
            page={safePage}
            totalItems={filtered.length}
            pageSize={pageSize}
            onPage={setPage}
            onPageSizeChange={(next) => { setPageSize(next); setPage(1); }}
          />
        </>
      )}

      <HistoryModal
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title={historyTarget?.title}
        subtitle={historyTarget?.subtitle}
        modules="process,applicant"
        entityId={historyTarget?.entityId || ''}
        currentUser={currentUser}
        chiBoList={chiBoList}
      />

      <ProcessAiModals
        emailApplicant={emailAiTarget}
        onCloseEmail={() => setEmailAiTarget(null)}
        precheckApplicant={precheckTarget}
        initialPrecheckDocIds={precheckSeedDocs.docIds}
        initialPrecheckStep={precheckSeedDocs.step}
        onClosePrecheck={() => setPrecheckTarget(null)}
        chiBoList={chiBoList}
        onAlert={onAlert}
      />

      <ApplicantDocumentsModal
        applicant={docApplicant}
        processTemplates={processTemplates}
        onClose={() => setDocApplicant(null)}
        canPrecheck={Boolean(aiStatus.enabled && aiStatus.configured && aiStatus.ocrEnabled)}
        onQuickPrecheck={(applicantObj, docIds, stepNumber) => {
          setDocApplicant(null);
          setPrecheckSeedDocs({
            docIds: docIds || [],
            step: stepNumber > 0 ? String(stepNumber) : '',
          });
          setPrecheckTarget(applicantObj);
        }}
        onAlert={onAlert}
        onDocumentsChanged={() => onReload()}
      />

      <PartyFormsDocxModal
        applicant={formDocxApplicant}
        chiBoList={chiBoList}
        onClose={() => setFormDocxApplicant(null)}
        onAlert={onAlert}
      />
    </>
  );
}
