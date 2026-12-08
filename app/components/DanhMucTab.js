'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  fetchChiBoList,
  createChiBo,
  updateChiBoAPI,
  bulkDeleteChiBoAPI,
  fetchProcessTemplates,
  createProcessTemplate,
  renameProcessTemplate,
  deleteProcessTemplate,
  updateProcessTemplatesOrder,
  syncProcessTemplatesWithApplicants,
  seedDefaultProcessChecklistsAPI,
} from '../lib/apiClient';
import { DOCUMENT_TYPE_OPTIONS, DOCUMENT_TYPE_LABELS } from '../lib/constants';
import { parseRequiredDocTypes } from '../lib/docChecklist';
import {
  exportChiBoToXlsx,
  exportImportTemplateChiBo,
  parseXlsxFileChiBo
} from '../lib/excelUtils';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';
import SmartCombobox from './SmartCombobox';
import HistoryModal from './HistoryModal';
import { SearchIcon } from './Icons';

// =============================================
// Danh Mục Tab Component
// =============================================
export default function DanhMucTab({ onAlert, onChiBoChanged, onReload, currentUser, chiBoList: globalChiBoList = [], onOpenChiBoApplicants }) {
  const [subTab, setSubTab] = useState('quyTrinh');
  const [stepPage, setStepPage] = useState(1);
  const [stepPageSize, setStepPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [chiBoPage, setChiBoPage] = useState(1);
  const [chiBoPageSize, setChiBoPageSize] = useState(DEFAULT_PAGE_SIZE);

  // ---- Quy trình state ----
  const [steps, setSteps] = useState([]);
  const [newStepName, setNewStepName] = useState('');
  const [newStepSla, setNewStepSla] = useState('0');
  const [editingStep, setEditingStep] = useState(null);
  const [editStepName, setEditStepName] = useState('');
  const [editStepSla, setEditStepSla] = useState('0');
  const [editStepDocs, setEditStepDocs] = useState([]);
  const [deletingStep, setDeletingStep] = useState(null);

  const [draggedItemIdx, setDraggedItemIdx] = useState(null);
  const [dragOverItemIdx, setDragOverItemIdx] = useState(null);
  const [hasOrderChanged, setHasOrderChanged] = useState(false);
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const [historyTarget, setHistoryTarget] = useState(null);

  // ---- Chi bộ state ----
  const [chiBoList, setChiBoList] = useState([]);
  const [newChiBo, setNewChiBo] = useState({ ten: '', biThu: '', chanhVanPhong: '', soDienThoai: '', email: '', zaloChatId: '' });
  const [editingChiBo, setEditingChiBo] = useState(null); // object { ten, biThu, ... }
  const [editChiBo, setEditChiBo] = useState({ ten: '', biThu: '', chanhVanPhong: '', soDienThoai: '', email: '', zaloChatId: '' });
  const [selectedChiBoNames, setSelectedChiBoNames] = useState([]);
  const [deleteChiBoTargets, setDeleteChiBoTargets] = useState([]); // array of tên Chi bộ
  const [transferChiBoName, setTransferChiBoName] = useState('');
  const [isDeletingChiBo, setIsDeletingChiBo] = useState(false);
  const [qrTarget, setQrTarget] = useState(null);
  const [chiBoSearch, setChiBoSearch] = useState('');
  const [stepSearch, setStepSearch] = useState('');

  // ---- Import state ----
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);

  // ---- Load data ----
  const loadSteps = useCallback(async () => {
    try {
      setSteps(await fetchProcessTemplates());
    } catch (err) { console.error(err); }
  }, []);

  const loadChiBo = useCallback(async () => {
    try {
      setChiBoList(await fetchChiBoList());
    } catch (err) { console.error(err); }
  }, []);

  useEffect(() => {
    loadSteps();
    loadChiBo();
  }, [loadSteps, loadChiBo]);

  // =============================================
  // QUY TRÌNH HANDLERS
  // =============================================
  const handleAddStep = async (e) => {
    e.preventDefault();
    try {
      const updated = await createProcessTemplate(newStepName, Number(newStepSla || 0));
      setSteps(updated);
      setNewStepName('');
      setNewStepSla('0');
      onAlert({ type: 'success', message: 'Đã thêm bước quy trình và đồng bộ tất cả hồ sơ!' });
      if (onReload) onReload();
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    }
  };

  const handleEditStep = (step) => {
    setEditingStep(step);
    setEditStepName(step.tenQuyTrinh);
    setEditStepSla(String(step.slaDays || 0));
    setEditStepDocs(parseRequiredDocTypes(step.requiredDocTypes));
  };

  const handleSaveStep = async (e) => {
    e.preventDefault();
    try {
      const updated = await renameProcessTemplate(
        editingStep.soThuTu,
        editStepName,
        Number(editStepSla || 0),
        editStepDocs
      );
      setSteps(updated);
      setEditingStep(null);
      onAlert({ type: 'success', message: 'Đã cập nhật bước quy trình, SLA, checklist giấy tờ và đồng bộ hồ sơ!' });
      if (onReload) onReload();
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    }
  };

  const handleSeedDefaultChecklists = async () => {
    try {
      const updated = await seedDefaultProcessChecklistsAPI();
      setSteps(updated);
      onAlert({ type: 'success', message: 'Đã áp dụng checklist giấy tờ bắt buộc mẫu cho các bước trống!' });
      if (onReload) onReload();
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    }
  };

  const handleDeleteStep = async (soThuTu) => {
    try {
      const updated = await deleteProcessTemplate(soThuTu);
      setSteps(updated);
      setDeletingStep(null);
      onAlert({ type: 'success', message: 'Đã xóa bước và đồng bộ tất cả hồ sơ!' });
      if (onReload) onReload();
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    }
  };

  const handleDragStart = (e, index) => {
    if (stepSearch !== '') return; // Không cho kéo thả khi đang tìm kiếm
    setDraggedItemIdx(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragEnter = (e, index) => {
    if (stepSearch !== '') return;
    setDragOverItemIdx(index);
  };

  const handleDragEnd = () => {
    if (draggedItemIdx !== null && dragOverItemIdx !== null && draggedItemIdx !== dragOverItemIdx) {
      const newSteps = [...steps];
      const draggedItem = newSteps[draggedItemIdx];
      newSteps.splice(draggedItemIdx, 1);
      newSteps.splice(dragOverItemIdx, 0, draggedItem);
      setSteps(newSteps);
      setHasOrderChanged(true);
    }
    setDraggedItemIdx(null);
    setDragOverItemIdx(null);
  };

  const handleMoveStepToPosition = (fromIdx, targetPosOneBased) => {
    const targetIdx = Number(targetPosOneBased) - 1;
    if (Number.isNaN(targetIdx) || targetIdx < 0 || targetIdx >= steps.length || targetIdx === fromIdx) return;
    const newSteps = [...steps];
    const [moved] = newSteps.splice(fromIdx, 1);
    newSteps.splice(targetIdx, 0, moved);
    setSteps(newSteps);
    setHasOrderChanged(true);
    const targetPage = Math.floor(targetIdx / stepPageSize) + 1;
    setStepPage(targetPage);
  };

  const handleSaveOrder = async () => {
    try {
      setIsSavingOrder(true);
      const orderedTemplates = steps.map((s, idx) => ({
        id: s.id,
        oldThuTu: s.soThuTu,
        newThuTu: idx + 1
      }));
      const updated = await updateProcessTemplatesOrder(orderedTemplates);
      setSteps(updated);
      setHasOrderChanged(false);
      onAlert({ type: 'success', message: 'Đã cập nhật thứ tự mới và đồng bộ tất cả hồ sơ!' });
      if (onReload) onReload();
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    } finally {
      setIsSavingOrder(false);
    }
  };

  // =============================================
  // CHI BỘ HANDLERS
  // =============================================
  const handleFileSelectChiBo = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportResult(null);
    setIsImporting(true);
    onAlert({ type: 'info', message: '⏳ Đang đọc file Excel...' });

    try {
      const { data, errors } = await parseXlsxFileChiBo(file);
      
      if (data.length === 0 && errors.length === 0) {
        throw new Error('File không có dữ liệu hợp lệ.');
      }

      let successCount = 0;
      const details = [...errors];

      if (data.length > 0) {
        onAlert({ type: 'info', message: `⏳ Đang nhập ${data.length} Chi bộ/Đảng bộ...` });
        for (const row of data) {
          try {
            await createChiBo(row);
            successCount++;
          } catch (err) {
            details.push(`Lỗi dòng "${row.ten}": ${err.message}`);
          }
        }
        
        setChiBoList(await fetchChiBoList());
        if (onChiBoChanged) onChiBoChanged();
      }

      setImportResult({ successCount, errorCount: details.length, details });
      
      if (details.length === 0) {
        onAlert({ type: 'success', message: `✅ Đã nhập thành công ${successCount} đơn vị.` });
      } else {
        onAlert({ type: 'warning', message: `Đã nhập ${successCount} đơn vị. Có ${details.length} lỗi (xem chi tiết).` });
      }

    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    } finally {
      setIsImporting(false);
      e.target.value = ''; // Reset file input
    }
  };

  const handleAddChiBo = async (e) => {
    e.preventDefault();
    try {
      await createChiBo(newChiBo);
      setChiBoList(await fetchChiBoList());
      setNewChiBo({ ten: '', biThu: '', chanhVanPhong: '', soDienThoai: '', email: '', zaloChatId: '' });
      onAlert({ type: 'success', message: 'Đã thêm chi bộ/đảng bộ mới!' });
      if (onChiBoChanged) onChiBoChanged();
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    }
  };

  const handleEditChiBo = (cb) => {
    setEditingChiBo(cb);
    setEditChiBo({
      ten: cb.ten,
      biThu: cb.biThu || '',
      chanhVanPhong: cb.chanhVanPhong || '',
      soDienThoai: cb.soDienThoai || '',
      email: cb.email || '',
      zaloChatId: cb.zaloChatId || '',
    });
  };

  const handleSaveChiBo = async (e) => {
    e.preventDefault();
    try {
      await updateChiBoAPI(editingChiBo.ten, editChiBo);
      setChiBoList(await fetchChiBoList());
      setEditingChiBo(null);
      onAlert({ type: 'success', message: 'Đã cập nhật chi bộ/đảng bộ!' });
      if (onChiBoChanged) onChiBoChanged();
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    }
  };

  const validChiBoNamesSet = useMemo(
    () => new Set(chiBoList.map((cb) => cb.ten)),
    [chiBoList]
  );
  const validSelectedChiBoNames = useMemo(
    () => selectedChiBoNames.filter((name) => validChiBoNamesSet.has(name)),
    [selectedChiBoNames, validChiBoNamesSet]
  );
  const selectedChiBoSet = useMemo(
    () => new Set(validSelectedChiBoNames),
    [validSelectedChiBoNames]
  );

  const openDeleteChiBoModal = (names) => {
    const clean = [...new Set((names || []).filter(Boolean))];
    if (clean.length === 0) return;
    setDeleteChiBoTargets(clean);
    setTransferChiBoName('');
  };

  const handleConfirmDeleteChiBo = async () => {
    if (deleteChiBoTargets.length === 0) return;
    setIsDeletingChiBo(true);
    try {
      const res = await bulkDeleteChiBoAPI(deleteChiBoTargets, transferChiBoName.trim());
      setChiBoList(await fetchChiBoList());
      setDeleteChiBoTargets([]);
      setTransferChiBoName('');
      setSelectedChiBoNames((prev) => prev.filter((n) => !deleteChiBoTargets.includes(n)));

      const parts = [`Đã xóa ${res.deletedCount} chi bộ/đảng bộ!`];
      if (res.transferredCount > 0) {
        parts.unshift(
          `Đã chuyển ${res.transferredCount} hồ sơ quần chúng sang "${res.transferToTen}"${res.createdTempChiBo ? ' (tạo Chi bộ tạm)' : ''}`
        );
      }
      onAlert({ type: 'success', message: parts.join(' ') });
      if (onChiBoChanged) await onChiBoChanged();
      else if (onReload) await onReload();
    } catch (err) {
      onAlert({ type: 'error', message: err.message });
    } finally {
      setIsDeletingChiBo(false);
    }
  };

  // ---- Filtered lists ----
  const filteredSteps = steps.filter(s =>
    s.tenQuyTrinh.toLowerCase().includes(stepSearch.toLowerCase())
  );
  const totalStepPages = Math.max(1, Math.ceil(filteredSteps.length / stepPageSize));
  const safeStepPage = Math.min(stepPage, totalStepPages);
  const pagedSteps = filteredSteps.slice((safeStepPage - 1) * stepPageSize, safeStepPage * stepPageSize);

  const filteredChiBo = [...chiBoList]
    .reverse() // Mới nhất lên đầu
    .filter(cb =>
      (cb.ten || '').toLowerCase().includes(chiBoSearch.toLowerCase()) ||
      (cb.biThu || '').toLowerCase().includes(chiBoSearch.toLowerCase())
    );
  const totalChiBoPages = Math.max(1, Math.ceil(filteredChiBo.length / chiBoPageSize));
  const safeChiBoPage = Math.min(chiBoPage, totalChiBoPages);
  const pagedChiBo = filteredChiBo.slice((safeChiBoPage - 1) * chiBoPageSize, safeChiBoPage * chiBoPageSize);

  const isAllChiBoPageSelected =
    pagedChiBo.length > 0 && pagedChiBo.every((cb) => selectedChiBoSet.has(cb.ten));

  const toggleSelectChiBo = (ten) => {
    setSelectedChiBoNames((prev) =>
      prev.includes(ten) ? prev.filter((item) => item !== ten) : [...prev, ten]
    );
  };

  const toggleSelectChiBoPage = () => {
    const pageNames = pagedChiBo.map((cb) => cb.ten);
    if (isAllChiBoPageSelected) {
      const pageSet = new Set(pageNames);
      setSelectedChiBoNames((prev) => prev.filter((name) => !pageSet.has(name)));
    } else {
      setSelectedChiBoNames((prev) => [...new Set([...prev, ...pageNames])]);
    }
  };

  const deleteTargetsSet = useMemo(() => new Set(deleteChiBoTargets), [deleteChiBoTargets]);
  const deleteTargetObjects = useMemo(
    () =>
      deleteChiBoTargets.map((name) => {
        const found = chiBoList.find((cb) => cb.ten === name);
        return found || { ten: name, applicantCount: 0, totalApplicantCount: 0 };
      }),
    [deleteChiBoTargets, chiBoList]
  );
  const totalActiveAffected = useMemo(
    () => deleteTargetObjects.reduce((sum, cb) => sum + (cb.applicantCount || 0), 0),
    [deleteTargetObjects]
  );
  const totalAllAffected = useMemo(
    () => deleteTargetObjects.reduce((sum, cb) => sum + (cb.totalApplicantCount ?? cb.applicantCount ?? 0), 0),
    [deleteTargetObjects]
  );
  const remainingChiBoOptions = useMemo(
    () =>
      chiBoList
        .filter((cb) => !deleteTargetsSet.has(cb.ten))
        .map((cb) => cb.ten)
        .sort((a, b) => a.localeCompare(b, 'vi')),
    [chiBoList, deleteTargetsSet]
  );

  return (
    <div className="danhmuc-container">
      {/* Sub Tabs */}
      <div className="danhmuc-subtabs">
        <button
          className={`danhmuc-subtab-btn ${subTab === 'quyTrinh' ? 'active' : ''}`}
          onClick={() => setSubTab('quyTrinh')}
          id="subtab-quytrinh"
        >
          <span className="danhmuc-subtab-icon">📋</span>
          <span>Danh mục Quy trình</span>
          <span className="danhmuc-subtab-count">{steps.length}</span>
        </button>
        <button
          className={`danhmuc-subtab-btn ${subTab === 'chiBo' ? 'active' : ''}`}
          onClick={() => setSubTab('chiBo')}
          id="subtab-chibo"
        >
          <span className="danhmuc-subtab-icon">🏛️</span>
          <span>Chi bộ / Đảng bộ</span>
          <span className="danhmuc-subtab-count">{chiBoList.length}</span>
        </button>
      </div>

      {/* ====== QUY TRÌNH SUB-TAB ====== */}
      {subTab === 'quyTrinh' && (
        <div className="danhmuc-panel">
          <div className="danhmuc-panel-header">
            <div>
              <h3 className="danhmuc-panel-title">Danh mục Bước Quy trình Kết nạp</h3>
              <p className="danhmuc-panel-desc">
                Quản lý các bước quy trình mẫu. Thứ tự và tên bước sẽ được áp dụng khi tạo hồ sơ mới.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              {hasOrderChanged && (
                <button
                  className="btn btn-primary btn-sm"
                  onClick={handleSaveOrder}
                  disabled={isSavingOrder}
                  title="Lưu lại thứ tự các bước vừa thay đổi"
                  style={{ animation: isSavingOrder ? 'none' : 'pulse 2s infinite', opacity: isSavingOrder ? 0.7 : 1 }}
                >
                  {isSavingOrder ? '⏳ Đang lưu đồng bộ...' : '💾 Lưu thứ tự mới'}
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleSeedDefaultChecklists}
                title="Áp dụng checklist giấy tờ bắt buộc theo Điều lệ Đảng cho các bước chưa gán"
              >
                📋 Áp dụng checklist mẫu
              </button>
              <button
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                  const conf = window.confirm('Quá trình này sẽ đồng bộ toàn bộ tên và thứ tự của mẫu vào TẤT CẢ hồ sơ, đồng thời xóa các bước thừa. Bạn có chắc chắn?');
                  if (!conf) return;
                  try {
                    onAlert({ type: 'info', message: '⏳ Đang đồng bộ hóa tất cả hồ sơ, vui lòng đợi...' });
                    await syncProcessTemplatesWithApplicants();
                    loadSteps();
                    if (onReload) onReload();
                    onAlert({ type: 'success', message: '✅ Đã đồng bộ tất cả hồ sơ theo danh mục mẫu thành công!' });
                  } catch (err) {
                    onAlert({ type: 'error', message: 'Lỗi đồng bộ: ' + err.message });
                  }
                }}
                title="Đồng bộ ngay toàn bộ hồ sơ theo danh mục"
              >
                🔄 Đồng bộ tất cả hồ sơ
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setHistoryTarget({
                  title: '🕒 Lịch sử thay đổi — Quy trình mẫu',
                  subtitle: 'Toàn bộ lịch sử thêm, sửa tên, sắp xếp lại hoặc xóa bước quy trình',
                  modules: 'process_template',
                  entityId: '',
                })}
                title="Xem lịch sử thay đổi danh mục quy trình"
              >
                🕒 Lịch sử
              </button>
            </div>
          </div>

          {/* Add form */}
          <div className="danhmuc-add-card">
            <div className="danhmuc-add-card-title">
              <span>➕</span> Thêm bước mới
            </div>
            <form onSubmit={handleAddStep} className="danhmuc-add-form" style={{ flexWrap: 'wrap' }}>
              <input
                id="input-new-step"
                type="text"
                className="form-input"
                placeholder="Nhập tên bước quy trình..."
                value={newStepName}
                onChange={(e) => setNewStepName(e.target.value)}
                required
                style={{ flex: '1 1 260px' }}
              />
              <input
                type="number"
                min="0"
                max="365"
                className="form-input"
                style={{ width: '130px' }}
                placeholder="SLA (ngày)"
                title="Định mức SLA (số ngày tối đa; 0 = không giới hạn)"
                value={newStepSla}
                onChange={(e) => setNewStepSla(e.target.value)}
              />
              <button type="submit" className="btn btn-accent" id="btn-add-step">
                Thêm bước
              </button>
            </form>
          </div>

          {/* Search */}
          <div className="toolbar" style={{ marginBottom: '1rem' }}>
            <div className="toolbar-search">
              <span className="toolbar-search-icon"><SearchIcon size={15} /></span>
              <input
                type="text"
                placeholder="Tìm kiếm bước quy trình..."
                value={stepSearch}
                onChange={(e) => { setStepSearch(e.target.value); setStepPage(1); }}
              />
              {stepSearch && (
                <button
                  type="button"
                  className="smart-search-clear"
                  onClick={() => { setStepSearch(''); setStepPage(1); }}
                  title="Xóa từ khóa"
                >
                  ✕
                </button>
              )}
            </div>
            <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
              {filteredSteps.length} / {steps.length} bước
            </div>
          </div>

          {/* Steps list */}
          {filteredSteps.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">📋</div>
              <h3>Không có bước nào</h3>
              <p>Thêm bước quy trình đầu tiên ở trên</p>
            </div>
          ) : (
            <>
              <div className="danhmuc-list">
                {pagedSteps.map((step, idx) => {
                  const actualIdx = (safeStepPage - 1) * stepPageSize + idx;
                  return (
                  <div
                    key={step.id || step.soThuTu}
                    className={`danhmuc-item ${draggedItemIdx === actualIdx ? 'dragging' : ''} ${dragOverItemIdx === actualIdx ? 'drag-over' : ''}`}
                    draggable={stepSearch === ''}
                    onDragStart={(e) => handleDragStart(e, actualIdx)}
                    onDragEnter={(e) => handleDragEnter(e, actualIdx)}
                    onDragEnd={handleDragEnd}
                    onDragOver={(e) => e.preventDefault()}
                    style={{ opacity: draggedItemIdx === actualIdx ? 0.5 : 1 }}
                  >
                    {/* Drag Handle */}
                    <div
                      className="danhmuc-drag-handle"
                      style={{ padding: '0 8px', color: '#999', cursor: stepSearch === '' ? 'grab' : 'default', fontSize: '1.2rem' }}
                      title={stepSearch === '' ? "Kéo thả để đổi vị trí" : "Không thể kéo thả khi đang tìm kiếm"}
                    >
                      ☰
                    </div>

                    {/* Step number */}
                    <div className="danhmuc-item-number">{step.soThuTu}</div>

                    {/* Inline edit or display */}
                    {editingStep?.soThuTu === step.soThuTu ? (
                      <form onSubmit={handleSaveStep} className="danhmuc-inline-edit" style={{ flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          className="form-input"
                          value={editStepName}
                          onChange={(e) => setEditStepName(e.target.value)}
                          autoFocus
                          required
                          id={`edit-step-${step.soThuTu}`}
                          style={{ flex: '1 1 240px' }}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>SLA (ngày):</span>
                          <input
                            type="number"
                            min="0"
                            max="365"
                            className="form-input"
                            style={{ width: '80px' }}
                            value={editStepSla}
                            onChange={(e) => setEditStepSla(e.target.value)}
                            title="Số ngày SLA tối đa (0 = không giới hạn)"
                          />
                        </div>
                        <button type="submit" className="btn btn-sm btn-primary">Lưu</button>
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary"
                          onClick={() => setEditingStep(null)}
                        >
                          Hủy
                        </button>
                        <div style={{ flex: '1 1 100%', display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px', paddingTop: '6px', borderTop: '1px dashed var(--color-border)' }}>
                          <span style={{ fontSize: '11px', color: 'var(--color-text-muted)', width: '100%' }}>
                            📑 Giấy tờ bắt buộc cho bước này:
                          </span>
                          {DOCUMENT_TYPE_OPTIONS.filter((o) => o.value !== 'khac').map((opt) => {
                            const checked = editStepDocs.includes(opt.value);
                            return (
                              <label
                                key={opt.value}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  fontSize: '11px',
                                  padding: '3px 7px',
                                  borderRadius: '6px',
                                  border: '1px solid var(--color-border)',
                                  background: checked ? 'rgba(217, 119, 6, 0.14)' : 'var(--color-surface)',
                                  cursor: 'pointer',
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(ev) => {
                                    setEditStepDocs((prev) =>
                                      ev.target.checked
                                        ? [...prev, opt.value]
                                        : prev.filter((x) => x !== opt.value)
                                    );
                                  }}
                                />
                                {opt.label}
                              </label>
                            );
                          })}
                        </div>
                      </form>
                    ) : (
                      <>
                        <div className="danhmuc-item-name" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span>{step.tenQuyTrinh}</span>
                          {Number(step.slaDays || 0) > 0 && (
                            <span
                              className="status-badge status-da_gui"
                              style={{ fontSize: '11px', padding: '1px 7px' }}
                              title="Định mức SLA tối đa cho bước này"
                            >
                              ⏱️ SLA: {step.slaDays} ngày
                            </span>
                          )}
                          {parseRequiredDocTypes(step.requiredDocTypes).map((dt) => (
                            <span
                              key={dt}
                              className="status-badge status-dang_xu_ly"
                              style={{ fontSize: '11px', padding: '1px 7px' }}
                              title="Giấy tờ bắt buộc cho bước này"
                            >
                              📑 {DOCUMENT_TYPE_LABELS[dt] || dt}
                            </span>
                          ))}
                        </div>
                        <div className="danhmuc-item-actions" style={{ alignItems: 'center' }}>
                          {stepSearch === '' && steps.length > 1 && (
                            <div style={{ width: '104px' }} title="Chuyển nhanh bước đến vị trí khác">
                              <SmartCombobox
                                compact
                                allowCustom={false}
                                options={steps.map((_, posIdx) => ({
                                  value: String(posIdx + 1),
                                  label: `Vị trí ${posIdx + 1}`,
                                }))}
                                value={String(actualIdx + 1)}
                                onChange={(val) => handleMoveStepToPosition(actualIdx, val)}
                                placeholder="Vị trí"
                              />
                            </div>
                          )}
                          <button
                            className="btn btn-sm btn-secondary"
                            onClick={() => handleEditStep(step)}
                            title="Sửa tên"
                            id={`btn-edit-step-${step.soThuTu}`}
                          >
                            ✏️
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            onClick={() => setHistoryTarget({
                              title: `🕒 Lịch sử bước #${step.soThuTu} — ${step.tenQuyTrinh}`,
                              subtitle: 'Lịch sử chỉnh sửa bước quy trình mẫu',
                              modules: 'process_template',
                              entityId: step.id || '',
                            })}
                            title="Xem lịch sử thay đổi bước này"
                          >
                            🕒
                          </button>
                          <button
                            className="btn btn-sm btn-danger"
                            onClick={() => setDeletingStep(step)}
                            title="Xóa bước"
                            id={`btn-delete-step-${step.soThuTu}`}
                          >
                            🗑️
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                  );
                })}
              </div>
              <Pagination
                page={safeStepPage}
                totalItems={filteredSteps.length}
                pageSize={stepPageSize}
                unitLabel="bước"
                onPage={setStepPage}
                onPageSizeChange={(next) => { setStepPageSize(next); setStepPage(1); }}
              />
            </>
          )}

          {/* Info note */}
          <div className="danhmuc-info-note">
            <span>✅</span>
            <span>
              Mọi thay đổi về bước quy trình sẽ <strong>tự động đồng bộ</strong> lên tất cả hồ sơ hiện có.
              Tiến độ đã thực hiện được giữ nguyên — chỉ cập nhật tên bước và thêm/xóa bước mới.
            </span>
          </div>
        </div>
      )}

      {/* ====== CHI BỘ SUB-TAB ====== */}
      {subTab === 'chiBo' && (
        <div className="danhmuc-panel">
          <div className="danhmuc-panel-header">
            <div>
              <h3 className="danhmuc-panel-title">Danh mục Chi bộ / Đảng bộ cơ sở</h3>
              <p className="danhmuc-panel-desc">
                Quản lý danh sách chi bộ, đảng bộ cơ sở cùng thông tin liên hệ. Danh sách này được dùng để phân loại hồ sơ quần chúng.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button 
                className="btn btn-secondary btn-sm" 
                onClick={async () => await exportImportTemplateChiBo()}
                title="Tải file Excel mẫu để nhập dữ liệu"
              >
                📥 Tải file mẫu
              </button>
              
              <label className={`btn btn-secondary btn-sm ${isImporting ? 'disabled' : ''}`} style={{ cursor: isImporting ? 'not-allowed' : 'pointer' }}>
                {isImporting ? '⏳ Đang xử lý...' : '📤 Nhập từ Excel'}
                <input 
                  type="file" 
                  accept=".xlsx,.xls" 
                  style={{ display: 'none' }} 
                  onChange={handleFileSelectChiBo}
                  disabled={isImporting}
                />
              </label>

              <button 
                className="btn btn-secondary btn-sm" 
                onClick={async () => await exportChiBoToXlsx(chiBoList)}
                title="Xuất toàn bộ danh sách hiện tại ra Excel"
                disabled={chiBoList.length === 0}
              >
                📊 Xuất Excel
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setHistoryTarget({
                  title: '🕒 Lịch sử thay đổi — Chi bộ / Đảng bộ',
                  subtitle: 'Toàn bộ lịch sử thêm, sửa thông tin, đổi tên hoặc xóa đơn vị',
                  modules: 'chibo',
                  entityId: '',
                })}
                title="Xem lịch sử thay đổi Chi bộ / Đảng bộ"
              >
                🕒 Lịch sử
              </button>
            </div>
          </div>

          {/* Import Result Panel */}
          {importResult && (
            <div className={`alert ${importResult.errorCount > 0 ? 'alert-warning' : 'alert-success'}`} style={{ marginBottom: '1rem' }}>
              <div style={{ fontWeight: 600, marginBottom: '0.5rem' }}>
                Kết quả nhập dữ liệu:
                ✅ {importResult.successCount} thành công 
                {importResult.errorCount > 0 && ` | ❌ ${importResult.errorCount} lỗi`}
              </div>
              {importResult.details.length > 0 && (
                <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: '0.85rem' }}>
                  {importResult.details.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Add form */}
          <div className="danhmuc-add-card">
            <div className="danhmuc-add-card-title">
              <span>➕</span> Thêm chi bộ / đảng bộ mới
            </div>
            <form onSubmit={handleAddChiBo}>
              <div className="chibo-form-grid">
                <div className="form-group chibo-form-full">
                  <label htmlFor="input-new-chibo">Tên Chi bộ / Đảng bộ *</label>
                  <input
                    id="input-new-chibo"
                    type="text"
                    className="form-input"
                    placeholder="Ví dụ: Chi bộ Trường THPT Lê Quý Đôn..."
                    value={newChiBo.ten}
                    onChange={(e) => setNewChiBo({ ...newChiBo, ten: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Bí thư</label>
                  <input
                    type="text" className="form-input"
                    placeholder="Nguyễn Văn A"
                    value={newChiBo.biThu}
                    onChange={(e) => setNewChiBo({ ...newChiBo, biThu: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Chánh Văn phòng</label>
                  <input
                    type="text" className="form-input"
                    placeholder="Trần Thị B"
                    value={newChiBo.chanhVanPhong}
                    onChange={(e) => setNewChiBo({ ...newChiBo, chanhVanPhong: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Số điện thoại</label>
                  <input
                    type="tel" className="form-input"
                    placeholder="0901234567"
                    value={newChiBo.soDienThoai}
                    onChange={(e) => setNewChiBo({ ...newChiBo, soDienThoai: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Email liên hệ</label>
                  <input
                    type="email" className="form-input"
                    placeholder="chibo@example.com"
                    value={newChiBo.email}
                    onChange={(e) => setNewChiBo({ ...newChiBo, email: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Zalo Bot Chat ID (nhận tin riêng)</label>
                  <input
                    type="text" className="form-input"
                    placeholder="VD: 6ede9afa66b88fe6d6a9"
                    value={newChiBo.zaloChatId}
                    onChange={(e) => setNewChiBo({ ...newChiBo, zaloChatId: e.target.value })}
                  />
                </div>
              </div>
              <div style={{ marginTop: '1rem' }}>
                <button type="submit" className="btn btn-accent" id="btn-add-chibo">
                  ➕ Thêm mới
                </button>
              </div>
            </form>
          </div>

          {/* Search + count */}
          <div className="toolbar" style={{ marginBottom: '1rem' }}>
            <div className="toolbar-search">
              <span className="toolbar-search-icon"><SearchIcon size={15} /></span>
              <input
                type="text"
                placeholder="Tìm kiếm chi bộ, bí thư..."
                value={chiBoSearch}
                onChange={(e) => { setChiBoSearch(e.target.value); setChiBoPage(1); }}
              />
              {chiBoSearch && (
                <button
                  type="button"
                  className="smart-search-clear"
                  onClick={() => { setChiBoSearch(''); setChiBoPage(1); }}
                  title="Xóa từ khóa"
                >
                  ✕
                </button>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              {pagedChiBo.length > 0 && (
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={toggleSelectChiBoPage}
                  id="btn-select-page-chibo"
                >
                  {isAllChiBoPageSelected ? '☑️ Bỏ chọn trang này' : '☐ Chọn tất cả trang này'}
                </button>
              )}
              <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                {filteredChiBo.length} / {chiBoList.length} đơn vị
              </span>
            </div>
          </div>

          {/* Bulk action bar for Chi bo */}
          {validSelectedChiBoNames.length > 0 && (
            <div
              className="bulk-action-bar"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                padding: '10px 14px',
                marginBottom: '12px',
                borderRadius: '10px',
                background: 'rgba(196, 30, 42, 0.08)',
                border: '1px solid rgba(196, 30, 42, 0.28)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                  ☑️ Đã chọn <strong>{validSelectedChiBoNames.length}</strong> đơn vị
                </span>
                {filteredChiBo.length > validSelectedChiBoNames.length && (
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => setSelectedChiBoNames(filteredChiBo.map((cb) => cb.ten))}
                  >
                    Chọn tất cả {filteredChiBo.length} đơn vị đang lọc
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={() => setSelectedChiBoNames([])}
                >
                  ✕ Bỏ chọn
                </button>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                id="btn-bulk-delete-chibo"
                onClick={() => openDeleteChiBoModal(validSelectedChiBoNames)}
              >
                🗑️ Xóa {validSelectedChiBoNames.length} chi bộ đã chọn
              </button>
            </div>
          )}

          {/* Chi bo list */}
          {filteredChiBo.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">🏛️</div>
              <h3>Không tìm thấy đơn vị nào</h3>
              <p>Thêm chi bộ/đảng bộ đầu tiên ở trên</p>
            </div>
          ) : (
            <>
              <div className="danhmuc-list">
                {pagedChiBo.map((cb, idx) => {
                  const rowNum = (safeChiBoPage - 1) * chiBoPageSize + idx + 1;
                  const isSelected = selectedChiBoSet.has(cb.ten);
                  return (
                  <div
                    key={cb.ten}
                    className="danhmuc-item chibo-item-rich"
                    style={isSelected ? { backgroundColor: 'rgba(196, 30, 42, 0.06)' } : undefined}
                  >
                    {/* Multi-select checkbox */}
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectChiBo(cb.ten)}
                      aria-label={`Chọn ${cb.ten}`}
                      style={{ cursor: 'pointer', width: '16px', height: '16px', marginTop: '6px', flexShrink: 0 }}
                    />

                    {/* Index */}
                    <div className="danhmuc-item-number">{rowNum}</div>

                    {/* Type badge */}
                    <div className="danhmuc-chibo-type-badge">
                      {(cb.ten || '').startsWith('Đảng bộ') ? (
                        <span className="danhmuc-type-tag danhmuc-type-dangbo">Đảng bộ</span>
                      ) : (
                        <span className="danhmuc-type-tag danhmuc-type-chibo">Chi bộ</span>
                      )}
                    </div>

                    {/* Info */}
                    <div className="chibo-info">
                      <div className="danhmuc-item-name" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span>{cb.ten}</span>
                        {(cb.applicantCount || 0) > 0 && (
                          <button
                            type="button"
                            className="status-badge status-dang_xu_ly"
                            style={{ fontSize: '11px', padding: '2px 8px', cursor: onOpenChiBoApplicants ? 'pointer' : 'default', border: 'none' }}
                            onClick={() => onOpenChiBoApplicants?.(cb.ten)}
                            title="Nhấn để mở Danh sách Quần chúng của Chi bộ này"
                          >
                            👥 {cb.applicantCount} quần chúng ↗
                          </button>
                        )}
                      </div>
                      <div className="chibo-meta">
                        {cb.biThu && (
                          <span className="chibo-meta-chip">👤 Bí thư: <strong>{cb.biThu}</strong></span>
                        )}
                        {cb.chanhVanPhong && (
                          <span className="chibo-meta-chip">💼 CVP: <strong>{cb.chanhVanPhong}</strong></span>
                        )}
                        {cb.soDienThoai && (
                          <span className="chibo-meta-chip">📞 <a href={`tel:${cb.soDienThoai}`}>{cb.soDienThoai}</a></span>
                        )}
                        {cb.email && (
                          <span className="chibo-meta-chip">📧 <a href={`mailto:${cb.email}`}>{cb.email}</a></span>
                        )}
                        {cb.zaloChatId && (
                          <span className="chibo-meta-chip">💬 Zalo ID: <strong>{cb.zaloChatId}</strong></span>
                        )}
                        {!cb.biThu && !cb.chanhVanPhong && !cb.soDienThoai && !cb.email && !cb.zaloChatId && (
                          <span className="chibo-meta-empty">Chưa có thông tin liên hệ</span>
                        )}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="danhmuc-item-actions">
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={async () => {
                          if (!cb.id) {
                            onAlert({ type: 'error', message: 'Đơn vị chưa có mã định danh. Vui lòng tải lại trang.' });
                            return;
                          }
                          try {
                            const origin = typeof window !== 'undefined' ? window.location.origin : '';
                            const url = `${origin}/dang-ky/${encodeURIComponent(cb.id)}`;
                            const { default: QRCode } = await import('qrcode');
                            const dataUrl = await QRCode.toDataURL(url, { width: 320, margin: 2 });
                            setQrTarget({ id: cb.id, ten: cb.ten, url, dataUrl });
                          } catch (err) {
                            onAlert({ type: 'error', message: `Không tạo được mã QR: ${err.message}` });
                          }
                        }}
                        title="Tạo mã QR & link tự khai cho Quần chúng ưu tú"
                        id={`btn-qr-chibo-${rowNum - 1}`}
                      >
                        📱 QR
                      </button>
                      <button
                        className="btn btn-sm btn-secondary"
                        onClick={() => handleEditChiBo(cb)}
                        title="Sửa thông tin"
                        id={`btn-edit-chibo-${rowNum - 1}`}
                      >
                        ✏️
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        onClick={() => setHistoryTarget({
                          title: `🕒 Lịch sử — ${cb.ten}`,
                          subtitle: 'Lịch sử chỉnh sửa thông tin Chi bộ / Đảng bộ',
                          modules: 'chibo',
                          entityId: cb.id || '',
                        })}
                        title="Xem lịch sử thay đổi đơn vị này"
                      >
                        🕒
                      </button>
                      <button
                        className="btn btn-sm btn-danger"
                        onClick={() => openDeleteChiBoModal([cb.ten])}
                        title="Xóa"
                        id={`btn-delete-chibo-${rowNum - 1}`}
                      >
                        🗑️
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
              <Pagination
                page={safeChiBoPage}
                totalItems={filteredChiBo.length}
                pageSize={chiBoPageSize}
                unitLabel="đơn vị"
                onPage={setChiBoPage}
                onPageSizeChange={(next) => { setChiBoPageSize(next); setChiBoPage(1); }}
              />
            </>
          )}

          {/* Info note */}
          <div className="danhmuc-info-note">
            <span>ℹ️</span>
            <span>
              Khi đổi tên chi bộ/đảng bộ, tất cả hồ sơ liên quan sẽ được <strong>cập nhật tự động</strong>.
            </span>
          </div>
        </div>
      )}

      {/* ====== DELETE CONFIRM MODALS ====== */}

      {/* Delete Step Modal */}
      {deletingStep && (
        <div className="modal-overlay" onClick={() => setDeletingStep(null)}>
          <div className="modal" style={{ maxWidth: '420px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>⚠️ Xác nhận xóa bước</h3>
              <button className="modal-close" onClick={() => setDeletingStep(null)}>✕</button>
            </div>
            <div className="modal-body">
              <p style={{ marginBottom: '0.75rem' }}>Bạn có chắc muốn xóa bước này?</p>
              <div className="danhmuc-delete-preview">
                <span className="danhmuc-delete-number">{deletingStep.soThuTu}</span>
                <span>{deletingStep.tenQuyTrinh}</span>
              </div>
              <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '0.75rem' }}>
                Hành động này không ảnh hưởng đến hồ sơ đang xử lý, chỉ xóa khỏi danh mục mẫu.
              </p>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setDeletingStep(null)}>Hủy</button>
              <button
                className="btn btn-danger"
                onClick={() => handleDeleteStep(deletingStep.soThuTu)}
                id="btn-confirm-delete-step"
              >
                Xóa bước
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Chi Bo Modal (Single & Bulk + Applicant Transfer) */}
      {deleteChiBoTargets.length > 0 && (
        <div className="modal-overlay" onClick={() => !isDeletingChiBo && setDeleteChiBoTargets([])}>
          <div className="modal" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>
                ⚠️ {deleteChiBoTargets.length > 1
                  ? `Xác nhận xóa ${deleteChiBoTargets.length} đơn vị`
                  : 'Xác nhận xóa đơn vị'}
              </h3>
              <button
                className="modal-close"
                disabled={isDeletingChiBo}
                onClick={() => setDeleteChiBoTargets([])}
              >
                ✕
              </button>
            </div>
            <div className="modal-body">
              <p style={{ marginBottom: '0.65rem' }}>
                {deleteChiBoTargets.length > 1
                  ? `Bạn sắp xóa ${deleteChiBoTargets.length} Chi bộ / Đảng bộ dưới đây:`
                  : 'Bạn có chắc muốn xóa đơn vị này?'}
              </p>

              <div
                style={{
                  maxHeight: '165px',
                  overflowY: 'auto',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  fontSize: 'var(--text-xs)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '5px',
                }}
              >
                {deleteTargetObjects.map((cb, i) => (
                  <div key={cb.ten} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <span>
                      {i + 1}. 🏛️ <strong>{cb.ten}</strong>
                    </span>
                    {(cb.applicantCount || 0) > 0 ? (
                      <span className="status-badge status-da_gui" style={{ fontSize: '10px', padding: '1px 6px' }}>
                        {cb.applicantCount} quần chúng
                      </span>
                    ) : (
                      <span style={{ color: 'var(--color-text-muted)' }}>0 quần chúng</span>
                    )}
                  </div>
                ))}
              </div>

              {totalAllAffected > 0 ? (
                <div
                  style={{
                    marginTop: '0.9rem',
                    padding: '0.85rem 0.95rem',
                    borderRadius: '10px',
                    background: 'var(--color-warning-bg)',
                    border: '1px solid rgba(217, 119, 6, 0.35)',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 'var(--text-xs)', color: '#92400e', marginBottom: '0.45rem' }}>
                    🔄 Cần chuyển {totalActiveAffected || totalAllAffected} hồ sơ quần chúng sang Chi bộ tạm trước khi xóa
                  </div>
                  <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)', marginBottom: '0.6rem', lineHeight: 1.45 }}>
                    Đơn vị sắp xóa đang chứa danh sách quần chúng. Vui lòng chọn một Chi bộ hiện có hoặc gõ tên một <strong>Chi bộ tạm</strong> mới để chuyển toàn bộ quần chúng sang trước khi hoàn tất xóa.
                  </p>
                  <div className="form-group" style={{ marginBottom: '0.45rem' }}>
                    <label style={{ fontSize: 'var(--text-xs)', fontWeight: 600 }}>
                      Chọn hoặc nhập tên Chi bộ tạm nhận chuyển giao *
                    </label>
                    <SmartCombobox
                      allowCustom
                      options={remainingChiBoOptions}
                      value={transferChiBoName}
                      onChange={(val) => setTransferChiBoName(val)}
                      placeholder="-- Chọn Chi bộ khác hoặc gõ tên Chi bộ tạm (VD: Chi bộ tạm) --"
                    />
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-xs btn-secondary"
                      onClick={() => setTransferChiBoName('Chi bộ tạm')}
                      disabled={deleteTargetsSet.has('Chi bộ tạm')}
                    >
                      ➕ Chọn nhanh: Chi bộ tạm
                    </button>
                    {transferChiBoName.trim() && deleteTargetsSet.has(transferChiBoName.trim()) && (
                      <span style={{ fontSize: '11px', color: 'var(--color-danger)', fontWeight: 600 }}>
                        ❌ Không được chọn Chi bộ đang nằm trong danh sách xóa!
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="alert alert-info" style={{ marginTop: '0.75rem', fontSize: 'var(--text-xs)' }}>
                  ℹ️ Các đơn vị này hiện không có hồ sơ quần chúng nào, có thể xóa an toàn ngay lập tức.
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={isDeletingChiBo}
                onClick={() => setDeleteChiBoTargets([])}
              >
                Hủy
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleConfirmDeleteChiBo}
                disabled={
                  isDeletingChiBo ||
                  (totalAllAffected > 0 &&
                    (!transferChiBoName.trim() || deleteTargetsSet.has(transferChiBoName.trim())))
                }
                id="btn-confirm-delete-chibo"
              >
                {isDeletingChiBo
                  ? '⏳ Đang xử lý...'
                  : totalAllAffected > 0
                  ? `🔄 Chuyển ${totalActiveAffected || totalAllAffected} HS & Xóa ${deleteChiBoTargets.length} đơn vị`
                  : `🗑️ Xóa ${deleteChiBoTargets.length} đơn vị`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====== EDIT CHI BO MODAL ====== */}
      {editingChiBo && (
        <div className="modal-overlay">
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>✏️ Chỉnh sửa đơn vị</h3>
              <button className="modal-close" onClick={() => setEditingChiBo(null)}>✕</button>
            </div>
            <form onSubmit={handleSaveChiBo}>
              <div className="modal-body">
                <div className="chibo-form-grid">
                  <div className="form-group chibo-form-full">
                    <label>Tên Chi bộ / Đảng bộ *</label>
                    <input
                      type="text" className="form-input" required
                      value={editChiBo.ten}
                      onChange={(e) => setEditChiBo({ ...editChiBo, ten: e.target.value })}
                      autoFocus
                    />
                  </div>
                  <div className="form-group">
                    <label>Bí thư</label>
                    <input
                      type="text" className="form-input"
                      placeholder="Nguyễn Văn A"
                      value={editChiBo.biThu}
                      onChange={(e) => setEditChiBo({ ...editChiBo, biThu: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Chánh Văn phòng</label>
                    <input
                      type="text" className="form-input"
                      placeholder="Trần Thị B"
                      value={editChiBo.chanhVanPhong}
                      onChange={(e) => setEditChiBo({ ...editChiBo, chanhVanPhong: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Số điện thoại</label>
                    <input
                      type="tel" className="form-input"
                      placeholder="0901234567"
                      value={editChiBo.soDienThoai}
                      onChange={(e) => setEditChiBo({ ...editChiBo, soDienThoai: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Email liên hệ</label>
                    <input
                      type="email" className="form-input"
                      placeholder="chibo@example.com"
                      value={editChiBo.email}
                      onChange={(e) => setEditChiBo({ ...editChiBo, email: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Zalo Bot Chat ID (nhận tin riêng Chi bộ)</label>
                    <input
                      type="text" className="form-input"
                      placeholder="Dán Chat ID sau khi nhắn /id cho Bot"
                      value={editChiBo.zaloChatId}
                      onChange={(e) => setEditChiBo({ ...editChiBo, zaloChatId: e.target.value })}
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setEditingChiBo(null)}>Hủy</button>
                <button type="submit" className="btn btn-primary">💾 Lưu thay đổi</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====== QR CODE PUBLIC REGISTRATION MODAL ====== */}
      {qrTarget && (
        <div className="modal-overlay" onClick={() => setQrTarget(null)}>
          <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>📱 Mã QR Tự khai Quần chúng</h3>
              <button type="button" className="modal-close" onClick={() => setQrTarget(null)}>✕</button>
            </div>
            <div className="modal-body" style={{ textAlign: 'center' }}>
              <div style={{ fontWeight: 600, marginBottom: '10px', fontSize: 'var(--text-sm)' }}>
                {qrTarget.ten}
              </div>
              <div
                style={{
                  display: 'inline-block',
                  background: '#fff',
                  padding: '12px',
                  borderRadius: '12px',
                  border: '1px solid var(--color-border)',
                  marginBottom: '12px',
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrTarget.dataUrl} alt={`QR tự khai ${qrTarget.ten}`} style={{ width: '220px', height: '220px', display: 'block' }} />
              </div>
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginBottom: '10px' }}>
                Quét mã hoặc mở liên kết bên dưới để Quần chúng ưu tú tự điền hồ sơ (sẽ vào danh sách Chờ duyệt của Chi bộ).
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  type="text"
                  className="form-input"
                  readOnly
                  value={qrTarget.url}
                  onClick={(e) => e.target.select()}
                  style={{ fontSize: 'var(--text-xs)' }}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={() => {
                    navigator.clipboard?.writeText(qrTarget.url);
                    onAlert({ type: 'success', message: 'Đã sao chép đường dẫn tự khai!' });
                  }}
                >
                  📋 Chép
                </button>
              </div>
            </div>
            <div className="modal-footer">
              <a
                href={qrTarget.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary"
              >
                🔗 Mở form
              </a>
              <a
                href={qrTarget.dataUrl}
                download={`qr-tu-khai-${qrTarget.id}.png`}
                className="btn btn-primary"
              >
                ⬇️ Tải ảnh QR
              </a>
            </div>
          </div>
        </div>
      )}

      <HistoryModal
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title={historyTarget?.title}
        subtitle={historyTarget?.subtitle}
        modules={historyTarget?.modules || 'chibo,process_template'}
        entityId={historyTarget?.entityId || ''}
        currentUser={currentUser}
        chiBoList={globalChiBoList.length > 0 ? globalChiBoList : chiBoList}
      />
    </div>
  );
}
