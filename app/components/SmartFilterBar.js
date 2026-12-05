'use client';

import { useState, useMemo } from 'react';
import {
  DEFAULT_SMART_FILTERS,
  STATUS_FILTER_OPTIONS,
  countActiveSmartFilters,
} from '../lib/applicantFilters';
import SmartCombobox from './SmartCombobox';
import { FilterIcon, SearchIcon } from './Icons';

export default function SmartFilterBar({
  filters,
  onChange,
  totalCount,
  filteredCount,
  chiBoList = [],
  applicants = [],
  processTemplates = [],
  hideChiBoFilter = false,
  defaultExpanded = false,
  showCompletedDateFilter = false,
  searchPlaceholder = 'Tìm theo họ tên, CCCD, chi bộ, SĐT, email...',
  rightActions = null,
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const activeCount = countActiveSmartFilters(filters);

  // Extract unique process steps from templates & applicants
  const stepOptions = useMemo(() => {
    const map = new Map();
    (processTemplates || []).forEach((t) => {
      if (t?.soThuTu != null) {
        map.set(t.soThuTu, t.tenQuyTrinh);
      }
    });
    (applicants || []).forEach((a) => {
      (a.quyTrinh || []).forEach((s) => {
        if (!map.has(s.soThuTu)) {
          map.set(s.soThuTu, s.tenQuyTrinh);
        }
      });
    });
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [processTemplates, applicants]);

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
          <span className="toolbar-search-icon"><SearchIcon size={15} /></span>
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
            <FilterIcon size={14} />
            <span>Bộ lọc thông minh</span>
            {activeCount > 0 && <span className="filter-badge">{activeCount}</span>}
          </button>
          {rightActions}
        </div>
      </div>

      {expanded && (
        <div className="filter-bar">
          <div className="filter-bar-section">
            <div className="filter-bar-label">Trạng thái tiến độ</div>
            <div className="filter-status-chips">
              {STATUS_FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`filter-chip ${(filters.statuses || []).includes(opt.value) ? 'selected' : ''}`}
                  onClick={() => toggleStatus(opt.value)}
                >
                  <span className="status-dot" style={{ background: opt.dotColor }} />
                  <span>{opt.label}</span>
                  {(filters.statuses || []).includes(opt.value) && <span className="chip-check">✓</span>}
                </button>
              ))}
            </div>
          </div>

          <div className="smart-filter-grid">
            {!hideChiBoFilter && (
              <div className="filter-bar-section">
                <label className="filter-bar-label">Chi bộ / Đảng bộ</label>
                <SmartCombobox
                  compact
                  allowCustom
                  options={uniqueChiBoNames}
                  value={filters.chiBo}
                  onChange={(val) => updateField('chiBo', val)}
                  placeholder="Tất cả đơn vị (gõ để tìm)..."
                />
              </div>
            )}

            <div className="filter-bar-section">
              <label className="filter-bar-label">Bước quy trình</label>
              <SmartCombobox
                compact
                allowCustom={false}
                emptyOptionLabel="Tất cả bước"
                options={stepOptions.map(([num, name]) => ({
                  value: String(num),
                  label: `Bước ${num}: ${name}`,
                }))}
                value={filters.step}
                onChange={(val) => updateField('step', val)}
                placeholder="Tất cả bước"
              />
            </div>

            <div className="filter-bar-section">
              <label className="filter-bar-label">Lớp nhận thức Đảng</label>
              <SmartCombobox
                compact
                allowCustom={false}
                emptyOptionLabel="Tất cả"
                options={[
                  { value: 'da_hoc', label: 'Đã học / Có thời gian' },
                  { value: 'chua_hoc', label: 'Chưa học / Trống' },
                ]}
                value={filters.hocNhanThuc}
                onChange={(val) => updateField('hocNhanThuc', val)}
                placeholder="Tất cả"
              />
            </div>

            <div className="filter-bar-section">
              <label className="filter-bar-label">Thời hạn nhận thức Đảng</label>
              <SmartCombobox
                compact
                allowCustom={false}
                emptyOptionLabel="Tất cả"
                options={[
                  { value: 'valid', label: 'Còn hạn' },
                  { value: 'expiring_soon', label: 'Sắp hết hạn (≤ 6 tháng)' },
                  { value: 'expired', label: 'Đã hết hạn' },
                  { value: 'none', label: 'Chưa có ngày hết hạn' },
                ]}
                value={filters.hanNhanThuc}
                onChange={(val) => updateField('hanNhanThuc', val)}
                placeholder="Tất cả"
              />
            </div>
          </div>

          <div className={showCompletedDateFilter ? 'smart-filter-grid' : undefined}>
            <div className="filter-bar-section">
              <div className="filter-bar-label">Thời gian tạo hồ sơ</div>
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

            {showCompletedDateFilter && (
              <div className="filter-bar-section">
                <div className="filter-bar-label">Thời gian hoàn thành / Kết nạp (Bước cuối)</div>
                <div className="filter-date-range">
                  <div className="filter-date-field">
                    <span className="filter-date-label">Từ ngày</span>
                    <input
                      type="date"
                      className="form-input filter-date-input"
                      value={filters.completedFrom || ''}
                      onChange={(e) => updateField('completedFrom', e.target.value)}
                    />
                  </div>
                  <span className="filter-date-sep">→</span>
                  <div className="filter-date-field">
                    <span className="filter-date-label">Đến ngày</span>
                    <input
                      type="date"
                      className="form-input filter-date-input"
                      value={filters.completedTo || ''}
                      onChange={(e) => updateField('completedTo', e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}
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
