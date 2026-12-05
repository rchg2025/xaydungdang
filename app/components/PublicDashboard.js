'use client';

import { useState, useMemo } from 'react';
import SmartCombobox from './SmartCombobox';
import DashboardVisuals from './DashboardVisuals';
import { ChartBarIcon, FilterIcon, RefreshIcon, SearchIcon } from './Icons';
import {
  DEFAULT_SMART_FILTERS,
  STATUS_FILTER_OPTIONS,
  countActiveSmartFilters,
} from '../lib/applicantFilters';

export default function PublicDashboard({
  stats,
  filters,
  onFiltersChange,
  chiBoList = [],
  loading = false,
  error = '',
  onRetry,
  onQuickSearchChiBo,
}) {
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  const activeFilterCount = countActiveSmartFilters(filters);

  const uniqueChiBoNames = useMemo(() => {
    const set = new Set();
    (chiBoList || []).forEach((cb) => cb?.ten && set.add(cb.ten));
    (stats?.chiBoStats || []).forEach((cb) => cb?.ten && set.add(cb.ten));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [chiBoList, stats]);

  const stepOptions = useMemo(() => {
    const list = stats?.templates?.length ? stats.templates : stats?.stepStats || [];
    return list.map((t) => ({
      value: String(t.soThuTu),
      label: `Bước ${t.soThuTu}: ${t.tenQuyTrinh}`,
    }));
  }, [stats]);

  if (!stats) {
    return (
      <section className="public-dashboard-section">
        <div className="public-dashboard-skeleton">
          {error ? (
            <>
              <div style={{ color: 'var(--color-danger)', fontWeight: 600, marginBottom: '0.5rem' }}>
                ⚠️ Không thể tải dữ liệu thống kê: {error}
              </div>
              {onRetry && (
                <button type="button" className="btn btn-sm btn-secondary" onClick={onRetry}>
                  🔄 Thử lại
                </button>
              )}
            </>
          ) : (
            'Đang tải dữ liệu thống kê tổng quan...'
          )}
        </div>
      </section>
    );
  }

  const updateField = (key, value) => {
    onFiltersChange({ ...filters, [key]: value });
  };

  const toggleSingleStatus = (val) => {
    const cur = filters.statuses || [];
    const next = cur.includes(val) ? cur.filter((s) => s !== val) : [...cur, val];
    updateField('statuses', next);
  };

  const resetAllFilters = () => {
    onFiltersChange({ ...DEFAULT_SMART_FILTERS });
  };

  const totalAll = stats.totalAll ?? stats.tongSo;

  return (
    <section className="public-dashboard-section" aria-label="Dashboard thống kê tổng quan">
      {/* Header & Smart Filter Toolbar */}
      <div className="dashboard-panel">
        <div className="dashboard-panel-header">
          <div>
            <h2 className="dashboard-panel-title">
              <ChartBarIcon size={18} />
              <span>Tổng quan tiến độ hồ sơ kết nạp Đảng</span>
            </h2>
            <p className="dashboard-panel-subtitle">
              Hiển thị <strong>{stats.tongSo}</strong> / {totalAll} hồ sơ · Tiến độ trung bình: <strong>{stats.avgProgress || 0}%</strong>
              {loading && <span className="dashboard-loading-pill">Đang cập nhật...</span>}
            </p>
          </div>

          <div className="dashboard-panel-actions">
            {filters.chiBo && onQuickSearchChiBo && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => onQuickSearchChiBo(filters.chiBo)}
              >
                <SearchIcon size={14} />
                <span>Tra cứu hồ sơ đơn vị này</span>
              </button>
            )}
            <button
              type="button"
              className={`btn btn-sm btn-secondary ${showAdvancedFilters ? 'active' : ''}`}
              onClick={() => setShowAdvancedFilters((v) => !v)}
            >
              <FilterIcon size={13} />
              <span>Bộ lọc nâng cao</span>
              {activeFilterCount > 0 && <span className="filter-badge">{activeFilterCount}</span>}
            </button>
            {activeFilterCount > 0 && (
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={resetAllFilters}
              >
                ✕ Xóa bộ lọc
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="alert alert-error" style={{ marginBottom: '0.875rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
            <span>Không thể cập nhật dữ liệu theo bộ lọc: {error}</span>
            {onRetry && (
              <button type="button" className="btn btn-sm btn-secondary" onClick={onRetry}>
                <RefreshIcon size={13} />
                <span>Thử lại</span>
              </button>
            )}
          </div>
        )}

        {/* Always-visible primary smart filters */}
        <div className="dashboard-smart-controls">
          <div className="dashboard-smart-field">
            <label className="filter-bar-label">Chi bộ / Đảng bộ</label>
            <SmartCombobox
              compact
              allowCustom
              options={uniqueChiBoNames}
              value={filters.chiBo}
              onChange={(val) => updateField('chiBo', val)}
              placeholder="Tất cả chi bộ (gõ có/không dấu)..."
            />
          </div>

          <div className="dashboard-smart-field">
            <label className="filter-bar-label">Bước quy trình hiện tại</label>
            <SmartCombobox
              compact
              allowCustom={false}
              emptyOptionLabel="Tất cả bước"
              options={stepOptions}
              value={filters.step}
              onChange={(val) => updateField('step', val)}
              placeholder="Tất cả bước"
            />
          </div>

          <div className="dashboard-smart-field dashboard-smart-chips-wrap">
            <label className="filter-bar-label">Trạng thái xử lý</label>
            <div className="filter-status-chips">
              {STATUS_FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`filter-chip ${(filters.statuses || []).includes(opt.value) ? 'selected' : ''}`}
                  onClick={() => toggleSingleStatus(opt.value)}
                >
                  <span className="status-dot" style={{ background: opt.dotColor }} />
                  <span>{opt.label}</span>
                  {(filters.statuses || []).includes(opt.value) && <span className="chip-check">✓</span>}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Collapsible advanced smart filters */}
        {showAdvancedFilters && (
          <div className="dashboard-advanced-filters">
            <div className="smart-filter-grid">
              <div className="filter-bar-section">
                <label className="filter-bar-label">Lớp nhận thức về Đảng</label>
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
                <label className="filter-bar-label">Thời hạn chứng nhận (5 năm)</label>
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

              <div className="filter-bar-section">
                <label className="filter-bar-label">Tạo hồ sơ từ ngày</label>
                <input
                  type="date"
                  className="form-input filter-date-input"
                  value={filters.dateFrom}
                  onChange={(e) => updateField('dateFrom', e.target.value)}
                />
              </div>

              <div className="filter-bar-section">
                <label className="filter-bar-label">Đến ngày</label>
                <input
                  type="date"
                  className="form-input filter-date-input"
                  value={filters.dateTo}
                  onChange={(e) => updateField('dateTo', e.target.value)}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Shared KPI Cards & Charts */}
      <DashboardVisuals
        stats={stats}
        filters={filters}
        onFiltersChange={onFiltersChange}
      />
    </section>
  );
}
