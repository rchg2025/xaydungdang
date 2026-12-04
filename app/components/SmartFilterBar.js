'use client';

import { useState, useMemo, useId } from 'react';
import {
  DEFAULT_SMART_FILTERS,
  STATUS_FILTER_OPTIONS,
  countActiveSmartFilters,
} from '../lib/applicantFilters';

export default function SmartFilterBar({
  filters,
  onChange,
  totalCount,
  filteredCount,
  chiBoList = [],
  applicants = [],
  hideChiBoFilter = false,
  searchPlaceholder = 'Tìm theo họ tên, CCCD, chi bộ, SĐT, email...',
  rightActions = null,
}) {
  const [expanded, setExpanded] = useState(false);
  const datalistId = useId();
  const activeCount = countActiveSmartFilters(filters);

  // Extract unique process steps from applicants
  const stepOptions = useMemo(() => {
    const map = new Map();
    (applicants || []).forEach((a) => {
      (a.quyTrinh || []).forEach((s) => {
        if (!map.has(s.soThuTu)) {
          map.set(s.soThuTu, s.tenQuyTrinh);
        }
      });
    });
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [applicants]);

  const uniqueChiBoNames = useMemo(() => {
    const names = new Set();
    (chiBoList || []).forEach((cb) => cb?.ten && names.add(cb.ten));
    (applicants || []).forEach((a) => a?.chiBoDangBo && names.add(a.chiBoDangBo));
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [chiBoList, applicants]);

  const updateField = (key, value) => {
    onChange({ ...filters, [key]: value });
  };

  const toggleStatus = (val) => {
    const current = filters.statuses || [];
    const next = current.includes(val) ? current.filter((s) => s !== val) : [...current, val];
    updateField('statuses', next);
  };

  const clearAll = () => {
    onChange({ ...DEFAULT_SMART_FILTERS });
  };

  return (
    <>
      <div className="toolbar">
        <div className="toolbar-search">
          <span className="toolbar-search-icon">🔍</span>
          <input
            type="text"
            placeholder={searchPlaceholder}
            value={filters.searchTerm}
            onChange={(e) => updateField('searchTerm', e.target.value)}
          />
          {filters.searchTerm && (
            <button
              type="button"
              className="smart-search-clear"
              onClick={() => updateField('searchTerm', '')}
              title="Xóa từ khóa"
            >
              ✕
            </button>
          )}
        </div>
        <div className="toolbar-actions">
          <button
            type="button"
            className={`btn btn-secondary ${expanded ? 'active' : ''} ${activeCount > 0 ? 'filter-active' : ''}`}
            onClick={() => setExpanded((v) => !v)}
          >
            🔎 Bộ lọc thông minh {activeCount > 0 && <span className="filter-badge">{activeCount}</span>}
          </button>
          {rightActions}
        </div>
      </div>

      {expanded && (
        <div className="filter-bar">
          <div className="filter-bar-section">
            <div className="filter-bar-label">🟢 Trạng thái tiến độ</div>
            <div className="filter-status-chips">
              {STATUS_FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`filter-chip ${(filters.statuses || []).includes(opt.value) ? 'selected' : ''}`}
                  onClick={() => toggleStatus(opt.value)}
                >
                  {opt.label}
                  {(filters.statuses || []).includes(opt.value) && <span className="chip-check">✓</span>}
                </button>
              ))}
            </div>
          </div>

          <div className="smart-filter-grid">
            {!hideChiBoFilter && (
              <div className="filter-bar-section">
                <label className="filter-bar-label">🏛️ Chi bộ / Đảng bộ</label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input
                    list={datalistId}
                    className="form-input smart-filter-control"
                    placeholder="Tất cả đơn vị (nhập để tìm)..."
                    value={filters.chiBo}
                    onChange={(e) => updateField('chiBo', e.target.value)}
                  />
                  {filters.chiBo && (
                    <button
                      type="button"
                      className="smart-input-clear"
                      onClick={() => updateField('chiBo', '')}
                      title="Xóa lọc đơn vị"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <datalist id={datalistId}>
                  {uniqueChiBoNames.map((ten) => (
                    <option key={ten} value={ten} />
                  ))}
                </datalist>
              </div>
            )}

            <div className="filter-bar-section">
              <label className="filter-bar-label">📌 Bước quy trình</label>
              <select
                className="form-input smart-filter-control"
                value={filters.step}
                onChange={(e) => updateField('step', e.target.value)}
              >
                <option value="">Tất cả bước</option>
                {stepOptions.map(([num, name]) => (
                  <option key={num} value={String(num)}>
                    Bước {num}: {name}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-bar-section">
              <label className="filter-bar-label">🎓 Lớp nhận thức Đảng</label>
              <select
                className="form-input smart-filter-control"
                value={filters.hocNhanThuc}
                onChange={(e) => updateField('hocNhanThuc', e.target.value)}
              >
                <option value="">Tất cả</option>
                <option value="da_hoc">Đã học / Có thời gian</option>
                <option value="chua_hoc">Chưa học / Trống</option>
              </select>
            </div>

            <div className="filter-bar-section">
              <label className="filter-bar-label">✍️ Viết lý lịch</label>
              <select
                className="form-input smart-filter-control"
                value={filters.vietLyLich}
                onChange={(e) => updateField('vietLyLich', e.target.value)}
              >
                <option value="">Tất cả</option>
                <option value="da_viet">Đã viết</option>
                <option value="chua_viet">Chưa viết / Trống</option>
              </select>
            </div>

            <div className="filter-bar-section">
              <label className="filter-bar-label">🔍 Thẩm tra, xác minh</label>
              <select
                className="form-input smart-filter-control"
                value={filters.thamTra}
                onChange={(e) => updateField('thamTra', e.target.value)}
              >
                <option value="">Tất cả</option>
                <option value="dang_xac_minh">Đang xác minh</option>
                <option value="dang_tham_tra">Đang thẩm tra</option>
                <option value="da_tham_tra">Đã thẩm tra</option>
                <option value="chua_co">Chưa thực hiện / Trống</option>
              </select>
            </div>
          </div>

          <div className="filter-bar-section">
            <div className="filter-bar-label">📅 Thời gian tạo hồ sơ</div>
            <div className="filter-date-range">
              <div className="filter-date-field">
                <span className="filter-date-label">Từ ngày</span>
                <input
                  type="date"
                  className="form-input filter-date-input"
                  value={filters.dateFrom}
                  onChange={(e) => updateField('dateFrom', e.target.value)}
                />
              </div>
              <span className="filter-date-sep">→</span>
              <div className="filter-date-field">
                <span className="filter-date-label">Đến ngày</span>
                <input
                  type="date"
                  className="form-input filter-date-input"
                  value={filters.dateTo}
                  onChange={(e) => updateField('dateTo', e.target.value)}
                />
              </div>
            </div>
          </div>

          {(activeCount > 0 || filters.searchTerm) && (
            <div className="filter-bar-actions">
              <span className="filter-result-count">
                → Kết quả: <strong>{filteredCount}</strong> / {totalCount} hồ sơ
              </span>
              <button type="button" className="btn btn-sm btn-secondary" onClick={clearAll}>
                ✕ Xóa tất cả bộ lọc
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
