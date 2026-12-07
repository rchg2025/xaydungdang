'use client';

import { useState, useMemo, useEffect, useSyncExternalStore } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  LabelList,
  Cell,
  PieChart,
  Pie,
} from 'recharts';
import {
  CheckCircleIcon,
  ClockIcon,
  ExpandIcon,
  FolderIcon,
  RefreshIcon,
  XCircleIcon,
} from './Icons';

const emptySubscribe = () => () => {};
function useIsClient() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

function subscribeCompactViewport(callback) {
  if (typeof window === 'undefined') return () => {};
  const mq = window.matchMedia('(max-width: 540px)');
  mq.addEventListener('change', callback);
  return () => mq.removeEventListener('change', callback);
}

function useIsCompactViewport() {
  return useSyncExternalStore(
    subscribeCompactViewport,
    () => (typeof window !== 'undefined' ? window.matchMedia('(max-width: 540px)').matches : false),
    () => false
  );
}

// Khối Đảng Red & Gold harmonized step progression on clean white canvas
const STEP_COLORS = [
  '#c41e2a',
  '#b5212c',
  '#d4382c',
  '#c95c14',
  '#c98f00',
  '#d9a100',
  '#b87a00',
  '#15803d',
  '#9c1420',
];

const STATUS_DONUT_CONFIG = [
  { key: 'dangXuLy', filterValues: ['dang_xu_ly', 'da_gui'], label: 'Đang xử lý', color: '#d49b00' },
  { key: 'choXuLy', filterValues: ['cho_xu_ly'], label: 'Chờ xử lý', color: '#c41e2a' },
  { key: 'daHoanThanh', filterValues: ['hoan_thanh'], label: 'Hoàn thành', color: '#15803d' },
  { key: 'daHuy', filterValues: ['huy_ho_so'], label: 'Hồ sơ bị từ chối', color: '#7f1d1d' },
];

