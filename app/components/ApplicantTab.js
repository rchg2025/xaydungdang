'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import {
  createApplicant,
  updateApplicantAPI,
  deleteApplicantAPI,
  bulkDeleteApplicantsAPI,
  bulkUpdateStepAPI,
  bulkApproveApplicantsAPI,
  fetchProcessTemplates,
  updateProcessStepAPI,
  getCurrentStep,
  formatNgaySinh,
  fetchGeminiAiStatus,
  ocrApplicantDocument,
  fetchStepRequestsAPI,
  createStepRequestAPI,
  getApplicantDocumentFileUrl,
  sendZaloNoticeAPI,
} from '../lib/apiClient';
import { STATUS_LABELS, STATUSES } from '../lib/constants';
import { DEFAULT_SMART_FILTERS, filterApplicants, countActiveSmartFilters, getApplicantStatus, getApplicantCertExpiryStatus } from '../lib/applicantFilters';
import {
  formatDateDDMMYYYY,
  normalizeDateInput,
  calculateExpiryDate,
  calculateProbationEndDate,
  getEffectiveExpiryDate,
  getProbationMeta,
} from '../lib/dateUtils';
import { exportApplicantsToXlsx, exportImportTemplate, parseXlsxFile } from '../lib/excelUtils';
import { sendChiBoStatusNotification } from '../lib/emailService';
import { buildQuickZaloReminderPayload, isRecentOutcomeDate } from '../lib/notificationService';
import SmartFilterBar from './SmartFilterBar';
import SmartCombobox from './SmartCombobox';
import ProcessTimeline from './ProcessTimeline';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';

const HistoryModal = dynamic(() => import('./HistoryModal'), { ssr: false });
const TrashModal = dynamic(() => import('./TrashModal'), { ssr: false });
const ApplicantDocumentsModal = dynamic(() => import('./ApplicantDocumentsModal'), { ssr: false });
const PartyFormsDocxModal = dynamic(() => import('./PartyFormsDocxModal'), { ssr: false });
const ProbationReviewModal = dynamic(() => import('./ProbationReviewModal'), { ssr: false });
const UnitTransferModal = dynamic(() => import('./UnitTransferModal'), { ssr: false });
const DataHygieneModal = dynamic(() => import('./DataHygieneModal'), { ssr: false });

