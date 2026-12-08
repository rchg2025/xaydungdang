'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ROLES,
  fetchAnnualQuotasAPI,
  saveAnnualQuotasAPI,
} from '../lib/apiClient';
import { getVNYear } from '../lib/dateUtils';
import SmartCombobox from './SmartCombobox';
import Pagination, { DEFAULT_PAGE_SIZE } from './Pagination';
import { DownloadIcon, SearchIcon, TargetIcon } from './Icons';

export default function QuotasTab({
  chiBoList = [],
  applicants = [],
  currentUser,
  onAlert,
  onNavigateTab,
  onOpenChiBoApplicants,
}) {
  const isAdmin = currentUser?.role === ROLES.ADMIN;
  const isThanhVien = currentUser?.role === ROLES.THANH_VIEN;

  const [year, setYear] = useState(() => getVNYear());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [quotaData, setQuotaData] = useState({ totalTarget: 0, totalActual: 0, overallPct: 0, rows: [] });
  const [rowsDraft, setRowsDraft] = useState([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // Quick Add / Update Form state
  const [quickUnit, setQuickUnit] = useState('');
  const [quickTarget, setQuickTarget] = useState('1');
  const [quickNote, setQuickNote] = useState('');

  // List filter & pagination state
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'assigned' | 'unassigned' | 'achieved' | 'behind'
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const buildMergedDraft = useCallback(
    (dataRows, units) => {
      const existingMap = new Map((dataRows || []).map((r) => [r.chiBoDangBo, r]));
      const unitNames = new Set([
        ...(isThanhVien ? [] : (units || []).map((c) => c.ten)),
        ...(dataRows || []).map((r) => r.chiBoDangBo),
      ]);
      if (isThanhVien && currentUser?.chiBoDangBo) {
        unitNames.add(currentUser.chiBoDangBo);
      }
      return Array.from(unitNames)
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'vi'))
        .map((ten) => {
          const found = existingMap.get(ten);
          return {
            chiBoDangBo: ten,
            targetCount: Number(found?.targetCount ?? 0),
            actualCount: Number(found?.actualCount ?? 0),
            pipelineCount: Number(found?.pipelineCount ?? 0),
            note: found?.note || '',
          };
        });
    },
    [isThanhVien, currentUser?.chiBoDangBo]
  );

  const loadQuotas = useCallback(
    async (yr) => {
      setLoading(true);
      try {
        const res = await fetchAnnualQuotasAPI(yr);
        const safeRes = res || { year: yr, totalTarget: 0, totalActual: 0, overallPct: 0, rows: [] };
        setQuotaData(safeRes);
        setRowsDraft(buildMergedDraft(safeRes.rows, chiBoList));
        setHasUnsavedChanges(false);
      } catch (err) {
        onAlert?.({ type: 'error', message: err.message || 'Không tải được dữ liệu chỉ tiêu.' });
      } finally {
        setLoading(false);
      }
    },
    [buildMergedDraft, chiBoList, onAlert]
  );

  useEffect(() => {
    loadQuotas(year);
  }, [loadQuotas, year, applicants.length]);

  const handleQuickAssign = async (e) => {
    e.preventDefault();
    if (!isAdmin) return;
    const unit = quickUnit.trim();
    if (!unit) {
      onAlert?.({ type: 'error', message: 'Vui lòng chọn hoặc nhập tên Chi bộ / Đảng bộ.' });
      return;
    }
    const numTarget = Math.max(0, Number.parseInt(String(quickTarget || '0'), 10) || 0);
    const updatedList = [...rowsDraft];
    const idx = updatedList.findIndex((r) => r.chiBoDangBo === unit);
    if (idx >= 0) {
      updatedList[idx] = {
        ...updatedList[idx],
        targetCount: numTarget,
        note: quickNote.trim() || updatedList[idx].note,
      };
    } else {
      updatedList.push({
        chiBoDangBo: unit,
        targetCount: numTarget,
        actualCount: 0,
        pipelineCount: 0,
        note: quickNote.trim(),
      });
      updatedList.sort((a, b) => a.chiBoDangBo.localeCompare(b.chiBoDangBo, 'vi'));
    }

    setSaving(true);
    try {
      await saveAnnualQuotasAPI(year, updatedList);
      onAlert?.({ type: 'success', message: `Đã lưu chỉ tiêu năm ${year} cho "${unit}": ${numTarget} quần chúng.` });
      setQuickUnit('');
      setQuickTarget('1');
      setQuickNote('');
      await loadQuotas(year);
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAll = async () => {
    if (!isAdmin) return;
    setSaving(true);
    try {
      await saveAnnualQuotasAPI(year, rowsDraft);
      onAlert?.({ type: 'success', message: `Đã lưu toàn bộ danh sách chỉ tiêu năm ${year}!` });
      await loadQuotas(year);
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = async () => {
    const XLSX = await import('xlsx');
    const headers = [
      'STT',
      'Chi bộ / Đảng bộ',
      `Chỉ tiêu năm ${year}`,
      'Thực đạt',
      'Đang xử lý',
      'Tỷ lệ đạt (%)',
      'Ghi chú',
    ];
    const exportRows = filteredRows.map((r, idx) => {
      const pct = r.targetCount > 0 ? Math.round((r.actualCount / r.targetCount) * 100) : 0;
      return {
        STT: idx + 1,
        'Chi bộ / Đảng bộ': r.chiBoDangBo,
        [`Chỉ tiêu năm ${year}`]: r.targetCount,
        'Thực đạt': r.actualCount,
        'Đang xử lý': r.pipelineCount,
        'Tỷ lệ đạt (%)': `${pct}%`,
        'Ghi chú': r.note || '',
      };
    });
    const ws = XLSX.utils.json_to_sheet(exportRows, { header: headers });
    ws['!cols'] = [{ wch: 6 }, { wch: 36 }, { wch: 16 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 30 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `ChiTieu_${year}`);
    XLSX.writeFile(wb, `ChiTieuKetNap_${year}.xlsx`);
  };

  const totals = useMemo(() => {
    const totalTarget = rowsDraft.reduce((s, r) => s + (Number(r.targetCount) || 0), 0);
    const totalActual = rowsDraft.reduce((s, r) => s + (Number(r.actualCount) || 0), 0);
    const totalPipeline = rowsDraft.reduce((s, r) => s + (Number(r.pipelineCount) || 0), 0);
    const overallPct = totalTarget > 0 ? Math.round((totalActual / totalTarget) * 100) : 0;
    const assignedUnits = rowsDraft.filter((r) => (Number(r.targetCount) || 0) > 0).length;
    return { totalTarget, totalActual, totalPipeline, overallPct, assignedUnits };
  }, [rowsDraft]);

  const filteredRows = useMemo(() => {
    const kw = searchTerm.trim().toLowerCase();
    return rowsDraft.filter((r) => {
      if (kw && !r.chiBoDangBo.toLowerCase().includes(kw) && !(r.note || '').toLowerCase().includes(kw)) {
        return false;
      }
      if (statusFilter === 'assigned') return r.targetCount > 0;
      if (statusFilter === 'unassigned') return r.targetCount === 0;
      if (statusFilter === 'achieved') return r.targetCount > 0 && r.actualCount >= r.targetCount;
      if (statusFilter === 'behind') return r.targetCount > 0 && r.actualCount < r.targetCount;
      return true;
    });
  }, [rowsDraft, searchTerm, statusFilter]);

  const effectiveSize = pageSize >= filteredRows.length ? Math.max(1, filteredRows.length) : pageSize;
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / effectiveSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = filteredRows.slice((safePage - 1) * effectiveSize, safePage * effectiveSize);

  const unitComboOptions = useMemo(() => {
    const set = new Set([
      ...(chiBoList || []).map((c) => c.ten),
      ...rowsDraft.map((r) => r.chiBoDangBo),
    ]);
    return Array.from(set)
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, 'vi'))
      .map((ten) => ({ value: ten, label: ten }));
  }, [chiBoList, rowsDraft]);

  return (
    <div className="danhmuc-panel">
      {/* Header + Cross Links */}
      <div className="danhmuc-panel-header">
        <div>
          <h2 className="danhmuc-panel-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <TargetIcon size={18} />
            <span>Chỉ tiêu Kết nạp Đảng năm {year}</span>
          </h2>
          <p className="danhmuc-panel-desc" style={{ margin: '4px 0 0' }}>
            Giao chỉ tiêu kết nạp theo năm cho từng Chi bộ / Đảng bộ và theo dõi tiến độ thực đạt so với kế hoạch.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <label style={{ fontSize: 'var(--text-xs)', fontWeight: 600, margin: 0 }}>Năm:</label>
            <input
              type="number"
              min="2020"
              max="2100"
              className="form-input"
              style={{ width: '88px', padding: '5px 8px', fontSize: 'var(--text-xs)' }}
              value={year}
              onChange={(e) => { setYear(Number(e.target.value) || getVNYear()); setPage(1); }}
            />
          </div>
          {onNavigateTab && (
            <>
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => onNavigateTab('report')}>
                📑 Báo cáo
              </button>
              {!isThanhVien && (
                <button type="button" className="btn btn-sm btn-secondary" onClick={() => onNavigateTab('batch-review')}>
                  🏛️ Phiên họp Xét duyệt
                </button>
              )}
            </>
          )}
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={handleExportExcel}
            disabled={filteredRows.length === 0}
          >
            <DownloadIcon size={14} />
            <span>Xuất Excel ({filteredRows.length})</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="report-summary-strip" style={{ marginBottom: '1rem' }}>
        <div className="report-summary-pill">
          <span>Tổng chỉ tiêu năm {year}</span>
          <strong>{totals.totalTarget} ({totals.assignedUnits}/{rowsDraft.length} đơn vị)</strong>
        </div>
        <div className="report-summary-pill">
          <span>Thực đạt kết nạp</span>
          <strong style={{ color: 'var(--color-success, #10b981)' }}>{totals.totalActual}</strong>
        </div>
        <div className="report-summary-pill">
          <span>Đang tạo nguồn / xử lý</span>
          <strong>{totals.totalPipeline}</strong>
        </div>
        <div className="report-summary-pill">
          <span>Tỷ lệ hoàn thành chung</span>
          <strong style={{ color: 'var(--color-primary)' }}>{totals.overallPct}%</strong>
        </div>
      </div>

      {/* Quick Form for Assigning / Updating Quota for a Chi bộ */}
      {isAdmin && (
        <form
          onSubmit={handleQuickAssign}
          className="danhmuc-add-card"
          style={{ marginBottom: '1rem' }}
        >
          <div className="danhmuc-add-card-title">
            ➕ Giao / Cập nhật nhanh Chỉ tiêu cho Chi bộ (Năm {year})
          </div>
          <div className="chibo-form-grid">
            <div className="form-group">
              <label>Chi bộ / Đảng bộ *</label>
              <SmartCombobox
                compact
                allowCustom
                options={unitComboOptions}
                value={quickUnit}
                onChange={(val) => {
                  const unitName = val || '';
                  setQuickUnit(unitName);
                  const match = rowsDraft.find((r) => r.chiBoDangBo === unitName);
                  if (match) {
                    setQuickTarget(String(match.targetCount || 0));
                    setQuickNote(match.note || '');
                  }
                }}
                placeholder="Chọn hoặc gõ tên Chi bộ..."
              />
            </div>
            <div className="form-group">
              <label>Chỉ tiêu kết nạp năm {year} *</label>
              <input
                type="number"
                min="0"
                max="500"
                className="form-input"
                value={quickTarget}
                onChange={(e) => setQuickTarget(e.target.value)}
                placeholder="Số lượng..."
                required
              />
            </div>
            <div className="form-group chibo-form-full">
              <label>Ghi chú / Căn cứ giao chỉ tiêu</label>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="form-input"
                  style={{ flex: '1 1 240px' }}
                  value={quickNote}
                  onChange={(e) => setQuickNote(e.target.value)}
                  placeholder="VD: Theo Nghị quyết Đảng ủy đầu năm..."
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={saving || !quickUnit.trim()}>
                  {saving ? '⏳ Đang lưu...' : '💾 Lưu chỉ tiêu đơn vị'}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* Search + Quick Filter Toolbar + Bulk Save */}
      <div className="toolbar" style={{ marginBottom: '0.85rem', flexWrap: 'wrap', gap: '8px' }}>
        <div className="toolbar-search">
          <span className="toolbar-search-icon"><SearchIcon size={15} /></span>
          <input
            type="text"
            placeholder="Tìm theo tên Chi bộ / ghi chú..."
            value={searchTerm}
            onChange={(e) => { setSearchTerm(e.target.value); setPage(1); }}
          />
          {searchTerm && (
            <button type="button" className="smart-search-clear" onClick={() => { setSearchTerm(''); setPage(1); }}>
              ✕
            </button>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
          {[
            { value: 'all', label: `Tất cả (${rowsDraft.length})` },
            { value: 'assigned', label: 'Đã giao (>0)' },
            { value: 'unassigned', label: 'Chưa giao (=0)' },
            { value: 'achieved', label: 'Đạt / Vượt' },
            { value: 'behind', label: 'Chưa đạt' },
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`btn btn-xs ${statusFilter === opt.value ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => { setStatusFilter(opt.value); setPage(1); }}
            >
              {opt.label}
            </button>
          ))}

          {isAdmin && hasUnsavedChanges && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={handleSaveAll}
              disabled={saving}
            >
              {saving ? '⏳ Đang lưu...' : '💾 Lưu thay đổi trên bảng'}
            </button>
          )}
        </div>
      </div>

      {/* Quota List Table */}
      {loading ? (
        <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
          ⏳ Đang tải danh sách chỉ tiêu năm {year}...
        </div>
      ) : (
        <>
        <div className="data-table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: '48px' }}>#</th>
                <th>Chi bộ / Đảng bộ</th>
                <th style={{ width: '105px', textAlign: 'right' }}>Đang xử lý</th>
                <th style={{ width: '105px', textAlign: 'right' }}>Thực đạt</th>
                <th style={{ width: '130px' }}>Chỉ tiêu {year}</th>
                <th style={{ width: '150px' }}>Tỷ lệ hoàn thành</th>
                <th>Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              {pagedRows.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '24px', color: 'var(--color-text-muted)' }}>
                    Không có đơn vị nào phù hợp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                pagedRows.map((row, idx) => {
                  const pct = row.targetCount > 0 ? Math.round((row.actualCount / row.targetCount) * 100) : 0;
                  const barColor =
                    row.targetCount <= 0
                      ? 'var(--color-text-muted)'
                      : pct >= 100
                      ? '#10b981'
                      : pct >= 50
                      ? '#f59e0b'
                      : '#ef4444';

                  return (
                    <tr key={row.chiBoDangBo}>
                      <td>{(safePage - 1) * effectiveSize + idx + 1}</td>
                      <td>
                        {onOpenChiBoApplicants ? (
                          <button
                            type="button"
                            className="dashboard-name-btn"
                            onClick={() => onOpenChiBoApplicants(row.chiBoDangBo)}
                            title="Mở Danh sách Quần chúng của Chi bộ này"
                          >
                            <strong>{row.chiBoDangBo}</strong> ↗
                          </button>
                        ) : (
                          <strong>{row.chiBoDangBo}</strong>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', fontSize: 'var(--text-xs)' }}>{row.pipelineCount}</td>
                      <td style={{ textAlign: 'right', fontSize: 'var(--text-xs)', fontWeight: 700 }}>{row.actualCount}</td>
                      <td>
                        {isAdmin ? (
                          <input
                            type="number"
                            min="0"
                            max="500"
                            className="form-input"
                            style={{ padding: '4px 8px', fontSize: 'var(--text-xs)', width: '100px' }}
                            value={row.targetCount}
                            onChange={(e) => {
                              const nextVal = Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0);
                              setRowsDraft((prev) =>
                                prev.map((it) =>
                                  it.chiBoDangBo === row.chiBoDangBo ? { ...it, targetCount: nextVal } : it
                                )
                              );
                              setHasUnsavedChanges(true);
                            }}
                          />
                        ) : (
                          <strong>{row.targetCount}</strong>
                        )}
                      </td>
                      <td>
                        {row.targetCount > 0 ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <div
                              style={{
                                flex: 1,
                                height: '8px',
                                borderRadius: '999px',
                                background: 'var(--color-bg-secondary)',
                                overflow: 'hidden',
                              }}
                            >
                              <div
                                style={{
                                  width: `${Math.min(100, pct)}%`,
                                  height: '100%',
                                  background: barColor,
                                }}
                              />
                            </div>
                            <span style={{ fontSize: '11px', fontWeight: 700, minWidth: '38px', textAlign: 'right' }}>
                              {pct}%
                            </span>
                          </div>
                        ) : (
                          <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>Chưa giao</span>
                        )}
                      </td>
                      <td>
                        {isAdmin ? (
                          <input
                            type="text"
                            className="form-input"
                            style={{ padding: '4px 8px', fontSize: 'var(--text-xs)' }}
                            placeholder="Ghi chú..."
                            value={row.note || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setRowsDraft((prev) =>
                                prev.map((it) =>
                                  it.chiBoDangBo === row.chiBoDangBo ? { ...it, note: val } : it
                                )
                              );
                              setHasUnsavedChanges(true);
                            }}
                          />
                        ) : (
                          <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                            {row.note || '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={safePage}
          totalItems={filteredRows.length}
          pageSize={pageSize}
          unitLabel="đơn vị"
          onPage={setPage}
          onPageSizeChange={(next) => { setPageSize(next); setPage(1); }}
        />
        </>
      )}

      {isAdmin && hasUnsavedChanges && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.85rem' }}>
          <button type="button" className="btn btn-primary" onClick={handleSaveAll} disabled={saving}>
            {saving ? '⏳ Đang lưu...' : `💾 Lưu toàn bộ bảng chỉ tiêu năm ${year}`}
          </button>
        </div>
      )}
    </div>
  );
}
