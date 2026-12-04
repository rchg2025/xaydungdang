'use client';

import { useState, useMemo } from 'react';
import {
  createApplicant,
  updateApplicantAPI,
  deleteApplicantAPI,
  updateProcessStepAPI,
  getCurrentStep,
  formatNgaySinh,
} from '../lib/apiClient';
import { STATUS_LABELS, STATUSES } from '../lib/constants';
import { DEFAULT_SMART_FILTERS, filterApplicants, countActiveSmartFilters, getApplicantStatus } from '../lib/applicantFilters';
import {
  formatDateDDMMYYYY,
  normalizeDateInput,
  calculateExpiryDate,
  getEffectiveExpiryDate,
  getExpiryStatus,
} from '../lib/dateUtils';
import { exportApplicantsToXlsx, exportImportTemplate, parseXlsxFile } from '../lib/excelUtils';
import { sendChiBoStatusNotification } from '../lib/emailService';
import SmartFilterBar from './SmartFilterBar';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';

// =============================================
// Applicant Tab
// =============================================
export default function ApplicantTab({ applicants, chiBoList, userIsAdmin, currentUser, onAlert, onReload }) {
  const [chiBoSearch, setChiBoSearch] = useState('');
  const [showChiBoDropdown, setShowChiBoDropdown] = useState(false);
  const [page, setPage] = useState(1);
  const isThanhVien = currentUser?.role === 'thanh_vien';
  const canManageExcel = true; // Cho phép cả admin, biên tập viên, thành viên import/export

  // ---- Bộ lọc thông minh ----
  const [filters, setFilters] = useState({ ...DEFAULT_SMART_FILTERS });

  const handleFiltersChange = (next) => {
    setFilters(next);
    setPage(1);
  };

  // Modals
  const [showApplicantModal, setShowApplicantModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(null);
  const [editingApplicant, setEditingApplicant] = useState(null);
  const [showProcessModal, setShowProcessModal] = useState(false);
  const [selectedApplicant, setSelectedApplicant] = useState(null);

  // Import
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [importPreview, setImportPreview] = useState([]);
  const [importErrors, setImportErrors] = useState([]);
  const [importLoading, setImportLoading] = useState(false);

  // ---- Approval State ----
  const [showRejectModal, setShowRejectModal] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  // Form
  const [formData, setFormData] = useState({
    cccd: '',
    hoTen: '',
    ngaySinh: '',
    soDienThoai: '',
    email: '',
    chiBoDangBo: '',
    thoiGianHocNhanThucDang: '',
    thoiGianHetHanNhanThucDang: '',
  });

  const hasActiveFilter = countActiveSmartFilters(filters) > 0;

  // Sort newest first + smart filter
  const sorted = useMemo(
    () => [...applicants].sort((a, b) => new Date(b.ngayTao) - new Date(a.ngayTao)),
    [applicants]
  );
  const filtered = useMemo(() => filterApplicants(sorted, filters), [sorted, filters]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / DEFAULT_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * DEFAULT_PAGE_SIZE, safePage * DEFAULT_PAGE_SIZE);

  // ---- CRUD ----
  const openAdd = () => {
    setEditingApplicant(null);
    setFormData({
      cccd: '',
      hoTen: '',
      ngaySinh: '',
      soDienThoai: '',
      email: '',
      chiBoDangBo: isThanhVien ? currentUser.chiBoDangBo : '',
      thoiGianHocNhanThucDang: '',
      thoiGianHetHanNhanThucDang: '',
    });
    setChiBoSearch(isThanhVien ? currentUser.chiBoDangBo : '');
    setShowApplicantModal(true);
  };

  const openEdit = (a) => {
    setEditingApplicant(a);
    setFormData({
      cccd: a.cccd || '',
      hoTen: a.hoTen || '',
      ngaySinh: normalizeDateInput(a.ngaySinh),
      soDienThoai: a.soDienThoai || '',
      email: a.email || '',
      chiBoDangBo: a.chiBoDangBo || '',
      thoiGianHocNhanThucDang: normalizeDateInput(a.thoiGianHocNhanThucDang),
      thoiGianHetHanNhanThucDang: getEffectiveExpiryDate(a),
    });
    setChiBoSearch(a.chiBoDangBo || '');
    setShowApplicantModal(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const trimmedCccd = (formData.cccd || '').trim();
    if (trimmedCccd && !/^\d{12}$/.test(trimmedCccd)) {
      onAlert({ type: 'error', message: 'Số Căn cước phải gồm đúng 12 chữ số (hoặc để trống)!' });
      return;
    }
    try {
      const payload = { ...formData, cccd: trimmedCccd };
      if (editingApplicant) {
        await updateApplicantAPI(editingApplicant.id, payload);
        onAlert({ type: 'success', message: 'Cập nhật thông tin thành công!' });
      } else {
        await createApplicant({
          ...payload,
          nguoiTaoEmail: currentUser?.email || '',
          role: currentUser?.role || ''
        });
        onAlert({ type: 'success', message: 'Thêm hồ sơ mới thành công!' });
      }
      setShowApplicantModal(false);
      onReload();
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    }
  };

  const handleDelete = async (id) => {
    await deleteApplicantAPI(id);
    setShowDeleteConfirm(null);
    onReload();
    onAlert({ type: 'success', message: 'Đã xóa hồ sơ thành công!' });
  };

  // ---- Approval logic ----
  const handleApprove = async (id) => {
    try {
      await updateApplicantAPI(id, { trangThaiDuyet: 'da_duyet' });
      onAlert({ type: 'success', message: 'Đã duyệt hồ sơ!' });
      onReload();
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    }
  };

  const executeReject = async (e) => {
    e.preventDefault();
    try {
      await updateApplicantAPI(showRejectModal.id, { trangThaiDuyet: 'tu_choi', lyDoTuChoi: rejectReason });
      onAlert({ type: 'success', message: 'Đã từ chối hồ sơ!' });
      setShowRejectModal(null);
      setRejectReason('');
      onReload();
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    }
  };

  // ---- Process update ----
  const openProcess = (a) => { setSelectedApplicant(a); setShowProcessModal(true); };

  const handleUpdateStep = async (soThuTu, trangThai) => {
    try {
      const updated = await updateProcessStepAPI(selectedApplicant.id, soThuTu, trangThai, '', currentUser?.hoTen || '');
      setSelectedApplicant(updated);
      onReload();
      onAlert({ type: 'success', message: `Cập nhật bước ${soThuTu} thành công!` });

      // Gửi email thông báo cho chi bộ (nếu chi bộ có email)
      const step = (updated.quyTrinh || []).find(s => s.soThuTu === soThuTu);
      if (step) {
        try {
          const overallStatus = getApplicantStatus(updated);
          const result = await sendChiBoStatusNotification(
            updated, step, STATUS_LABELS[trangThai] || trangThai, currentUser?.hoTen || '', overallStatus
          );
          if (result) {
            onAlert({ type: 'success', message: '📧 Đã gửi email thông báo cho Chi bộ/Đảng bộ!' });
          }
        } catch (emailErr) {
          // Không block nếu gửi email thất bại
          console.warn('Email notification failed:', emailErr);
        }
      }
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    }
  };

  // ---- Export (filtered) ----
  const handleExport = async () => {
    try {
      const label = [
        hasActiveFilter && 'bo-loc',
        filters.statuses.length > 0 && filters.statuses.join('-'),
        filters.dateFrom && `tu-${filters.dateFrom}`,
        filters.dateTo && `den-${filters.dateTo}`,
      ].filter(Boolean).join('_');
      await exportApplicantsToXlsx(filtered, label || undefined);
      onAlert({ type: 'success', message: `Xuất ${filtered.length} hồ sơ ra Excel thành công!` });
    } catch (err) {
      onAlert({ type: 'error', message: 'Lỗi xuất file: ' + err.message });
    }
  };

  // ---- Import ----
  const handleFileSelect = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setImportFile(file);
    setImportLoading(true);
    try {
      const { data, errors } = await parseXlsxFile(file);
      setImportPreview(data);
      setImportErrors(errors);
    } catch (err) {
      setImportErrors([err.message]);
      setImportPreview([]);
    }
    setImportLoading(false);
  };

  const handleImportConfirm = async () => {
    let success = 0;
    const failed = [];
    for (const row of importPreview) {
      const payload = {
        ...row,
        chiBoDangBo: isThanhVien ? currentUser.chiBoDangBo : row.chiBoDangBo,
        nguoiTaoEmail: currentUser?.email || '',
        role: currentUser?.role || ''
      };
      try {
        await createApplicant(payload);
        success++;
      }
      catch (err) { failed.push(`${row.hoTen}: ${err.message}`); }
    }
    onReload();
    setShowImportModal(false);
    setImportFile(null); setImportPreview([]); setImportErrors([]);
    if (!failed.length) {
      onAlert({ type: 'success', message: `Đã nhập thành công ${success} hồ sơ!` });
    } else {
      onAlert({ type: 'error', message: `Nhập ${success} thành công, ${failed.length} thất bại: ${failed.join('; ')}` });
    }
  };

  const closeImport = () => {
    setShowImportModal(false); setImportFile(null); setImportPreview([]); setImportErrors([]);
  };

  // ---- Get current step name ----
  const getStepName = (a) => {
    const step = getCurrentStep(a);
    if (step === -1) return null; // cancelled
    const quyTrinh = a.quyTrinh || [];
    // Find the next pending step (what they're working on)
    const nextStep = quyTrinh.find(s =>
      s.trangThai === STATUSES.DANG_XU_LY || s.trangThai === STATUSES.DA_GUI || s.trangThai === STATUSES.CHUA_BAT_DAU
    );
    if (nextStep) return { num: nextStep.soThuTu, name: nextStep.tenQuyTrinh };
    return { num: quyTrinh.length, name: quyTrinh[quyTrinh.length - 1]?.tenQuyTrinh };
  };

  return (
    <>
      {/* Toolbar + Smart Filter */}
      <SmartFilterBar
        filters={filters}
        onChange={handleFiltersChange}
        totalCount={sorted.length}
        filteredCount={filtered.length}
        chiBoList={chiBoList}
        applicants={applicants}
        hideChiBoFilter={isThanhVien}
        rightActions={
          <>
            {canManageExcel && (
              <>
                <button className="btn btn-secondary" onClick={async () => await exportImportTemplate(isThanhVien ? currentUser.chiBoDangBo : '')} id="btn-download-template">📄 File mẫu</button>
                <button className="btn btn-secondary" onClick={() => setShowImportModal(true)} id="btn-import">📥 Nhập Excel</button>
                <button className="btn btn-secondary" onClick={handleExport} disabled={filtered.length === 0} id="btn-export" title={`Xuất ${filtered.length} hồ sơ hiện tại`}>📤 Xuất Excel ({filtered.length})</button>
              </>
            )}
            <button className="btn btn-accent" onClick={openAdd} id="btn-add-applicant">＋ Thêm quần chúng</button>
          </>
        }
      />

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">👥</div>
          <h3>{filters.searchTerm || hasActiveFilter ? 'Không tìm thấy kết quả' : 'Chưa có dữ liệu'}</h3>
          <p>{filters.searchTerm || hasActiveFilter ? 'Thử điều chỉnh từ khóa hoặc bộ lọc thông minh' : 'Bấm "Thêm quần chúng" để bắt đầu'}</p>
        </div>
      ) : (
        <>
          <div className="data-table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>STT</th>
                  <th>Họ và Tên</th>
                  <th>Số Căn cước</th>
                  <th>Ngày Sinh</th>
                  <th>Số Điện Thoại</th>
                  <th>Email</th>
                  <th>Chi bộ / Đảng bộ</th>
                  <th>Thời gian học lớp nhận thức Đảng</th>
                  <th>Thời gian hết hạn</th>
                  <th>Tiến độ</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((a, i) => {
                  const step = getCurrentStep(a);
                  const isCancelled = step === -1;
                  const stepInfo = getStepName(a);
                  const expiryDate = getEffectiveExpiryDate(a);
                  const expiryStatus = getExpiryStatus(expiryDate);

                  return (
                    <tr key={a.id}>
                      <td>{(safePage - 1) * DEFAULT_PAGE_SIZE + i + 1}</td>
                      <td style={{ fontWeight: 600, minWidth: '150px' }}>{a.hoTen}</td>
                      <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>{a.cccd || '—'}</td>
                      <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>{formatNgaySinh(a.ngaySinh)}</td>
                      <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>{a.soDienThoai || '—'}</td>
                      <td style={{ fontSize: 'var(--text-xs)' }}>{a.email || '—'}</td>
                      <td style={{ fontSize: 'var(--text-xs)', minWidth: '150px' }}>{a.chiBoDangBo}</td>
                      <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>{formatDateDDMMYYYY(a.thoiGianHocNhanThucDang)}</td>
                      <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>
                        {!expiryDate ? (
                          '—'
                        ) : expiryStatus === 'expired' ? (
                          <span className="status-badge status-huy_ho_so" title="Đã hết hạn 5 năm">{expiryDate} (Hết hạn)</span>
                        ) : expiryStatus === 'expiring_soon' ? (
                          <span className="status-badge" style={{ backgroundColor: 'var(--color-warning-bg)', color: 'var(--color-warning)' }} title="Sắp hết hạn">{expiryDate}</span>
                        ) : (
                          <span>{expiryDate}</span>
                        )}
                      </td>
                      <td>
                        {a.trangThaiDuyet === 'cho_duyet' ? (
                          <span className="status-badge" style={{ backgroundColor: '#fff3cd', color: '#856404' }}>⏳ Chờ duyệt</span>
                        ) : a.trangThaiDuyet === 'tu_choi' ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <span className="status-badge status-huy_ho_so">❌ Từ chối</span>
                            {a.lyDoTuChoi && <span style={{ fontSize: '10px', color: 'var(--color-danger)' }}>Lý do: {a.lyDoTuChoi}</span>}
                          </div>
                        ) : isCancelled ? (
                          <span className="status-badge status-huy_ho_so">✕ Hồ sơ bị từ chối</span>
                        ) : (
                          <div className="step-progress-cell">
                            <span className="status-badge status-dang_xu_ly">
                              Bước {stepInfo?.num || step}/{(a.quyTrinh || []).length}
                            </span>
                            {stepInfo && (
                              <span className="step-name-label" title={stepInfo.name}>
                                {stepInfo.name}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="table-actions">
                          {(!isThanhVien && a.trangThaiDuyet === 'cho_duyet') && (
                            <>
                              <button className="btn btn-sm btn-success" onClick={() => handleApprove(a.id)} title="Duyệt">✅</button>
                              <button className="btn btn-sm btn-danger" onClick={() => setShowRejectModal(a)} title="Từ chối">❌</button>
                            </>
                          )}
                          {(userIsAdmin || a.trangThaiDuyet !== 'cho_duyet') && (
                            <button className="btn btn-sm btn-secondary" onClick={() => openEdit(a)} title="Sửa">✏️</button>
                          )}
                          {a.trangThaiDuyet === 'da_duyet' && (
                            <button className="btn btn-sm btn-secondary" onClick={() => openProcess(a)} title="Tiến độ hồ sơ">📋</button>
                          )}
                          {userIsAdmin && (
                            <button className="btn btn-sm btn-danger" onClick={() => setShowDeleteConfirm(a.id)} title="Xóa">🗑️</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={safePage}
            totalItems={filtered.length}
            pageSize={DEFAULT_PAGE_SIZE}
            onPage={setPage}
          />
        </>
      )}

      {/* ====== ADD/EDIT MODAL ====== */}
      {showApplicantModal && (
        <div className="modal-overlay">
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editingApplicant ? '✏️ Sửa thông tin' : '➕ Thêm quần chúng mới'}</h3>
              <button className="modal-close" onClick={() => setShowApplicantModal(false)}>✕</button>
            </div>
            <form onSubmit={handleSave}>
              <div className="modal-body">
                <div className="form-group">
                  <label>Họ và Tên *</label>
                  <input type="text" className="form-input" required
                    value={formData.hoTen} onChange={e => setFormData({ ...formData, hoTen: e.target.value })} placeholder="Nguyễn Văn A" />
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Số Căn cước</label>
                    <input type="text" className="form-input" maxLength={12}
                      value={formData.cccd} onChange={e => setFormData({ ...formData, cccd: e.target.value })} placeholder="12 số (có thể để trống)" />
                  </div>
                  <div className="form-group">
                    <label>Ngày Sinh</label>
                    <input type="text" className="form-input"
                      value={formData.ngaySinh} onChange={e => setFormData({ ...formData, ngaySinh: e.target.value })} placeholder="VD: 1999 hoặc 15/05/1998" />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Số Điện Thoại</label>
                    <input type="tel" className="form-input"
                      value={formData.soDienThoai} onChange={e => setFormData({ ...formData, soDienThoai: e.target.value })} placeholder="0901234567" />
                  </div>
                  <div className="form-group">
                    <label>Email</label>
                    <input type="email" className="form-input"
                      value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} placeholder="email@example.com" />
                  </div>
                </div>
                <div className="form-group" style={{ position: 'relative' }}>
                  <label>Chi bộ / Đảng bộ *</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="-- Nhập hoặc chọn chi bộ/đảng bộ --"
                    required
                    disabled={isThanhVien}
                    value={chiBoSearch}
                    onFocus={() => !isThanhVien && setShowChiBoDropdown(true)}
                    onBlur={() => !isThanhVien && setTimeout(() => setShowChiBoDropdown(false), 200)}
                    onChange={e => {
                      if (isThanhVien) return;
                      setChiBoSearch(e.target.value);
                      setFormData({ ...formData, chiBoDangBo: e.target.value });
                      setShowChiBoDropdown(true);
                    }}
                  />
                  {showChiBoDropdown && !isThanhVien && (
                    <ul style={{
                      position: 'absolute',
                      top: '100%',
                      left: 0,
                      right: 0,
                      maxHeight: '200px',
                      overflowY: 'auto',
                      background: 'var(--color-surface)',
                      border: '1px solid var(--color-border)',
                      borderRadius: 'var(--radius-sm)',
                      boxShadow: 'var(--shadow-md)',
                      zIndex: 99,
                      listStyle: 'none',
                      margin: '4px 0 0 0',
                      padding: 0
                    }}>
                      {chiBoList
                        .filter(cb => cb.ten.toLowerCase().includes(chiBoSearch.toLowerCase()))
                        .map(cb => (
                          <li
                            key={cb.ten}
                            style={{
                              padding: '10px 14px',
                              cursor: 'pointer',
                              borderBottom: '1px solid rgba(255,255,255,0.05)',
                              fontSize: 'var(--text-base)',
                              color: 'var(--color-text-primary)'
                            }}
                            onMouseDown={(e) => {
                              // Prevent onBlur from firing before click
                              e.preventDefault(); 
                              setChiBoSearch(cb.ten);
                              setFormData({ ...formData, chiBoDangBo: cb.ten });
                              setShowChiBoDropdown(false);
                            }}
                            onMouseEnter={e => e.target.style.background = 'var(--color-surface-hover)'}
                            onMouseLeave={e => e.target.style.background = 'transparent'}
                          >
                            {cb.ten}
                          </li>
                        ))}
                      {chiBoList.filter(cb => cb.ten.toLowerCase().includes(chiBoSearch.toLowerCase())).length === 0 && (
                        <li style={{ padding: '10px 14px', color: 'var(--color-text-muted)' }}>Không tìm thấy...</li>
                      )}
                    </ul>
                  )}
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Thời gian học lớp nhận thức Đảng</label>
                    <input
                      type="text"
                      className="form-input"
                      value={formData.thoiGianHocNhanThucDang}
                      onChange={e => {
                        const val = e.target.value;
                        const autoExp = calculateExpiryDate(val);
                        setFormData({
                          ...formData,
                          thoiGianHocNhanThucDang: val,
                          thoiGianHetHanNhanThucDang: autoExp,
                        });
                      }}
                      placeholder="VD: 01/04/2026, Đã học..."
                    />
                  </div>
                  <div className="form-group">
                    <label>Thời gian hết hạn (tự động +5 năm)</label>
                    <input
                      type="text"
                      className="form-input"
                      value={formData.thoiGianHetHanNhanThucDang}
                      onChange={e => setFormData({ ...formData, thoiGianHetHanNhanThucDang: e.target.value })}
                      placeholder="dd/mm/yyyy (tự động tính)"
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowApplicantModal(false)}>Hủy</button>
                <button type="submit" className="btn btn-primary">{editingApplicant ? 'Cập nhật' : 'Thêm mới'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====== PROCESS MODAL ====== */}
      {showProcessModal && selectedApplicant && (
        <div className="modal-overlay">
          <div className="modal modal-wide" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0 }}>📋 Quy trình — {selectedApplicant.hoTen}</h3>
                <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                  Số Căn cước: {selectedApplicant.cccd || 'Chưa cập nhật'} &nbsp;|&nbsp; {selectedApplicant.chiBoDangBo}
                </div>
              </div>
              <button className="modal-close" onClick={() => setShowProcessModal(false)}>✕</button>
            </div>
            <div className="modal-body">
              {(selectedApplicant.quyTrinh || []).map(step => (
                <div key={step.soThuTu} className="process-step-row">
                  <div className="process-step-number">{step.soThuTu}</div>
                  <div className="process-step-info">
                    <div className="process-step-name">{step.tenQuyTrinh}</div>
                    {step.nguoiCapNhat && (
                      <div className="process-step-audit">
                        👤 {step.nguoiCapNhat}{step.gioCapNhat && ` · ${step.gioCapNhat}`}
                      </div>
                    )}
                  </div>
                  <select
                    className="process-step-select"
                    value={step.trangThai}
                    onChange={e => handleUpdateStep(step.soThuTu, e.target.value)}
                  >
                    {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  <span className={`status-badge status-${step.trangThai}`}>{STATUS_LABELS[step.trangThai]}</span>
                </div>
              ))}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowProcessModal(false)}>Đóng</button>
            </div>
          </div>
        </div>
      )}

      {/* ====== REJECT MODAL ====== */}
      {showRejectModal && (
        <div className="modal-overlay">
          <div className="modal modal-sm" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>❌ Từ chối hồ sơ</h3>
              <button className="modal-close" onClick={() => { setShowRejectModal(null); setRejectReason(''); }}>✕</button>
            </div>
            <form onSubmit={executeReject}>
              <div className="modal-body">
                <p style={{ marginBottom: '1rem' }}>Vui lòng nhập lý do từ chối hồ sơ của <strong>{showRejectModal.hoTen}</strong>:</p>
                <textarea
                  className="form-input"
                  style={{ width: '100%', minHeight: '100px' }}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Hồ sơ thiếu thông tin, CCCD không hợp lệ..."
                  required
                />
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => { setShowRejectModal(null); setRejectReason(''); }}>Hủy</button>
                <button type="submit" className="btn btn-danger">Xác nhận từ chối</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====== DELETE CONFIRM MODAL ====== */}
      {showDeleteConfirm && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: '400px' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>⚠️ Xác nhận xóa</h3>
              <button className="modal-close" onClick={() => setShowDeleteConfirm(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p>Bạn có chắc chắn muốn xóa hồ sơ này? Hành động này không thể hoàn tác.</p>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowDeleteConfirm(null)}>Hủy</button>
              <button className="btn btn-danger" onClick={() => handleDelete(showDeleteConfirm)}>Xóa</button>
            </div>
          </div>
        </div>
      )}

      {/* ====== IMPORT MODAL ====== */}
      {showImportModal && (
        <div className="modal-overlay">
          <div className="modal modal-wide" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>📥 Nhập dữ liệu từ Excel</h3>
              <button className="modal-close" onClick={closeImport}>✕</button>
            </div>
            <div className="modal-body">
              <div className="import-step">
                <div className="import-step-title">
                  <span className="import-step-num">1</span> Chọn file Excel / CSV (.xlsx, .xls, .csv)
                </div>
                <div className="import-file-zone">
                  <input type="file" accept=".xlsx,.xls,.csv" id="import-file-input" style={{ display: 'none' }} onChange={handleFileSelect} />
                  <label htmlFor="import-file-input" className="import-file-label">
                    {importFile ? (
                      <><span style={{ fontSize: '1.5rem' }}>📄</span><span style={{ fontWeight: 600 }}>{importFile.name}</span></>
                    ) : (
                      <><span style={{ fontSize: '2rem' }}>📂</span><span style={{ fontWeight: 600 }}>Nhấn để chọn file Excel</span></>
                    )}
                  </label>
                </div>
                <div style={{ marginTop: '0.5rem', fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                  💡 <button type="button" onClick={async () => await exportImportTemplate()} className="link-btn">Tải file mẫu nhập liệu</button>
                </div>
              </div>

              {importErrors.length > 0 && (
                <div className="import-errors">
                  <div className="import-errors-title">⚠️ {importErrors.length} lỗi:</div>
                  <ul>{importErrors.map((e, i) => <li key={i}>{e}</li>)}</ul>
                </div>
              )}

              {importPreview.length > 0 && (
                <div className="import-step">
                  <div className="import-step-title">
                    <span className="import-step-num">2</span> Xem trước — {importPreview.length} hồ sơ hợp lệ
                  </div>
                  <div className="data-table-wrapper" style={{ maxHeight: '280px', overflowY: 'auto' }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>STT</th>
                          <th>Họ và Tên</th>
                          <th>Số Căn cước</th>
                          <th>Ngày Sinh</th>
                          <th>Chi bộ / Đảng bộ</th>
                          <th>Học nhận thức Đảng</th>
                          <th>Thời gian hết hạn</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importPreview.map((row, i) => (
                          <tr key={i}>
                            <td>{i + 1}</td>
                            <td style={{ fontWeight: 600 }}>{row.hoTen}</td>
                            <td style={{ fontSize: 'var(--text-xs)' }}>{row.cccd || '—'}</td>
                            <td style={{ fontSize: 'var(--text-xs)' }}>{formatNgaySinh(row.ngaySinh)}</td>
                            <td style={{ fontSize: 'var(--text-xs)' }}>{row.chiBoDangBo}</td>
                            <td style={{ fontSize: 'var(--text-xs)' }}>{formatDateDDMMYYYY(row.thoiGianHocNhanThucDang)}</td>
                            <td style={{ fontSize: 'var(--text-xs)' }}>{formatDateDDMMYYYY(row.thoiGianHetHanNhanThucDang)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {importLoading && <div style={{ textAlign: 'center', padding: '1rem', color: 'var(--color-text-muted)' }}>⏳ Đang đọc file...</div>}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={closeImport}>Hủy</button>
              <button className="btn btn-primary" onClick={handleImportConfirm} disabled={importPreview.length === 0 || importLoading}>
                ✅ Nhập {importPreview.length > 0 ? `${importPreview.length} hồ sơ` : ''}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