// =============================================
// Applicant Tab
// =============================================
export default function ApplicantTab({
  applicants,
  chiBoList,
  processTemplates = [],
  userIsAdmin,
  currentUser,
  onAlert,
  onReload,
  notificationFocus = null,
  onClearNotificationFocus,
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const isThanhVien = currentUser?.role === 'thanh_vien';
  const canEditProcess = currentUser?.role === 'admin' || currentUser?.role === 'bien_tap_vien';
  const canBulkDelete = userIsAdmin; // Chỉ Admin được xóa đồng loạt, Biên tập viên không được phép
  const canSelectRows = canEditProcess || canBulkDelete;
  const canManageExcel = true; // Cho phép cả admin, biên tập viên, thành viên import/export

  // ---- Bộ lọc thông minh ----
  const [filters, setFilters] = useState({ ...DEFAULT_SMART_FILTERS });

  const handleFiltersChange = (next) => {
    setFilters(next);
    setPage(1);
    setHighlightedId('');
  };

  // Modals
  const [showApplicantModal, setShowApplicantModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(null);
  const [editingApplicant, setEditingApplicant] = useState(null);
  const [showProcessModal, setShowProcessModal] = useState(false);
  const [selectedApplicant, setSelectedApplicant] = useState(null);
  const [historyTarget, setHistoryTarget] = useState(null);
  const [showTrashModal, setShowTrashModal] = useState(false);
  const [docApplicant, setDocApplicant] = useState(null);
  const [formDocxApplicant, setFormDocxApplicant] = useState(null);
  const [probationApplicant, setProbationApplicant] = useState(null);
  const [transferApplicant, setTransferApplicant] = useState(null);
  const [showHygieneModal, setShowHygieneModal] = useState(false);
  const [zaloSendingId, setZaloSendingId] = useState('');

  // Chi bộ step change proposal state (for role thanh_vien)
  const [stepRequests, setStepRequests] = useState([]);
  const [unitStepRequests, setUnitStepRequests] = useState([]);
  const [showUnitRequestsPanel, setShowUnitRequestsPanel] = useState(false);
  const [approvalFilter, setApprovalFilter] = useState('all'); // 'all' | 'cho_duyet' | 'tu_choi' | 'da_duyet_moi'
  const [showRejectedBanner, setShowRejectedBanner] = useState(true);
  const [loadingStepRequests, setLoadingStepRequests] = useState(false);
  const [stepReqStep, setStepReqStep] = useState('');
  const [stepReqTargetStatus, setStepReqTargetStatus] = useState(STATUSES.DA_NHAN_PHAN_HOI);
  const [stepReqNote, setStepReqNote] = useState('');
  const [stepReqFile, setStepReqFile] = useState(null);
  const [submittingStepReq, setSubmittingStepReq] = useState(false);

  // Bulk selection & actions
  const [selectedIds, setSelectedIds] = useState([]);
  const [showBulkStepModal, setShowBulkStepModal] = useState(false);
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);
  const [processStepsList, setProcessStepsList] = useState([]);
  const [bulkStepNum, setBulkStepNum] = useState('');
  const [bulkStepStatus, setBulkStepStatus] = useState(STATUSES.DA_NHAN_PHAN_HOI);
  const [bulkStepNote, setBulkStepNote] = useState('');
  const [bulkSendEmail, setBulkSendEmail] = useState(false);
  const [bulkLoading, setBulkLoading] = useState(false);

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
    ngayKetNapDuBi: '',
    ngayChuyenChinhThucDuKien: '',
    ngayChuyenChinhThuc: '',
    soTheDangQuyetDinh: '',
    nguoiHuongDan1: '',
    nguoiHuongDan2: '',
  });
  const [aiStatus, setAiStatus] = useState({ enabled: false, configured: false, ocrEnabled: false });
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrMessage, setOcrMessage] = useState('');
  const [highlightedId, setHighlightedId] = useState('');
  const ocrInputRef = useRef(null);
  const lastFocusNonceRef = useRef(0);

  useEffect(() => {
    if (!notificationFocus || notificationFocus.targetTab !== 'applicants') return;
    if (lastFocusNonceRef.current === notificationFocus.nonce) return;
    lastFocusNonceRef.current = notificationFocus.nonce;

    const targetApp = (applicants || []).find((a) => a.id === notificationFocus.applicantId);
    const searchName = targetApp?.hoTen || notificationFocus.hoTen || '';
    const nextFilters = {
      ...DEFAULT_SMART_FILTERS,
      searchTerm: searchName,
      chiBo: notificationFocus.chiBoDangBo || '',
    };

    Promise.resolve().then(() => {
      setFilters(nextFilters);
      setPage(1);
      if (notificationFocus.applicantId) {
        setHighlightedId(notificationFocus.applicantId);
      }
      if (
        targetApp &&
        (notificationFocus.category === 'sla_overdue' || notificationFocus.category === 'sla_warning')
      ) {
        setSelectedApplicant(targetApp);
        setShowProcessModal(true);
      }
      onClearNotificationFocus?.();
      setTimeout(() => {
        if (notificationFocus.applicantId) {
          document
            .getElementById(`applicant-row-${notificationFocus.applicantId}`)
            ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 120);
    });
  }, [notificationFocus, applicants, onClearNotificationFocus]);

  useEffect(() => {
    let cancelled = false;
    fetchGeminiAiStatus()
      .then((st) => {
        if (!cancelled && st) setAiStatus(st);
      })
      .catch(() => {});
    if (isThanhVien) {
      fetchStepRequestsAPI()
        .then((rows) => {
          if (!cancelled) setUnitStepRequests(Array.isArray(rows) ? rows : []);
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [isThanhVien, applicants]);

  useEffect(() => {
    if (!showProcessModal || !selectedApplicant?.id) return;
    let cancelled = false;
    const steps = selectedApplicant.quyTrinh || [];
    const nextUnfinished = steps.find((s) => s.trangThai !== STATUSES.DA_NHAN_PHAN_HOI) || steps[0];
    setStepReqStep(nextUnfinished ? String(nextUnfinished.soThuTu) : '');
    setStepReqTargetStatus(STATUSES.DA_NHAN_PHAN_HOI);
    setStepReqNote('');
    setStepReqFile(null);
    setLoadingStepRequests(true);
    fetchStepRequestsAPI({ applicantId: selectedApplicant.id })
      .then((rows) => {
        if (!cancelled) setStepRequests(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setStepRequests([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingStepRequests(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showProcessModal, selectedApplicant]);

  const handleSubmitStepRequest = async (e) => {
    e.preventDefault();
    if (!selectedApplicant?.id || !stepReqStep) return;
    setSubmittingStepReq(true);
    try {
      await createStepRequestAPI({
        applicantId: selectedApplicant.id,
        soThuTu: Number(stepReqStep),
        targetStatus: stepReqTargetStatus,
        note: stepReqNote,
        file: stepReqFile,
      });
      onAlert({ type: 'success', message: `Đã gửi đề nghị chuyển Bước ${stepReqStep} lên Ban Xây dựng Đảng!` });
      setStepReqNote('');
      setStepReqFile(null);
      const rows = await fetchStepRequestsAPI({ applicantId: selectedApplicant.id });
      setStepRequests(Array.isArray(rows) ? rows : []);
    } catch (err) {
      onAlert({ type: 'error', message: err.message || 'Gửi đề nghị thất bại' });
    } finally {
      setSubmittingStepReq(false);
    }
  };

  const hasActiveFilter = countActiveSmartFilters(filters) > 0;

  // Sort newest first + smart filter (defense-in-depth scope for thanh_vien)
  const userChiBo = currentUser?.chiBoDangBo || '';
  const scopedApplicants = useMemo(() => {
    if (!isThanhVien) return applicants;
    if (!userChiBo) return [];
    return applicants.filter((a) => a.chiBoDangBo === userChiBo);
  }, [applicants, isThanhVien, userChiBo]);

  const sorted = useMemo(
    () => [...scopedApplicants].sort((a, b) => new Date(b.ngayTao) - new Date(a.ngayTao)),
    [scopedApplicants]
  );
  const pendingQrCount = useMemo(
    () => sorted.filter((a) => a.trangThaiDuyet === 'cho_duyet').length,
    [sorted]
  );
  const rejectedApplicants = useMemo(
    () => sorted.filter((a) => a.trangThaiDuyet === 'tu_choi'),
    [sorted]
  );
  const recentApprovedApplicants = useMemo(
    () => sorted.filter((a) => a.trangThaiDuyet === 'da_duyet' && isRecentOutcomeDate(a, 14)),
    [sorted]
  );

  const filtered = useMemo(() => {
    const base = filterApplicants(sorted, filters);
    if (approvalFilter === 'cho_duyet') return base.filter((a) => a.trangThaiDuyet === 'cho_duyet');
    if (approvalFilter === 'tu_choi') return base.filter((a) => a.trangThaiDuyet === 'tu_choi');
    if (approvalFilter === 'da_duyet_moi') {
      return base.filter((a) => a.trangThaiDuyet === 'da_duyet' && isRecentOutcomeDate(a, 14));
    }
    return base;
  }, [sorted, filters, approvalFilter]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  // Keep selected IDs synchronized with visible filtered applicants
  const filteredIdSet = useMemo(() => new Set(filtered.map((a) => a.id)), [filtered]);
  const validSelectedIds = useMemo(
    () => selectedIds.filter((id) => filteredIdSet.has(id)),
    [selectedIds, filteredIdSet]
  );
  const selectedIdSet = useMemo(() => new Set(validSelectedIds), [validSelectedIds]);
  const selectedApplicants = useMemo(
    () => filtered.filter((a) => selectedIdSet.has(a.id)),
    [filtered, selectedIdSet]
  );
  const isAllPageSelected = pageItems.length > 0 && pageItems.every((a) => selectedIdSet.has(a.id));

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectPage = () => {
    const pageIds = pageItems.map((a) => a.id);
    if (isAllPageSelected) {
      const pageSet = new Set(pageIds);
      setSelectedIds((prev) => prev.filter((id) => !pageSet.has(id)));
    } else {
      setSelectedIds((prev) => [...new Set([...prev, ...pageIds])]);
    }
  };

  const selectAllFiltered = () => {
    setSelectedIds(filtered.map((a) => a.id));
  };

  const clearSelection = () => {
    setSelectedIds([]);
  };

  const openBulkStepModal = async () => {
    setBulkStepStatus(STATUSES.DA_NHAN_PHAN_HOI);
    setBulkStepNote('');
    setBulkSendEmail(false);
    setShowBulkStepModal(true);
    try {
      const templates = await fetchProcessTemplates();
      const list = Array.isArray(templates) ? templates : [];
      setProcessStepsList(list);
      if (list.length > 0) {
        setBulkStepNum(String(list[0].soThuTu));
      }
    } catch {
      const fallback = selectedApplicants[0]?.quyTrinh || [];
      setProcessStepsList(fallback);
      if (fallback.length > 0) {
        setBulkStepNum(String(fallback[0].soThuTu));
      }
    }
  };

  const handleBulkUpdateStep = async (e) => {
    e.preventDefault();
    if (!canEditProcess || validSelectedIds.length === 0) return;
    const stepNum = Number(bulkStepNum);
    if (!stepNum) {
      onAlert({ type: 'error', message: 'Vui lòng chọn bước quy trình cần cập nhật!' });
      return;
    }
    if (bulkStepStatus === STATUSES.HUY_HO_SO && !bulkStepNote.trim()) {
      onAlert({ type: 'error', message: 'Vui lòng nhập lý do từ chối khi chọn Hủy hồ sơ!' });
      return;
    }

    setBulkLoading(true);
    try {
      const lyDo = bulkStepStatus === STATUSES.HUY_HO_SO ? bulkStepNote.trim() : '';
      const ghiChu = bulkStepNote.trim();
      const res = await bulkUpdateStepAPI(validSelectedIds, stepNum, bulkStepStatus, ghiChu, lyDo);

      setShowBulkStepModal(false);
      onReload();

      const skippedMsg = res.skippedCount > 0 ? ` (bỏ qua ${res.skippedCount} hồ sơ chưa được duyệt)` : '';
      onAlert({
        type: 'success',
        message: `Đã cập nhật đồng loạt Bước ${stepNum} (${STATUS_LABELS[bulkStepStatus] || bulkStepStatus}) cho ${res.updatedCount} hồ sơ${skippedMsg}!`,
      });

      if (bulkSendEmail && Array.isArray(res.updatedApplicants) && res.updatedApplicants.length > 0) {
        Promise.allSettled(
          res.updatedApplicants.map((app) => {
            const stepObj = (app.quyTrinh || []).find((s) => s.soThuTu === stepNum);
            if (!stepObj) return Promise.resolve(false);
            const overallStatus = getApplicantStatus(app);
            return sendChiBoStatusNotification(
              app,
              stepObj,
              STATUS_LABELS[bulkStepStatus] || bulkStepStatus,
              currentUser?.hoTen || '',
              overallStatus
            );
          })
        ).catch((err) => console.warn('Bulk email failed:', err));
      }
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    } finally {
      setBulkLoading(false);
    }
  };

  const handleBulkApprove = async () => {
    if (!canEditProcess || validSelectedIds.length === 0) return;
    setBulkLoading(true);
    try {
      const res = await bulkApproveApplicantsAPI(validSelectedIds);
      setSelectedIds([]);
      onReload();
      const skippedMsg = res.skippedCount > 0 ? ` (bỏ qua ${res.skippedCount} hồ sơ đã duyệt)` : '';
      onAlert({ type: 'success', message: `Đã duyệt đồng loạt ${res.approvedCount} hồ sơ${skippedMsg}!` });
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    } finally {
      setBulkLoading(false);
    }
  };

  const handleBulkDelete = async () => {
    if (!canBulkDelete || validSelectedIds.length === 0) return;
    setBulkLoading(true);
    try {
      const res = await bulkDeleteApplicantsAPI(validSelectedIds);
      setShowBulkDeleteConfirm(false);
      setSelectedIds([]);
      onReload();
      onAlert({ type: 'success', message: `Đã chuyển ${res.deletedCount} hồ sơ vào Thùng rác!` });
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    } finally {
      setBulkLoading(false);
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

  // ---- CRUD ----
  const openAdd = () => {
    setEditingApplicant(null);
    setOcrMessage('');
    setFormData({
      cccd: '',
      hoTen: '',
      ngaySinh: '',
      soDienThoai: '',
      email: '',
      chiBoDangBo: isThanhVien ? currentUser.chiBoDangBo : '',
      thoiGianHocNhanThucDang: '',
      thoiGianHetHanNhanThucDang: '',
      ngayKetNapDuBi: '',
      ngayChuyenChinhThucDuKien: '',
      ngayChuyenChinhThuc: '',
      soTheDangQuyetDinh: '',
      nguoiHuongDan1: '',
      nguoiHuongDan2: '',
    });
    setShowApplicantModal(true);
  };

  const openEdit = (a) => {
    setEditingApplicant(a);
    setOcrMessage('');
    setFormData({
      cccd: a.cccd || '',
      hoTen: a.hoTen || '',
      ngaySinh: normalizeDateInput(a.ngaySinh),
      soDienThoai: a.soDienThoai || '',
      email: a.email || '',
      chiBoDangBo: a.chiBoDangBo || '',
      thoiGianHocNhanThucDang: normalizeDateInput(a.thoiGianHocNhanThucDang),
      thoiGianHetHanNhanThucDang: getEffectiveExpiryDate(a),
      ngayKetNapDuBi: normalizeDateInput(a.ngayKetNapDuBi),
      ngayChuyenChinhThucDuKien: normalizeDateInput(a.ngayChuyenChinhThucDuKien) || calculateProbationEndDate(a.ngayKetNapDuBi, 12),
      ngayChuyenChinhThuc: normalizeDateInput(a.ngayChuyenChinhThuc),
      soTheDangQuyetDinh: a.soTheDangQuyetDinh || '',
      nguoiHuongDan1: a.nguoiHuongDan1 || '',
      nguoiHuongDan2: a.nguoiHuongDan2 || '',
    });
    setShowApplicantModal(true);
  };

  const handleOcrFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setOcrLoading(true);
    setOcrMessage('');
    try {
      const res = await ocrApplicantDocument(file);
      const ex = res.extracted || {};
      setFormData((prev) => ({
        ...prev,
        hoTen: ex.hoTen || prev.hoTen,
        cccd: ex.cccd || prev.cccd,
        ngaySinh: ex.ngaySinh || prev.ngaySinh,
        soDienThoai: ex.soDienThoai || prev.soDienThoai,
        email: ex.email || prev.email,
        chiBoDangBo: isThanhVien ? prev.chiBoDangBo : ex.chiBoDangBo || prev.chiBoDangBo,
        thoiGianHocNhanThucDang: ex.thoiGianHocNhanThucDang || prev.thoiGianHocNhanThucDang,
        thoiGianHetHanNhanThucDang: ex.thoiGianHetHanNhanThucDang || prev.thoiGianHetHanNhanThucDang,
      }));
      setOcrMessage(
        `✅ Đã trích xuất từ "${ex.documentType || 'tài liệu'}" (${res.model})${ex.confidenceNote ? ` — ${ex.confidenceNote}` : ''}`
      );
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    } finally {
      setOcrLoading(false);
    }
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
    try {
      await deleteApplicantAPI(id, isThanhVien);
      setShowDeleteConfirm(null);
      onReload();
      onAlert({
        type: 'success',
        message: isThanhVien
          ? 'Đã xóa hồ sơ bị từ chối khỏi danh sách Chi bộ!'
          : 'Đã chuyển hồ sơ vào Thùng rác! Có thể khôi phục khi cần.',
      });
    } catch (err) {
      onAlert({ type: 'error', message: err.message || 'Xóa hồ sơ thất bại' });
    }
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
                <button className="btn btn-secondary" onClick={async () => await exportImportTemplate(isThanhVien ? currentUser.chiBoDangBo : '', chiBoList)} id="btn-download-template">📄 File mẫu</button>
                <button className="btn btn-secondary" onClick={() => setShowImportModal(true)} id="btn-import">📥 Nhập Excel</button>
                <button className="btn btn-secondary" onClick={handleExport} disabled={filtered.length === 0} id="btn-export" title={`Xuất ${filtered.length} hồ sơ hiện tại`}>📤 Xuất Excel ({filtered.length})</button>
              </>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowHygieneModal(true)}
              id="btn-data-hygiene"
              title="Quét trùng lặp CCCD/SĐT, thiếu 2 Đảng viên giúp đỡ và Giấy CN Nhận thức Đảng hết hạn"
            >
              🧹 Rà soát Dữ liệu
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => setHistoryTarget({ title: '🕒 Lịch sử thay đổi — Quần chúng', subtitle: 'Toàn bộ lịch sử thêm, sửa, duyệt và cập nhật tiến độ hồ sơ', entityId: '' })}
              id="btn-applicant-history"
              title="Xem toàn bộ lịch sử thay đổi hồ sơ quần chúng"
            >
              🕒 Lịch sử
            </button>
            {canEditProcess && (
              <button
                className="btn btn-secondary"
                onClick={() => setShowTrashModal(true)}
                id="btn-applicant-trash"
                title="Xem và khôi phục hồ sơ đã xóa trong Thùng rác"
              >
                🗑️ Thùng rác
              </button>
            )}
            <button className="btn btn-accent" onClick={openAdd} id="btn-add-applicant">＋ Thêm quần chúng</button>
          </>
        }
      />

      {/* Rejection Alert Banner for Chi bộ / Thành viên */}
      {isThanhVien && rejectedApplicants.length > 0 && showRejectedBanner && (
        <div
          className="card"
          style={{
            marginBottom: '12px',
            padding: '12px 14px',
            borderLeft: '4px solid #dc2626',
            background: 'rgba(220, 38, 38, 0.06)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
            <strong style={{ fontSize: 'var(--text-sm)', color: '#dc2626' }}>
              🔔 Thông báo: Có {rejectedApplicants.length} hồ sơ thuộc {userChiBo || 'Chi bộ'} bị Quản trị viên từ chối
            </strong>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                className="btn btn-xs btn-secondary"
                onClick={() => {
                  setApprovalFilter((prev) => (prev === 'tu_choi' ? 'all' : 'tu_choi'));
                  setPage(1);
                }}
              >
                {approvalFilter === 'tu_choi' ? 'Hiện tất cả' : '🔍 Lọc danh sách từ chối'}
              </button>
              <button
                type="button"
                className="btn btn-xs btn-secondary"
                onClick={() => setShowRejectedBanner(false)}
                title="Thu gọn thông báo này"
              >
                ✕
              </button>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {rejectedApplicants.slice(0, 5).map((rj) => (
              <div
                key={rj.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  fontSize: 'var(--text-xs)',
                }}
              >
                <div>
                  <strong>❌ {rj.hoTen}</strong>
                  <span style={{ color: 'var(--color-danger)', marginLeft: '8px' }}>
                    {rj.lyDoTuChoi ? `Lý do: ${rj.lyDoTuChoi}` : 'Chưa ghi lý do cụ thể'}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-xs btn-secondary"
                    onClick={() => openEdit(rj)}
                  >
                    ✏️ Kiểm tra / Sửa
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs btn-danger"
                    onClick={() => setShowDeleteConfirm(rj.id)}
                    title="Xóa hồ sơ bị từ chối này"
                  >
                    🗑️ Xóa
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Pending / Outcome Quick Pills + Unit Step Proposal Tracker */}
      {(pendingQrCount > 0 ||
        rejectedApplicants.length > 0 ||
        (isThanhVien && recentApprovedApplicants.length > 0) ||
        (isThanhVien && unitStepRequests.length > 0)) && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            alignItems: 'center',
            marginBottom: '10px',
          }}
        >
          {pendingQrCount > 0 && (
            <button
              type="button"
              className={`btn btn-sm ${approvalFilter === 'cho_duyet' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                setApprovalFilter((v) => (v === 'cho_duyet' ? 'all' : 'cho_duyet'));
                setPage(1);
              }}
              title="Lọc nhanh các hồ sơ đang chờ Quản trị viên duyệt"
            >
              ⏳ Hồ sơ chờ duyệt ({pendingQrCount}){approvalFilter === 'cho_duyet' ? ' · Đang lọc ✕' : ''}
            </button>
          )}
          {rejectedApplicants.length > 0 && (
            <button
              type="button"
              className={`btn btn-sm ${approvalFilter === 'tu_choi' ? 'btn-danger' : 'btn-secondary'}`}
              onClick={() => {
                setApprovalFilter((v) => (v === 'tu_choi' ? 'all' : 'tu_choi'));
                setPage(1);
              }}
              title="Lọc nhanh các hồ sơ bị từ chối"
            >
              ❌ Bị từ chối ({rejectedApplicants.length}){approvalFilter === 'tu_choi' ? ' · Đang lọc ✕' : ''}
            </button>
          )}
          {isThanhVien && recentApprovedApplicants.length > 0 && (
            <button
              type="button"
              className={`btn btn-sm ${approvalFilter === 'da_duyet_moi' ? 'btn-success' : 'btn-secondary'}`}
              onClick={() => {
                setApprovalFilter((v) => (v === 'da_duyet_moi' ? 'all' : 'da_duyet_moi'));
                setPage(1);
              }}
              title="Lọc nhanh các hồ sơ vừa được Quản trị viên phê duyệt trong 14 ngày qua"
            >
              ✅ Mới phê duyệt ({recentApprovedApplicants.length}){approvalFilter === 'da_duyet_moi' ? ' · Đang lọc ✕' : ''}
            </button>
          )}
          {isThanhVien && unitStepRequests.length > 0 && (
            <button
              type="button"
              className={`btn btn-sm ${showUnitRequestsPanel ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setShowUnitRequestsPanel((v) => !v)}
            >
              📥 Đề xuất chuyển bước Chi bộ ({unitStepRequests.filter((r) => r.status === 'pending').length} chờ / {unitStepRequests.length} tổng)
            </button>
          )}
        </div>
      )}

      {isThanhVien && showUnitRequestsPanel && unitStepRequests.length > 0 && (
        <div
          className="card"
          style={{
            marginBottom: '12px',
            padding: '12px',
            borderLeft: '4px solid var(--color-primary)',
          }}
        >
          <div style={{ fontWeight: 700, fontSize: 'var(--text-sm)', marginBottom: '8px' }}>
            📋 Theo dõi kết quả đề xuất chuyển bước của Chi bộ
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '240px', overflowY: 'auto' }}>
            {unitStepRequests.slice(0, 30).map((req) => (
              <div
                key={req.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  background: 'var(--color-bg-secondary)',
                  border: '1px solid var(--color-border)',
                  fontSize: 'var(--text-xs)',
                }}
              >
                <div>
                  <strong>{req.applicant?.hoTen}</strong> — Bước {req.soThuTu} ({req.tenQuyTrinh}) →{' '}
                  <strong>{STATUS_LABELS[req.targetStatus] || req.targetStatus}</strong>
                  {req.reviewNote && (
                    <div style={{ color: 'var(--color-primary)', marginTop: '2px' }}>
                      Phản hồi ({req.reviewedBy}): {req.reviewNote}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  {req.documentId && (
                    <a
                      href={getApplicantDocumentFileUrl(req.documentId)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-xs btn-secondary"
                    >
                      📎 Minh chứng
                    </a>
                  )}
                  <span
                    className={`status-badge ${
                      req.status === 'approved'
                        ? 'status-da_nhan_phan_hoi'
                        : req.status === 'rejected'
                        ? 'status-huy_ho_so'
                        : 'status-da_gui'
                    }`}
                  >
                    {req.status === 'approved' ? '✅ Đã duyệt' : req.status === 'rejected' ? '❌ Từ chối' : '⏳ Chờ duyệt'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bulk Action Bar */}
      {canSelectRows && validSelectedIds.length > 0 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
            padding: '10px 14px',
            marginBottom: '12px',
            borderRadius: '10px',
            background: 'rgba(59, 130, 246, 0.1)',
            border: '1px solid rgba(59, 130, 246, 0.35)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', fontSize: 'var(--text-sm)' }}>
            <span>☑️ Đã chọn <strong>{validSelectedIds.length}</strong> quần chúng</span>
            {validSelectedIds.length < filtered.length && (
              <button type="button" className="btn btn-sm btn-secondary" onClick={selectAllFiltered}>
                Chọn tất cả {filtered.length} hồ sơ đang lọc
              </button>
            )}
            <button type="button" className="btn btn-sm btn-secondary" onClick={clearSelection}>
              ✕ Bỏ chọn
            </button>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {canEditProcess && selectedApplicants.some((a) => a.trangThaiDuyet !== 'da_duyet') && (
              <button
                type="button"
                className="btn btn-sm btn-success"
                onClick={handleBulkApprove}
                disabled={bulkLoading}
                id="btn-bulk-approve"
              >
                {bulkLoading ? '⏳' : '✅'} Duyệt đồng loạt ({selectedApplicants.filter((a) => a.trangThaiDuyet !== 'da_duyet').length})
              </button>
            )}
            {canEditProcess && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={openBulkStepModal}
                id="btn-bulk-update-step"
              >
                ⚙️ Cập nhật bước đồng loạt ({validSelectedIds.length})
              </button>
            )}
            {canBulkDelete && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => setShowBulkDeleteConfirm(true)}
                id="btn-bulk-delete"
              >
                🗑️ Xóa đồng loạt ({validSelectedIds.length})
              </button>
            )}
          </div>
        </div>
      )}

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
                  {canSelectRows && (
                    <th style={{ width: '38px', textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={isAllPageSelected}
                        onChange={toggleSelectPage}
                        title="Chọn tất cả hồ sơ trên trang này"
                        aria-label="Chọn tất cả trên trang"
                        style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                      />
                    </th>
                  )}
                  <th>STT</th>
                  <th style={{ whiteSpace: 'nowrap' }}>Họ và Tên</th>
                  <th>Số Căn cước</th>
                  <th>Ngày Sinh</th>
                  <th>Số Điện Thoại</th>
                  <th>Email</th>
                  <th>Chi bộ / Đảng bộ</th>
                  <th>Thời gian học lớp nhận thức Đảng</th>
                  <th>Thời gian hết hạn</th>
                  <th>Tiến độ</th>
                  <th className="col-actions">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((a, i) => {
                  const step = getCurrentStep(a);
                  const isCancelled = step === -1;
                  const stepInfo = getStepName(a);
                  const expiryDate = getEffectiveExpiryDate(a);
                  const expiryStatus = getApplicantCertExpiryStatus(a);

                  const isSelected = selectedIdSet.has(a.id);
                  const isFocusedRow = highlightedId === a.id;
                  const isRejectedRow = a.trangThaiDuyet === 'tu_choi';

                  return (
                    <tr
                      key={a.id}
                      id={`applicant-row-${a.id}`}
                      className={isRejectedRow ? 'row-rejected' : undefined}
                      onClick={() => openProcess(a)}
                      title={
                        isRejectedRow
                          ? `Hồ sơ bị từ chối${a.lyDoTuChoi ? `: ${a.lyDoTuChoi}` : ''}`
                          : 'Nhấp để mở cập nhật quy trình hồ sơ'
                      }
                      style={{
                        cursor: 'pointer',
                        ...(isFocusedRow
                          ? { backgroundColor: 'rgba(185, 28, 28, 0.14)', outline: '2px solid rgba(185, 28, 28, 0.45)' }
                          : isSelected
                          ? { backgroundColor: 'rgba(59, 130, 246, 0.08)' }
                          : {}),
                      }}
                    >
                      {canSelectRows && (
                        <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectOne(a.id)}
                            aria-label={`Chọn ${a.hoTen}`}
                            style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                          />
                        </td>
                      )}
                      <td>{(safePage - 1) * pageSize + i + 1}</td>
                      <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <span style={isRejectedRow ? { color: '#b91c1c' } : undefined}>{a.hoTen}</span>
                          {isRejectedRow && (
                            <span
                              className="status-badge status-huy_ho_so"
                              style={{ fontSize: '10px', padding: '1px 6px', fontWeight: 700 }}
                              title={a.lyDoTuChoi ? `Lý do từ chối: ${a.lyDoTuChoi}` : 'Hồ sơ bị từ chối'}
                            >
                              🚫 BỊ TỪ CHỐI
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>{a.cccd || '—'}</td>
                      <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>{formatNgaySinh(a.ngaySinh)}</td>
                      <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>
                        <div>{a.soDienThoai || '—'}</div>
                        {a.zaloChatId && (
                          <span
                            className="status-badge status-da_nhan_phan_hoi"
                            style={{ fontSize: '10px', padding: '1px 6px', marginTop: '2px', display: 'inline-block' }}
                            title={`Đã liên kết Bot Zalo (${a.zaloChatId})`}
                          >
                            💬 Zalo
                          </span>
                        )}
                      </td>
                      <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>{a.email || '—'}</td>
                      <td style={{ fontSize: 'var(--text-xs)', whiteSpace: 'nowrap' }}>{a.chiBoDangBo}</td>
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
                            {(() => {
                              const pm = getProbationMeta(a);
                              if (pm.status === 'overdue') {
                                return (
                                  <span className="status-badge status-huy_ho_so" style={{ fontSize: '10px', marginTop: '3px' }}>
                                    ⏰ Quá hạn 12th dự bị ({pm.dueDate})
                                  </span>
                                );
                              }
                              if (pm.status === 'due_soon') {
                                return (
                                  <span className="status-badge" style={{ fontSize: '10px', marginTop: '3px', backgroundColor: 'var(--color-warning-bg)', color: 'var(--color-warning)' }}>
                                    ⏰ Sắp chuyển chính thức (còn {pm.daysRemaining} ngày)
                                  </span>
                                );
                              }
                              if (pm.status === 'official') {
                                return (
                                  <span className="status-badge status-da_nhan_phan_hoi" style={{ fontSize: '10px', marginTop: '3px' }}>
                                    🎖️ Chính thức ({pm.officialDate})
                                  </span>
                                );
                              }
                              if (pm.status === 'in_probation' || pm.status === 'approaching') {
                                return (
                                  <span style={{ fontSize: '10px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                                    🎖️ Dự bị đến {pm.dueDate}
                                  </span>
                                );
                              }
                              return null;
                            })()}
                            {(a.nguoiHuongDan1 || a.nguoiHuongDan2) && (
                              <span style={{ fontSize: '10px', color: 'var(--color-text-muted)' }}>
                                🤝 ĐV hướng dẫn: {[a.nguoiHuongDan1, a.nguoiHuongDan2].filter(Boolean).join(', ')}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="col-actions" onClick={(e) => e.stopPropagation()}>
                        <div className="table-actions">
                          {(!isThanhVien && (a.trangThaiDuyet === 'cho_duyet' || a.trangThaiDuyet === 'tu_choi')) && (
                            <>
                              <button className="btn btn-sm btn-success" onClick={() => handleApprove(a.id)} title="Duyệt hồ sơ">✅</button>
                              {a.trangThaiDuyet === 'cho_duyet' && (
                                <button className="btn btn-sm btn-danger" onClick={() => setShowRejectModal(a)} title="Từ chối">❌</button>
                              )}
                            </>
                          )}
                          {(userIsAdmin || a.trangThaiDuyet !== 'cho_duyet') && (
                            <button className="btn btn-sm btn-secondary" onClick={() => openEdit(a)} title="Sửa">✏️</button>
                          )}
                          {a.trangThaiDuyet === 'da_duyet' && (
                            <button
                              className="btn btn-sm btn-secondary"
                              onClick={() => openProcess(a)}
                              title={canEditProcess ? 'Cập nhật tiến độ hồ sơ' : 'Xem tiến độ hồ sơ'}
                            >
                              {canEditProcess ? '📋' : '👁️'}
                            </button>
                          )}
                          <button
                            className="btn btn-sm btn-secondary"
                            onClick={() => setDocApplicant(a)}
                            title="Mở Kho tài liệu số Google Drive của hồ sơ"
                          >
                            📁{(a._count?.documents || 0) > 0 ? ` ${a._count.documents}` : ''}
                          </button>
                          {a.ngayKetNapDuBi && (
                            <button
                              className="btn btn-sm btn-secondary"
                              onClick={() => setProbationApplicant(a)}
                              title="Sổ nhận xét Đảng viên Dự bị (3–6–9–12 tháng)"
                            >
                              🎖️
                            </button>
                          )}
                          {canEditProcess && a.trangThaiDuyet === 'da_duyet' && !isCancelled && (
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              onClick={() => handleQuickZaloNotice(a)}
                              disabled={zaloSendingId === a.id}
                              title="Gửi nhắc tiến độ 1 chạm qua Zalo Bot tới Chi bộ / Quần chúng"
                            >
                              {zaloSendingId === a.id ? '⏳' : '💬'}
                            </button>
                          )}
                          {canEditProcess && (
                            <button
                              className="btn btn-sm btn-secondary"
                              onClick={() => setTransferApplicant(a)}
                              title="Điều chuyển Chi bộ / Chuyển sinh hoạt Đảng"
                            >
                              🔄
                            </button>
                          )}
                          <button
                            className="btn btn-sm btn-secondary"
                            onClick={() => setHistoryTarget({
                              title: `🕒 Lịch sử thay đổi — ${a.hoTen}`,
                              subtitle: `Chi bộ: ${a.chiBoDangBo}${a.cccd ? ` · CCCD: ${a.cccd}` : ''}`,
                              entityId: a.id,
                            })}
                            title="Xem lịch sử thay đổi của quần chúng này"
                          >
                            🕒
                          </button>
                          {(userIsAdmin || (isThanhVien && a.trangThaiDuyet === 'tu_choi')) && (
                            <button
                              className="btn btn-sm btn-danger"
                              onClick={() => setShowDeleteConfirm(a.id)}
                              title={isThanhVien ? 'Xóa hồ sơ bị từ chối' : 'Xóa'}
                            >
                              🗑️
                            </button>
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
            pageSize={pageSize}
            onPage={setPage}
            onPageSizeChange={(next) => { setPageSize(next); setPage(1); }}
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
                {aiStatus.enabled && aiStatus.configured && aiStatus.ocrEnabled && (
                  <div
                    style={{
                      marginBottom: '0.9rem',
                      padding: '0.7rem 0.85rem',
                      borderRadius: '10px',
                      background: 'var(--color-bg-secondary)',
                      border: '1px dashed var(--color-border)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <span style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>
                        📷 Quét Giấy chứng nhận NTĐ / CCCD để điền tự động (Gemini AI)
                      </span>
                      <input
                        ref={ocrInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        style={{ display: 'none' }}
                        onChange={handleOcrFileChange}
                      />
                      <button
                        type="button"
                        className="btn btn-xs btn-secondary"
                        disabled={ocrLoading}
                        onClick={() => ocrInputRef.current?.click()}
                      >
                        {ocrLoading ? '⏳ Đang quét...' : '✨ Chọn ảnh / PDF'}
                      </button>
                    </div>
                    {ocrMessage && (
                      <div style={{ marginTop: '6px', fontSize: '11px', color: '#16a34a', lineHeight: 1.45 }}>
                        {ocrMessage}
                      </div>
                    )}
                  </div>
                )}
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
                <div className="form-group">
                  <label>Chi bộ / Đảng bộ *</label>
                  <SmartCombobox
                    allowCustom
                    required
                    disabled={isThanhVien}
                    options={chiBoList.map((cb) => cb.ten)}
                    value={formData.chiBoDangBo}
                    onChange={(val) => setFormData({ ...formData, chiBoDangBo: val })}
                    placeholder="-- Nhập hoặc chọn chi bộ/đảng bộ --"
                  />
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

                {/* Dự bị 12 tháng & Đảng viên hướng dẫn */}
                <div
                  style={{
                    marginTop: '0.75rem',
                    paddingTop: '0.75rem',
                    borderTop: '1px dashed var(--color-border)',
                  }}
                >
                  <div style={{ fontSize: 'var(--text-xs)', fontWeight: 700, color: 'var(--color-primary)', marginBottom: '0.6rem' }}>
                    🎖️ Theo dõi Kết nạp Dự bị (12 tháng) &amp; Đảng viên giúp đỡ
                  </div>
                  <div className="form-row">
                    <div className="form-group">
                      <label>Đảng viên chính thức giúp đỡ 1</label>
                      <input
                        type="text"
                        className="form-input"
                        value={formData.nguoiHuongDan1}
                        onChange={(e) => setFormData({ ...formData, nguoiHuongDan1: e.target.value })}
                        placeholder="Họ tên Đảng viên giúp đỡ 1"
                      />
                    </div>
                    <div className="form-group">
                      <label>Đảng viên chính thức giúp đỡ 2</label>
                      <input
                        type="text"
                        className="form-input"
                        value={formData.nguoiHuongDan2}
                        onChange={(e) => setFormData({ ...formData, nguoiHuongDan2: e.target.value })}
                        placeholder="Họ tên Đảng viên giúp đỡ 2"
                      />
                    </div>
                  </div>
                  <div className="form-row">
                    <div className="form-group">
                      <label>Ngày kết nạp (Đảng viên dự bị)</label>
                      <input
                        type="text"
                        className="form-input"
                        value={formData.ngayKetNapDuBi}
                        onChange={(e) => {
                          const val = e.target.value;
                          const autoDue = calculateProbationEndDate(val, 12);
                          setFormData({
                            ...formData,
                            ngayKetNapDuBi: val,
                            ngayChuyenChinhThucDuKien: autoDue || formData.ngayChuyenChinhThucDuKien,
                          });
                        }}
                        placeholder="dd/mm/yyyy"
                      />
                    </div>
                    <div className="form-group">
                      <label>Dự kiến chuyển chính thức (+12 tháng)</label>
                      <input
                        type="text"
                        className="form-input"
                        value={formData.ngayChuyenChinhThucDuKien}
                        onChange={(e) => setFormData({ ...formData, ngayChuyenChinhThucDuKien: e.target.value })}
                        placeholder="dd/mm/yyyy (tự động +12 tháng)"
                      />
                    </div>
                  </div>
                  <div className="form-row">
                    <div className="form-group">
                      <label>Ngày công nhận chính thức (nếu đã xét)</label>
                      <input
                        type="text"
                        className="form-input"
                        value={formData.ngayChuyenChinhThuc}
                        onChange={(e) => setFormData({ ...formData, ngayChuyenChinhThuc: e.target.value })}
                        placeholder="dd/mm/yyyy"
                      />
                    </div>
                    <div className="form-group">
                      <label>Số Quyết định / Số thẻ Đảng</label>
                      <input
                        type="text"
                        className="form-input"
                        value={formData.soTheDangQuyetDinh}
                        onChange={(e) => setFormData({ ...formData, soTheDangQuyetDinh: e.target.value })}
                        placeholder="VD: 123-QĐ/ĐU"
                      />
                    </div>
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
            <div className="modal-body" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
              {!canEditProcess ? (
                <>
                  <div className="alert alert-info" style={{ marginBottom: '1rem' }}>
                    ℹ️ Tài khoản Chi bộ chỉ được xem tiến độ và <strong>gửi đề nghị chuyển bước</strong> kèm minh chứng để Ban Xây dựng Đảng phê duyệt.
                  </div>
                  <ProcessTimeline quyTrinh={selectedApplicant.quyTrinh} />

                  {/* Form gửi đề nghị chuyển bước (C1) */}
                  <div className="card" style={{ marginTop: '16px', padding: '14px', background: 'var(--color-bg-secondary)' }}>
                    <h4 style={{ margin: '0 0 10px', fontSize: 'var(--text-sm)' }}>📤 Đề nghị Ban Xây dựng Đảng chuyển bước</h4>
                    <form onSubmit={handleSubmitStepRequest}>
                      <div className="chibo-form-grid">
                        <div className="form-group">
                          <label>Bước đề nghị *</label>
                          <select
                            className="form-input"
                            value={stepReqStep}
                            onChange={(e) => setStepReqStep(e.target.value)}
                            required
                          >
                            {(selectedApplicant.quyTrinh || []).map((st) => (
                              <option key={st.soThuTu} value={String(st.soThuTu)}>
                                Bước {st.soThuTu}: {st.tenQuyTrinh} ({STATUS_LABELS[st.trangThai] || st.trangThai})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="form-group">
                          <label>Trạng thái đề xuất *</label>
                          <select
                            className="form-input"
                            value={stepReqTargetStatus}
                            onChange={(e) => setStepReqTargetStatus(e.target.value)}
                          >
                            <option value={STATUSES.DA_GUI}>📤 Đã gửi hồ sơ lên Đảng ủy</option>
                            <option value={STATUSES.DANG_XU_LY}>⏳ Đang xử lý / thẩm tra</option>
                            <option value={STATUSES.DA_NHAN_PHAN_HOI}>✅ Hoàn thành / Đã nhận phản hồi</option>
                          </select>
                        </div>
                        <div className="form-group chibo-form-full">
                          <label>Ghi chú / Tóm tắt kết quả thực hiện của Chi bộ</label>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="Ví dụ: Chi bộ đã họp xét kết nạp ngày 05/12/2026 và chuyển biên bản..."
                            value={stepReqNote}
                            onChange={(e) => setStepReqNote(e.target.value)}
                          />
                        </div>
                        <div className="form-group chibo-form-full">
                          <label>Đính kèm minh chứng PDF / Ảnh (lưu Google Drive, không bắt buộc)</label>
                          <input
                            type="file"
                            className="form-input"
                            accept="application/pdf,image/*"
                            onChange={(e) => setStepReqFile(e.target.files?.[0] || null)}
                          />
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
                        <button type="submit" className="btn btn-sm btn-primary" disabled={submittingStepReq}>
                          {submittingStepReq ? '⏳ Đang gửi...' : '📤 Gửi đề nghị duyệt'}
                        </button>
                      </div>
                    </form>

                    {/* Lịch sử đề nghị của hồ sơ */}
                    <div style={{ marginTop: '14px', borderTop: '1px solid var(--color-border)', paddingTop: '10px' }}>
                      <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600, marginBottom: '6px' }}>
                        Đề nghị đã gửi ({stepRequests.length})
                      </div>
                      {loadingStepRequests ? (
                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>⏳ Đang tải...</div>
                      ) : stepRequests.length === 0 ? (
                        <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>Chưa có đề nghị chuyển bước nào.</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          {stepRequests.map((req) => (
                            <div
                              key={req.id}
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                gap: '8px',
                                flexWrap: 'wrap',
                                padding: '8px 10px',
                                background: 'var(--color-surface)',
                                border: '1px solid var(--color-border)',
                                borderRadius: '8px',
                                fontSize: 'var(--text-xs)',
                              }}
                            >
                              <div>
                                <strong>Bước {req.soThuTu}</strong> → {STATUS_LABELS[req.targetStatus] || req.targetStatus}
                                {req.note && <div style={{ color: 'var(--color-text-muted)', marginTop: '2px' }}>Ghi chú: {req.note}</div>}
                                {req.reviewNote && <div style={{ color: 'var(--color-primary)', marginTop: '2px' }}>Phản hồi duyệt ({req.reviewedBy}): {req.reviewNote}</div>}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                {req.documentId && (
                                  <a
                                    href={getApplicantDocumentFileUrl(req.documentId)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="btn btn-sm btn-secondary"
                                  >
                                    📎 Minh chứng
                                  </a>
                                )}
                                <span
                                  className={`status-badge ${
                                    req.status === 'approved'
                                      ? 'status-da_nhan_phan_hoi'
                                      : req.status === 'rejected'
                                      ? 'status-huy_ho_so'
                                      : 'status-da_gui'
                                  }`}
                                >
                                  {req.status === 'approved' ? '✅ Đã duyệt' : req.status === 'rejected' ? '❌ Từ chối' : '⏳ Chờ duyệt'}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                (selectedApplicant.quyTrinh || []).map(step => (
                  <div key={step.soThuTu} className="process-step-row">
                    <div className="process-step-head">
                      <div className="process-step-number">{step.soThuTu}</div>
                      <div className="process-step-info">
                        <div className="process-step-name">{step.tenQuyTrinh}</div>
                        {step.nguoiCapNhat && (
                          <div className="process-step-audit">
                            👤 {step.nguoiCapNhat}{step.gioCapNhat && ` · ${step.gioCapNhat}`}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="process-step-status-controls">
                      <div className="process-step-select-wrap">
                        <SmartCombobox
                          compact
                          allowCustom={false}
                          options={Object.entries(STATUS_LABELS).map(([k, v]) => ({ value: k, label: v }))}
                          value={step.trangThai}
                          onChange={(val) => handleUpdateStep(step.soThuTu, val)}
                          placeholder="Chọn trạng thái"
                        />
                      </div>
                      <span className={`status-badge status-${step.trangThai}`}>{STATUS_LABELS[step.trangThai]}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const target = selectedApplicant;
                  setShowProcessModal(false);
                  setFormDocxApplicant(target);
                }}
              >
                📄 Xuất biểu mẫu 05-HD
              </button>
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
              {isThanhVien ? (
                <p>
                  Hồ sơ <strong>bị từ chối</strong> này sẽ bị xóa khỏi danh sách Chi bộ (vẫn lưu lịch sử thao tác hệ thống). Bạn có thể tạo hoặc nộp lại hồ sơ mới bất kỳ lúc nào.
                </p>
              ) : (
                <p>Hồ sơ sẽ được chuyển vào <strong>Thùng rác</strong> và có thể khôi phục lại bởi Admin hoặc Biên tập viên.</p>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowDeleteConfirm(null)}>Hủy</button>
              <button className="btn btn-danger" onClick={() => handleDelete(showDeleteConfirm)}>
                {isThanhVien ? 'Xác nhận xóa hồ sơ' : 'Chuyển vào Thùng rác'}
              </button>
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

      <HistoryModal
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title={historyTarget?.title}
        subtitle={historyTarget?.subtitle}
        modules="applicant,process"
        entityId={historyTarget?.entityId || ''}
        currentUser={currentUser}
        chiBoList={chiBoList}
      />

      {/* ====== BULK UPDATE STEP MODAL (Admin & Biên tập viên) ====== */}
      {showBulkStepModal && canEditProcess && (
        <div className="modal-overlay" onClick={() => !bulkLoading && setShowBulkStepModal(false)}>
          <div className="modal" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>⚙️ Cập nhật bước đồng loạt ({validSelectedIds.length} hồ sơ)</h3>
              <button className="modal-close" onClick={() => !bulkLoading && setShowBulkStepModal(false)}>✕</button>
            </div>
            <form onSubmit={handleBulkUpdateStep}>
              <div className="modal-body">
                <div className="alert alert-info" style={{ marginBottom: '12px', fontSize: 'var(--text-xs)' }}>
                  ℹ️ Áp dụng cho các hồ sơ <strong>đã duyệt</strong> trong danh sách đã chọn; các hồ sơ đang chờ duyệt hoặc bị từ chối sẽ tự động bỏ qua.
                </div>
                <div className="form-group">
                  <label>Chọn bước quy trình *</label>
                  <SmartCombobox
                    allowCustom={false}
                    options={processStepsList.map((s) => ({
                      value: String(s.soThuTu),
                      label: `Bước ${s.soThuTu}: ${s.tenQuyTrinh}`,
                    }))}
                    value={bulkStepNum}
                    onChange={(val) => setBulkStepNum(val)}
                    placeholder="Chọn bước quy trình..."
                  />
                </div>
                <div className="form-group">
                  <label>Trạng thái mới *</label>
                  <SmartCombobox
                    allowCustom={false}
                    options={Object.entries(STATUS_LABELS).map(([k, v]) => ({ value: k, label: v }))}
                    value={bulkStepStatus}
                    onChange={(val) => setBulkStepStatus(val)}
                    placeholder="Chọn trạng thái..."
                  />
                </div>
                <div className="form-group">
                  <label>{bulkStepStatus === STATUSES.HUY_HO_SO ? 'Lý do từ chối *' : 'Ghi chú (tùy chọn)'}</label>
                  <textarea
                    className="form-input"
                    rows={3}
                    value={bulkStepNote}
                    onChange={(e) => setBulkStepNote(e.target.value)}
                    placeholder={bulkStepStatus === STATUSES.HUY_HO_SO ? 'Nhập lý do từ chối hồ sơ...' : 'Nhập ghi chú cập nhật đồng loạt nếu có...'}
                    required={bulkStepStatus === STATUSES.HUY_HO_SO}
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: 'var(--text-sm)', marginTop: '6px' }}>
                  <input
                    type="checkbox"
                    checked={bulkSendEmail}
                    onChange={(e) => setBulkSendEmail(e.target.checked)}
                  />
                  📧 Gửi email thông báo cho các Chi bộ/Đảng bộ tương ứng
                </label>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowBulkStepModal(false)} disabled={bulkLoading}>
                  Hủy
                </button>
                <button type="submit" className="btn btn-primary" disabled={bulkLoading || !bulkStepNum}>
                  {bulkLoading ? '⏳ Đang cập nhật...' : `✓ Cập nhật ${validSelectedIds.length} hồ sơ`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====== BULK DELETE CONFIRM MODAL (Admin only) ====== */}
      {showBulkDeleteConfirm && canBulkDelete && (
        <div className="modal-overlay" onClick={() => !bulkLoading && setShowBulkDeleteConfirm(false)}>
          <div className="modal" style={{ maxWidth: '480px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>⚠️ Xác nhận chuyển vào Thùng rác</h3>
              <button className="modal-close" onClick={() => !bulkLoading && setShowBulkDeleteConfirm(false)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ marginBottom: '10px' }}>
                Bạn có chắc chắn muốn chuyển <strong>{validSelectedIds.length}</strong> hồ sơ quần chúng đã chọn vào <strong>Thùng rác</strong>? Bạn vẫn có thể khôi phục lại trong mục Thùng rác.
              </p>
              <div
                style={{
                  maxHeight: '160px',
                  overflowY: 'auto',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  fontSize: 'var(--text-xs)',
                }}
              >
                {selectedApplicants.slice(0, 15).map((a, idx) => (
                  <div key={a.id} style={{ padding: '2px 0' }}>
                    {idx + 1}. <strong>{a.hoTen}</strong> — {a.chiBoDangBo}
                  </div>
                ))}
                {selectedApplicants.length > 15 && (
                  <div style={{ paddingTop: '4px', color: 'var(--color-text-muted)' }}>
                    ... và {selectedApplicants.length - 15} hồ sơ khác
                  </div>
                )}
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowBulkDeleteConfirm(false)} disabled={bulkLoading}>
                Hủy
              </button>
              <button type="button" className="btn btn-danger" onClick={handleBulkDelete} disabled={bulkLoading}>
                {bulkLoading ? '⏳ Đang chuyển...' : `🗑️ Chuyển ${validSelectedIds.length} hồ sơ vào Thùng rác`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====== TRASH MODAL (Soft Delete / Restore / Purge) ====== */}
      <TrashModal
        open={showTrashModal}
        onClose={() => setShowTrashModal(false)}
        userIsAdmin={userIsAdmin}
        onAlert={onAlert}
        onRestored={() => onReload()}
      />

      {/* ====== DIGITAL DOSSIER GOOGLE DRIVE MODAL ====== */}
      <ApplicantDocumentsModal
        applicant={docApplicant}
        processTemplates={processTemplates}
        onClose={() => setDocApplicant(null)}
        canPrecheck={false}
        onAlert={onAlert}
        onDocumentsChanged={() => onReload()}
      />

      {/* ====== PARTY FORMS DOCX 05-HD/VPTW MODAL ====== */}
      <PartyFormsDocxModal
        applicant={formDocxApplicant}
        chiBoList={chiBoList}
        onClose={() => setFormDocxApplicant(null)}
        onAlert={onAlert}
      />

      {/* ====== PROBATION 3-6-9-12 MONTH REVIEW JOURNAL ====== */}
      <ProbationReviewModal
        applicant={probationApplicant}
        onClose={() => setProbationApplicant(null)}
        onAlert={onAlert}
      />

      {/* ====== CHI BO UNIT TRANSFER MODAL ====== */}
      <UnitTransferModal
        applicant={transferApplicant}
        chiBoList={chiBoList}
        onClose={() => setTransferApplicant(null)}
        onAlert={onAlert}
        onTransferred={() => onReload()}
      />

      {/* ====== DATA HYGIENE SCANNER MODAL ====== */}
      <DataHygieneModal
        open={showHygieneModal}
        onClose={() => setShowHygieneModal(false)}
        applicants={applicants}
        onEditApplicant={(app) => openEdit(app)}
        onOpenProcess={(app) => openProcess(app)}
      />
    </>
  );
}