function StepTooltip({ active, payload, mode }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="dashboard-tooltip">
      <div className="dashboard-tooltip-title">
        Bước {row.soThuTu}: {row.tenQuyTrinh}
      </div>
      {mode === 'current' ? (
        <div className="dashboard-tooltip-rows">
          <div className="dashboard-tooltip-row">
            <span>Đang thực hiện / chờ tại bước này</span>
            <strong>{row.currentCount} hồ sơ ({row.currentPct}%)</strong>
          </div>
          <div className="dashboard-tooltip-row">
            <span>Đã hoàn thành bước này</span>
            <strong style={{ color: '#10b981' }}>{row.daXong} hồ sơ ({row.donePct}%)</strong>
          </div>
        </div>
      ) : (
        <div className="dashboard-tooltip-rows">
          <div className="dashboard-tooltip-row">
            <span style={{ color: '#10b981' }}>● Đã xong</span>
            <strong>{row.daXong}</strong>
          </div>
          <div className="dashboard-tooltip-row">
            <span style={{ color: '#c41e2a' }}>● Đang xử lý</span>
            <strong>{row.dangXuLy}</strong>
          </div>
          <div className="dashboard-tooltip-row">
            <span style={{ color: '#c98f00' }}>● Đã gửi</span>
            <strong>{row.daGui}</strong>
          </div>
          <div className="dashboard-tooltip-row">
            <span style={{ color: '#94a3b8' }}>● Chưa bắt đầu</span>
            <strong>{row.chuaBatDau}</strong>
          </div>
          {row.tuChoi > 0 && (
            <div className="dashboard-tooltip-row">
              <span style={{ color: '#ef4444' }}>● Từ chối</span>
              <strong>{row.tuChoi}</strong>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ChiBoTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  return (
    <div className="dashboard-tooltip">
      <div className="dashboard-tooltip-title">{row.ten}</div>
      <div className="dashboard-tooltip-rows">
        <div className="dashboard-tooltip-row">
          <span>Tổng hồ sơ</span>
          <strong>{row.total}</strong>
        </div>
        <div className="dashboard-tooltip-row">
          <span style={{ color: '#d49b00' }}>● Đang xử lý</span>
          <strong>{row.dangXuLy}</strong>
        </div>
        <div className="dashboard-tooltip-row">
          <span style={{ color: '#c41e2a' }}>● Chờ xử lý</span>
          <strong>{row.choXuLy}</strong>
        </div>
        <div className="dashboard-tooltip-row">
          <span style={{ color: '#15803d' }}>● Hoàn thành</span>
          <strong>{row.daHoanThanh}</strong>
        </div>
        {row.daHuy > 0 && (
          <div className="dashboard-tooltip-row">
            <span style={{ color: '#7f1d1d' }}>● Bị từ chối</span>
            <strong>{row.daHuy}</strong>
          </div>
        )}
      </div>
    </div>
  );
}

export default function DashboardVisuals({
  stats,
  filters,
  onFiltersChange,
  hideChiBoChart = false,
  quotaData = null,
}) {
  const isClient = useIsClient();
  const isCompactViewport = useIsCompactViewport();
  const [stepChartMode, setStepChartMode] = useState('current');
  const [showAllChiBo, setShowAllChiBo] = useState(false);
  const [fullscreenChart, setFullscreenChart] = useState(null); // 'steps' | 'status' | 'chibo' | null

  useEffect(() => {
    if (!fullscreenChart) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setFullscreenChart(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreenChart]);

  const stepChartData = useMemo(() => {
    const total = stats?.tongSo || 0;
    return (stats?.stepStats || []).map((s) => ({
      ...s,
      currentPct: total > 0 ? Math.round((s.currentCount / total) * 100) : 0,
      donePct: total > 0 ? Math.round((s.daXong / total) * 100) : 0,
    }));
  }, [stats]);

  const donutData = useMemo(() => {
    if (!stats) return [];
    return STATUS_DONUT_CONFIG.map((cfg) => ({
      ...cfg,
      value: stats[cfg.key] || 0,
      pct: stats.tongSo > 0 ? Math.round(((stats[cfg.key] || 0) / stats.tongSo) * 100) : 0,
    })).filter((item) => item.value > 0);
  }, [stats]);

  const chiBoChartData = useMemo(() => {
    const list = stats?.chiBoStats || [];
    if (fullscreenChart === 'chibo') return list;
    return showAllChiBo ? list.slice(0, 20) : list.slice(0, 8);
  }, [stats, showAllChiBo, fullscreenChart]);

  if (!stats) return null;

  const updateField = (key, value) => {
    onFiltersChange({ ...filters, [key]: value });
  };

  const toggleStatusList = (statusList) => {
    const cur = filters.statuses || [];
    const same = cur.length === statusList.length && statusList.every((s) => cur.includes(s));
    updateField('statuses', same ? [] : statusList);
  };

  const isStatusListActive = (list) =>
    (filters.statuses || []).length === list.length && list.every((s) => filters.statuses.includes(s));

  const toggleStepFilter = (soThuTu) => {
    const next = String(filters.step) === String(soThuTu) ? '' : String(soThuTu);
    updateField('step', next);
  };

  const toggleChiBoFilter = (ten) => {
    const next = filters.chiBo === ten ? '' : ten;
    updateField('chiBo', next);
  };

  const pctOf = (n) => (stats.tongSo > 0 ? Math.round((n / stats.tongSo) * 100) : 0);
  const daHoc = stats.hocNhanThuc?.daHoc || 0;
  const chuaHoc = stats.hocNhanThuc?.chuaHoc || 0;
  const hocTotal = daHoc + chuaHoc;
  const daHocPct = hocTotal > 0 ? Math.round((daHoc / hocTotal) * 100) : 0;

  const expiryItems = [
    { key: 'valid', label: 'Còn hạn', color: '#15803d', count: stats.hanNhanThuc?.valid || 0 },
    { key: 'expiring_soon', label: 'Sắp hết hạn (≤ 6 tháng)', color: '#d49b00', count: stats.hanNhanThuc?.expiring_soon || 0 },
    { key: 'expired', label: 'Đã hết hạn', color: '#c41e2a', count: stats.hanNhanThuc?.expired || 0 },
    { key: 'none', label: 'Chưa có ngày hết hạn', color: '#78716c', count: stats.hanNhanThuc?.none || 0 },
  ];

  const renderStepChart = (height) => {
    if (!isClient || stepChartData.length === 0) {
      return <div className="dashboard-chart-empty" style={{ height }}>Chưa có dữ liệu bước quy trình</div>;
    }
    return (
      <div className="dashboard-chart-canvas" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          {stepChartMode === 'current' ? (
            <BarChart
              data={stepChartData}
              margin={{ top: 24, right: 16, left: -12, bottom: 4 }}
              onClick={(state) => {
                const clicked = state?.activePayload?.[0]?.payload;
                if (clicked?.soThuTu) toggleStepFilter(clicked.soThuTu);
              }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
              <XAxis
                dataKey="shortLabel"
                stroke="var(--color-text-muted)"
                fontSize={12}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                allowDecimals={false}
                stroke="var(--color-text-muted)"
                fontSize={12}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(120, 113, 108, 0.08)' }}
                content={<StepTooltip mode="current" />}
              />
              <Bar
                dataKey="currentCount"
                name="Hồ sơ tại bước"
                radius={[6, 6, 0, 0]}
                maxBarSize={56}
                style={{ cursor: 'pointer' }}
              >
                {stepChartData.map((entry, idx) => {
                  const isSelected = String(filters.step) === String(entry.soThuTu);
                  const dimmed = filters.step && !isSelected;
                  return (
                    <Cell
                      key={`step-bar-${entry.soThuTu}`}
                      fill={STEP_COLORS[idx % STEP_COLORS.length]}
                      fillOpacity={dimmed ? 0.3 : 1}
                    />
                  );
                })}
                <LabelList
                  dataKey="currentCount"
                  position="top"
                  fill="var(--color-text-primary)"
                  fontSize={12}
                  fontWeight={700}
                />
              </Bar>
            </BarChart>
          ) : (
            <BarChart
              data={stepChartData}
              margin={{ top: 18, right: 16, left: -12, bottom: 4 }}
              onClick={(state) => {
                const clicked = state?.activePayload?.[0]?.payload;
                if (clicked?.soThuTu) toggleStepFilter(clicked.soThuTu);
              }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
              <XAxis
                dataKey="shortLabel"
                stroke="var(--color-text-muted)"
                fontSize={12}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                allowDecimals={false}
                stroke="var(--color-text-muted)"
                fontSize={12}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                cursor={{ fill: 'rgba(120, 113, 108, 0.08)' }}
                content={<StepTooltip mode="breakdown" />}
              />
              <Bar dataKey="daXong" stackId="s" name="Đã xong" fill="#15803d" maxBarSize={56} style={{ cursor: 'pointer' }} />
              <Bar dataKey="dangXuLy" stackId="s" name="Đang xử lý" fill="#d49b00" maxBarSize={56} style={{ cursor: 'pointer' }} />
              <Bar dataKey="daGui" stackId="s" name="Đã gửi" fill="#c41e2a" maxBarSize={56} style={{ cursor: 'pointer' }} />
              <Bar dataKey="chuaBatDau" stackId="s" name="Chưa bắt đầu" fill="#a8a29e" fillOpacity={0.45} maxBarSize={56} style={{ cursor: 'pointer' }} />
              <Bar dataKey="tuChoi" stackId="s" name="Từ chối" fill="#7f1d1d" radius={[4, 4, 0, 0]} maxBarSize={56} style={{ cursor: 'pointer' }} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    );
  };

  const renderChiBoChart = (data, height) => {
    if (!isClient || data.length === 0) {
      return <div className="dashboard-chart-empty" style={{ height }}>Không có dữ liệu đơn vị phù hợp</div>;
    }
    const yAxisWidth = isCompactViewport ? 116 : 195;
    return (
      <div className="dashboard-chart-canvas" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 4, right: 32, left: 6, bottom: 4 }}
            onClick={(state) => {
              const clicked = state?.activePayload?.[0]?.payload;
              if (clicked?.ten) toggleChiBoFilter(clicked.ten);
            }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" horizontal={false} />
            <XAxis
              type="number"
              allowDecimals={false}
              stroke="var(--color-text-muted)"
              fontSize={12}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              type="category"
              dataKey="ten"
              width={yAxisWidth}
              stroke="var(--color-text-secondary)"
              fontSize={isCompactViewport ? 11 : 12}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              cursor={{ fill: 'rgba(120, 113, 108, 0.08)' }}
              content={<ChiBoTooltip />}
            />
            <Bar dataKey="daHoanThanh" stackId="cb" name="Hoàn thành" fill="#15803d" barSize={18} style={{ cursor: 'pointer' }} />
            <Bar dataKey="dangXuLy" stackId="cb" name="Đang xử lý" fill="#d49b00" barSize={18} style={{ cursor: 'pointer' }} />
            <Bar dataKey="choXuLy" stackId="cb" name="Chờ xử lý" fill="#c41e2a" barSize={18} style={{ cursor: 'pointer' }} />
            <Bar dataKey="daHuy" stackId="cb" name="Bị từ chối" fill="#7f1d1d" radius={[0, 4, 4, 0]} barSize={18} style={{ cursor: 'pointer' }}>
              <LabelList
                dataKey="total"
                position="right"
                fill="var(--color-text-primary)"
                fontSize={12}
                fontWeight={700}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  };

  return (
    <>
      {/* 5 Clickable KPI Stat Cards */}
      <div className="stats-grid" style={{ marginBottom: '1.25rem' }}>
        <button
          type="button"
          className={`stat-card stat-card-clickable ${(filters.statuses || []).length === 0 ? 'active' : ''}`}
          onClick={() => updateField('statuses', [])}
          title="Hiển thị tất cả trạng thái"
        >
          <div className="stat-card-icon" style={{ background: 'var(--color-primary-tint)', color: 'var(--color-primary)', border: '1px solid rgba(196, 30, 42, 0.22)' }}>
            <FolderIcon size={18} />
          </div>
          <div className="stat-card-body">
            <div className="stat-card-value" style={{ color: 'var(--color-primary)' }}>{stats.tongSo}</div>
            <div className="stat-card-label">Tổng hồ sơ</div>
            <div className="stat-card-sub">{stats.tongSo > 0 ? '100% phạm vi lọc' : '0 hồ sơ'}</div>
          </div>
        </button>

        <button
          type="button"
          className={`stat-card stat-card-clickable ${isStatusListActive(['dang_xu_ly', 'da_gui']) ? 'active' : ''}`}
          onClick={() => toggleStatusList(['dang_xu_ly', 'da_gui'])}
          title="Lọc nhanh hồ sơ đang xử lý"
        >
          <div className="stat-card-icon" style={{ background: 'var(--color-accent-tint)', color: 'var(--color-accent)' }}>
            <RefreshIcon size={18} />
          </div>
          <div className="stat-card-body">
            <div className="stat-card-value" style={{ color: 'var(--color-accent)' }}>{stats.dangXuLy}</div>
            <div className="stat-card-label">Đang xử lý</div>
            <div className="stat-card-sub">{pctOf(stats.dangXuLy)}% hồ sơ</div>
          </div>
        </button>

        <button
          type="button"
          className={`stat-card stat-card-clickable ${isStatusListActive(['hoan_thanh']) ? 'active' : ''}`}
          onClick={() => toggleStatusList(['hoan_thanh'])}
          title="Lọc nhanh hồ sơ hoàn thành"
        >
          <div className="stat-card-icon" style={{ background: 'var(--color-success-bg)', color: 'var(--color-success)' }}>
            <CheckCircleIcon size={18} />
          </div>
          <div className="stat-card-body">
            <div className="stat-card-value" style={{ color: 'var(--color-success)' }}>{stats.daHoanThanh}</div>
            <div className="stat-card-label">Hoàn thành</div>
            <div className="stat-card-sub">{pctOf(stats.daHoanThanh)}% hồ sơ</div>
          </div>
        </button>

        <button
          type="button"
          className={`stat-card stat-card-clickable ${isStatusListActive(['cho_xu_ly']) ? 'active' : ''}`}
          onClick={() => toggleStatusList(['cho_xu_ly'])}
          title="Lọc nhanh hồ sơ chờ xử lý"
        >
          <div className="stat-card-icon" style={{ background: 'var(--color-warning-bg)', color: 'var(--color-warning)' }}>
            <ClockIcon size={18} />
          </div>
          <div className="stat-card-body">
            <div className="stat-card-value" style={{ color: 'var(--color-warning)' }}>{stats.choXuLy}</div>
            <div className="stat-card-label">Chờ xử lý</div>
            <div className="stat-card-sub">{pctOf(stats.choXuLy)}% hồ sơ</div>
          </div>
        </button>

        <button
          type="button"
          className={`stat-card stat-card-clickable ${isStatusListActive(['huy_ho_so']) ? 'active' : ''}`}
          onClick={() => toggleStatusList(['huy_ho_so'])}
          title="Lọc nhanh hồ sơ bị từ chối"
        >
          <div className="stat-card-icon" style={{ background: 'var(--color-danger-bg)', color: 'var(--color-danger)' }}>
            <XCircleIcon size={18} />
          </div>
          <div className="stat-card-body">
            <div className="stat-card-value" style={{ color: 'var(--color-danger)' }}>{stats.daHuy}</div>
            <div className="stat-card-label">Hồ sơ bị từ chối</div>
            <div className="stat-card-sub">{pctOf(stats.daHuy)}% hồ sơ</div>
          </div>
        </button>
      </div>

      {/* Main Step Chart Card */}
      <div className="dashboard-chart-card dashboard-chart-full">
        <div className="dashboard-chart-header">
          <div>
            <h3 className="dashboard-chart-title">Thống kê theo từng bước quy trình</h3>
            <p className="dashboard-chart-desc">
              {stepChartMode === 'current'
                ? 'Số lượng hồ sơ đang dừng hoặc đang thực hiện tại mỗi bước (nhấp vào cột hoặc thẻ bước để lọc)'
                : 'Tỷ lệ trạng thái chi tiết của toàn bộ hồ sơ trên từng bước quy trình'}
            </p>
          </div>
          <div className="dashboard-chart-controls">
            <div className="dashboard-segmented" role="tablist" aria-label="Chế độ biểu đồ theo bước">
              <button
                type="button"
                role="tab"
                aria-selected={stepChartMode === 'current'}
                className={`dashboard-seg-btn ${stepChartMode === 'current' ? 'active' : ''}`}
                onClick={() => setStepChartMode('current')}
              >
                Bước hiện tại
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={stepChartMode === 'breakdown'}
                className={`dashboard-seg-btn ${stepChartMode === 'breakdown' ? 'active' : ''}`}
                onClick={() => setStepChartMode('breakdown')}
              >
                Trạng thái từng bước
              </button>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-secondary dashboard-fullscreen-btn"
              onClick={() => setFullscreenChart('steps')}
              title="Mở biểu đồ toàn màn hình"
            >
              <ExpandIcon size={14} />
              <span className="btn-label-desktop">Toàn màn hình</span>
            </button>
          </div>
        </div>

        {renderStepChart(isCompactViewport ? 260 : 330)}

        {stepChartMode === 'breakdown' && (
          <div className="dashboard-inline-legend">
            <span><i style={{ background: '#15803d' }} /> Đã xong</span>
            <span><i style={{ background: '#d49b00' }} /> Đang xử lý</span>
            <span><i style={{ background: '#c41e2a' }} /> Đã gửi</span>
            <span><i style={{ background: 'rgba(168,162,158,0.55)' }} /> Chưa bắt đầu</span>
            <span><i style={{ background: '#7f1d1d' }} /> Từ chối</span>
          </div>
        )}

        <div className="dashboard-step-pills">
          {stepChartData.map((s, idx) => {
            const selected = String(filters.step) === String(s.soThuTu);
            return (
              <button
                key={s.soThuTu}
                type="button"
                className={`dashboard-step-pill ${selected ? 'active' : ''}`}
                onClick={() => toggleStepFilter(s.soThuTu)}
                title={`Bước ${s.soThuTu}: ${s.tenQuyTrinh} — Nhấp để lọc`}
              >
                <div className="dashboard-step-pill-top">
                  <span
                    className="dashboard-step-badge"
                    style={{ background: STEP_COLORS[idx % STEP_COLORS.length] }}
                  >
                    B{s.soThuTu}
                  </span>
                  <span className="dashboard-step-pill-count">
                    {s.currentCount} <small>tại bước</small>
                  </span>
                </div>
                <div className="dashboard-step-pill-name">{s.tenQuyTrinh}</div>
                <div className="dashboard-step-pill-meta">
                  Đã xong: <strong>{s.daXong}</strong>/{stats.tongSo} ({s.donePct}%)
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Lower Charts Grid: Status Donut + Nhan Thuc Dang + Top Chi Bo */}
      <div className="dashboard-charts-grid">
        {/* Donut Chart: Overall Status */}
        <div className="dashboard-chart-card">
          <div className="dashboard-chart-header">
            <div>
              <h3 className="dashboard-chart-title">Cơ cấu trạng thái hồ sơ</h3>
              <p className="dashboard-chart-desc">Nhấp vào trạng thái để lọc nhanh</p>
            </div>
          </div>

          <div className="dashboard-donut-wrap">
            <div className="dashboard-donut-box">
              {isClient && donutData.length > 0 ? (
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={58}
                      outerRadius={84}
                      paddingAngle={3}
                      stroke="none"
                      onClick={(entry) => {
                        if (entry?.filterValues) toggleStatusList(entry.filterValues);
                      }}
                      style={{ cursor: 'pointer' }}
                    >
                      {donutData.map((item) => (
                        <Cell key={item.key} fill={item.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val, name) => [`${val} hồ sơ (${pctOf(val)}%)`, name]}
                      contentStyle={{
                        backgroundColor: 'var(--color-bg-secondary)',
                        border: '1px solid var(--color-border)',
                        borderRadius: '10px',
                        color: 'var(--color-text-primary)',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="dashboard-chart-empty" style={{ height: 220 }}>Không có dữ liệu</div>
              )}
              <div className="dashboard-donut-center">
                <div className="dashboard-donut-total">{stats.tongSo}</div>
                <div className="dashboard-donut-label">Hồ sơ</div>
              </div>
            </div>

            <div className="dashboard-legend-list">
              {STATUS_DONUT_CONFIG.map((cfg) => {
                const count = stats[cfg.key] || 0;
                const active = isStatusListActive(cfg.filterValues);
                return (
                  <button
                    key={cfg.key}
                    type="button"
                    className={`dashboard-legend-item ${active ? 'active' : ''}`}
                    onClick={() => toggleStatusList(cfg.filterValues)}
                  >
                    <span className="dashboard-legend-left">
                      <span className="dashboard-legend-dot" style={{ background: cfg.color }} />
                      <span>{cfg.label}</span>
                    </span>
                    <span className="dashboard-legend-right">
                      <strong>{count}</strong>
                      <small>{pctOf(count)}%</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Certificate & Training Card */}
        <div className="dashboard-chart-card">
          <div className="dashboard-chart-header">
            <div>
              <h3 className="dashboard-chart-title">Bồi dưỡng nhận thức Đảng &amp; Thời hạn</h3>
              <p className="dashboard-chart-desc">Theo dõi tỷ lệ học lớp cảm tình Đảng và hạn 5 năm</p>
            </div>
          </div>

          <div className="dashboard-metric-block">
            <div className="dashboard-metric-head">
              <span>Đã học lớp Nhận thức về Đảng</span>
              <strong>{daHoc}/{hocTotal} ({daHocPct}%)</strong>
            </div>
            <div className="dashboard-progress-track">
              <div className="dashboard-progress-fill" style={{ width: `${daHocPct}%` }} />
            </div>
            <div className="dashboard-chip-row">
              <button
                type="button"
                className={`dashboard-mini-pill ${filters.hocNhanThuc === 'da_hoc' ? 'active' : ''}`}
                onClick={() => updateField('hocNhanThuc', filters.hocNhanThuc === 'da_hoc' ? '' : 'da_hoc')}
              >
                Đã học: <strong>{daHoc}</strong>
              </button>
              <button
                type="button"
                className={`dashboard-mini-pill ${filters.hocNhanThuc === 'chua_hoc' ? 'active' : ''}`}
                onClick={() => updateField('hocNhanThuc', filters.hocNhanThuc === 'chua_hoc' ? '' : 'chua_hoc')}
              >
                Chưa học: <strong>{chuaHoc}</strong>
              </button>
            </div>
          </div>

          <div className="dashboard-expiry-list">
            <div className="dashboard-expiry-heading">Thời hạn giấy chứng nhận (5 năm)</div>
            {expiryItems.map((item) => {
              const active = filters.hanNhanThuc === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`dashboard-legend-item ${active ? 'active' : ''}`}
                  onClick={() => updateField('hanNhanThuc', active ? '' : item.key)}
                >
                  <span className="dashboard-legend-left">
                    <span className="dashboard-legend-dot" style={{ background: item.color }} />
                    <span>{item.label}</span>
                  </span>
                  <span className="dashboard-legend-right">
                    <strong>{item.count}</strong>
                    <small>{pctOf(item.count)}%</small>
                  </span>
                </button>
              );
            })}
          </div>

          {stats.probationCounts && (
            <div className="dashboard-expiry-list" style={{ marginTop: '0.85rem', paddingTop: '0.75rem', borderTop: '1px dashed var(--color-border)' }}>
              <div className="dashboard-expiry-heading">Theo dõi Đảng viên Dự bị (12 tháng)</div>
              <div className="dashboard-chip-row">
                <button
                  type="button"
                  className={`dashboard-mini-pill ${filters.probationStatus === 'in_probation' ? 'active' : ''}`}
                  onClick={() => updateField('probationStatus', filters.probationStatus === 'in_probation' ? '' : 'in_probation')}
                >
                  Đang dự bị: <strong>{(stats.probationCounts.in_probation || 0) + (stats.probationCounts.approaching || 0)}</strong>
                </button>
                <button
                  type="button"
                  className={`dashboard-mini-pill ${filters.probationStatus === 'due_or_overdue' ? 'active' : ''}`}
                  style={((stats.probationCounts.due_soon || 0) + (stats.probationCounts.overdue || 0)) > 0 ? { borderColor: '#d97706', color: '#b45309' } : undefined}
                  onClick={() => updateField('probationStatus', filters.probationStatus === 'due_or_overdue' ? '' : 'due_or_overdue')}
                >
                  Sắp / quá hạn 12th: <strong>{(stats.probationCounts.due_soon || 0) + (stats.probationCounts.overdue || 0)}</strong>
                </button>
                <button
                  type="button"
                  className={`dashboard-mini-pill ${filters.probationStatus === 'official' ? 'active' : ''}`}
                  onClick={() => updateField('probationStatus', filters.probationStatus === 'official' ? '' : 'official')}
                >
                  Đã chính thức: <strong>{stats.probationCounts.official || 0}</strong>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Top Chi bo / Dang bo Horizontal Bar Chart */}
        {quotaData && (quotaData.totalTarget > 0 || (quotaData.rows || []).length > 0) && (
          <div className="dashboard-chart-card dashboard-chart-full">
            <div className="dashboard-chart-header">
              <div>
                <h3 className="dashboard-chart-title">
                  🎯 Tiến độ Chỉ tiêu Kết nạp Đảng năm {quotaData.year}
                </h3>
                <p className="dashboard-chart-desc">
                  Thực đạt: <strong>{quotaData.totalActual || 0}</strong> / <strong>{quotaData.totalTarget || 0}</strong> chỉ tiêu ({quotaData.overallPct || 0}%) · Thiết lập chỉ tiêu chi tiết tại tab Báo cáo - Thống kê
                </p>
              </div>
            </div>
            {quotaData.totalTarget > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div>
                  <div className="dashboard-metric-head">
                    <span>Tỷ lệ hoàn thành chung toàn Đảng bộ</span>
                    <strong>{quotaData.totalActual}/{quotaData.totalTarget} ({quotaData.overallPct}%)</strong>
                  </div>
                  <div className="dashboard-progress-track">
                    <div
                      className="dashboard-progress-fill"
                      style={{
                        width: `${Math.min(100, quotaData.overallPct || 0)}%`,
                        background: quotaData.overallPct >= 100 ? '#15803d' : undefined,
                      }}
                    />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '8px' }}>
                  {(quotaData.rows || [])
                    .filter((r) => r.targetCount > 0)
                    .slice(0, 8)
                    .map((r) => (
                      <button
                        key={r.chiBoDangBo}
                        type="button"
                        onClick={() => toggleChiBoFilter(r.chiBoDangBo)}
                        style={{
                          textAlign: 'left',
                          padding: '8px 10px',
                          borderRadius: '8px',
                          border: '1px solid var(--color-border)',
                          background: filters.chiBo === r.chiBoDangBo ? 'var(--color-primary-tint)' : 'var(--color-bg-secondary)',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontSize: 'var(--text-xs)', fontWeight: 600, marginBottom: '4px' }}>
                          {r.chiBoDangBo}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--color-text-muted)' }}>
                          <span>Đạt {r.actualCount}/{r.targetCount}</span>
                          <strong style={{ color: r.pct >= 100 ? '#15803d' : r.pct < 50 ? '#dc2626' : '#d97706' }}>
                            {r.pct}%
                          </strong>
                        </div>
                      </button>
                    ))}
                </div>
              </div>
            ) : (
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)' }}>
                Chưa giao chỉ tiêu kết nạp năm {quotaData.year}. Quản trị viên có thể nhập chỉ tiêu từng Chi bộ tại mục <strong>Báo cáo - Thống kê → Tổng hợp theo Chi bộ → 🎯 Giao chỉ tiêu</strong>.
              </div>
            )}
          </div>
        )}

        {!hideChiBoChart && (
          <div className="dashboard-chart-card dashboard-chart-full">
            <div className="dashboard-chart-header">
              <div>
                <h3 className="dashboard-chart-title">
                  Phân bổ theo Chi bộ / Đảng bộ ({stats.chiBoStats?.length || 0} đơn vị có hồ sơ)
                </h3>
                <p className="dashboard-chart-desc">
                  Nhấp vào thanh đơn vị để lọc toàn bộ dashboard theo Chi bộ đó
                </p>
              </div>
              <div className="dashboard-chart-controls">
                {(stats.chiBoStats?.length || 0) > 8 && (
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={() => setShowAllChiBo((v) => !v)}
                  >
                    {showAllChiBo ? 'Thu gọn Top 8' : `Xem thêm (${Math.min(20, stats.chiBoStats.length)} đơn vị)`}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-secondary dashboard-fullscreen-btn"
                  onClick={() => setFullscreenChart('chibo')}
                  title="Mở biểu đồ toàn màn hình"
                >
                  <ExpandIcon size={14} />
                  <span className="btn-label-desktop">Toàn màn hình</span>
                </button>
              </div>
            </div>

            {renderChiBoChart(
              chiBoChartData,
              Math.max(240, chiBoChartData.length * 36 + 30)
            )}

            <div className="dashboard-inline-legend">
              <span><i style={{ background: '#15803d' }} /> Hoàn thành</span>
              <span><i style={{ background: '#d49b00' }} /> Đang xử lý</span>
              <span><i style={{ background: '#c41e2a' }} /> Chờ xử lý</span>
              <span><i style={{ background: '#7f1d1d' }} /> Bị từ chối</span>
            </div>
          </div>
        )}
      </div>

      {/* Fullscreen Chart Modal */}
      {fullscreenChart && (
        <div
          className="modal-overlay dashboard-fullscreen-overlay"
          onClick={() => setFullscreenChart(null)}
        >
          <div
            className="dashboard-fullscreen-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dashboard-fullscreen-header">
              <div>
                <h3 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>
                  {fullscreenChart === 'steps'
                    ? 'Thống kê theo từng bước quy trình — Toàn màn hình'
                    : `Phân bổ theo Chi bộ / Đảng bộ (${stats.chiBoStats?.length || 0} đơn vị)`}
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
                  Hiển thị {stats.tongSo} hồ sơ · Nhấp trực tiếp lên biểu đồ để lọc nhanh · Nhấn Esc để đóng
                </p>
              </div>
              <div className="dashboard-chart-controls">
                {fullscreenChart === 'steps' && (
                  <div className="dashboard-segmented">
                    <button
                      type="button"
                      className={`dashboard-seg-btn ${stepChartMode === 'current' ? 'active' : ''}`}
                      onClick={() => setStepChartMode('current')}
                    >
                      Bước hiện tại
                    </button>
                    <button
                      type="button"
                      className={`dashboard-seg-btn ${stepChartMode === 'breakdown' ? 'active' : ''}`}
                      onClick={() => setStepChartMode('breakdown')}
                    >
                      Trạng thái từng bước
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={() => setFullscreenChart(null)}
                >
                  ✕ Đóng
                </button>
              </div>
            </div>

            <div className="dashboard-fullscreen-body">
              {fullscreenChart === 'steps'
                ? renderStepChart(isCompactViewport ? 360 : 520)
                : renderChiBoChart(
                    stats.chiBoStats || [],
                    Math.max(480, (stats.chiBoStats?.length || 0) * 34 + 40)
                  )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
