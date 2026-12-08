'use client';

import { useState, useMemo } from 'react';
import { getEffectiveExpiryDate, getProbationMeta, getVNDateParts, parseFlexibleDate } from '../lib/dateUtils';
import { getStepSlaInfo } from '../lib/notificationService';

function toISODate(d) {
  if (!d || Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export default function WorkCalendarPanel({
  applicants = [],
  processTemplates = [],
  onSelectApplicant,
  onOpenApplicant,
  onNavigateTab,
}) {
  const vnNow = getVNDateParts();
  const [viewYear, setViewYear] = useState(vnNow.year);
  const [viewMonth, setViewMonth] = useState(vnNow.month); // 1..12
  const [selectedDayIso, setSelectedDayIso] = useState('');

  const templateSlaMap = useMemo(
    () => new Map((processTemplates || []).map((t) => [t.soThuTu, Number(t.slaDays || 0)])),
    [processTemplates]
  );

  const eventsByDate = useMemo(() => {
    const map = new Map();
    const pushEvent = (iso, ev) => {
      if (!iso) return;
      if (!map.has(iso)) map.set(iso, []);
      map.get(iso).push(ev);
    };

    for (const a of applicants || []) {
      if (a.trangThaiDuyet !== 'da_duyet') continue;

      const expStr = getEffectiveExpiryDate(a);
      if (expStr) {
        const parsedExp = parseFlexibleDate(expStr);
        if (parsedExp?.date) {
          pushEvent(toISODate(parsedExp.date), {
            type: 'ntd',
            badge: '⏰ Hạn NTĐ',
            color: '#d97706',
            applicant: a,
            detail: `Hết hạn Nhận thức Đảng (${expStr})`,
          });
        }
      }

      const pm = getProbationMeta(a);
      if (pm?.dueDate && pm.status !== 'official') {
        const parsedDue = parseFlexibleDate(pm.dueDate);
        if (parsedDue?.date) {
          pushEvent(toISODate(parsedDue.date), {
            type: 'probation',
            badge: '⭐ Đủ 12th Dự bị',
            color: '#10b981',
            applicant: a,
            detail: `Đủ 12 tháng dự bị chuyển chính thức (${pm.dueDate})`,
          });
        }
      }

      const sla = getStepSlaInfo(a, templateSlaMap);
      if (sla && sla.slaDays > 0 && typeof sla.remainingDays === 'number') {
        const todayMidnight = new Date(vnNow.year, vnNow.month - 1, vnNow.day);
        const due = new Date(todayMidnight.getTime() + sla.remainingDays * 86400000);
        pushEvent(toISODate(due), {
          type: 'sla',
          badge: '⏱️ Hạn SLA',
          color: '#3b82f6',
          applicant: a,
          detail: `Hạn SLA Bước ${sla.soThuTu} (${sla.tenQuyTrinh} · ${sla.slaDays} ngày)`,
        });
      }
    }

    return map;
  }, [applicants, templateSlaMap, vnNow.year, vnNow.month, vnNow.day]);

  const monthCells = useMemo(() => {
    const first = new Date(viewYear, viewMonth - 1, 1);
    const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
    // Convert JS getDay() (0=Sun) -> Monday-first offset (0=Mon..6=Sun)
    const offset = (first.getDay() + 6) % 7;
    const cells = [];
    for (let i = 0; i < offset; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${viewYear}-${String(viewMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({ day, iso, events: eventsByDate.get(iso) || [] });
    }
    return cells;
  }, [viewYear, viewMonth, eventsByDate]);

  const monthEventCount = useMemo(
    () => monthCells.reduce((acc, c) => acc + (c ? c.events.length : 0), 0),
    [monthCells]
  );

  const shiftMonth = (delta) => {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setViewYear(y);
    setViewMonth(m);
    setSelectedDayIso('');
  };

  const todayIso = `${vnNow.year}-${String(vnNow.month).padStart(2, '0')}-${String(vnNow.day).padStart(2, '0')}`;
  const selectedEvents = selectedDayIso ? eventsByDate.get(selectedDayIso) || [] : [];

  return (
    <div className="danhmuc-panel" style={{ marginTop: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '0.75rem' }}>
        <div>
          <h3 className="danhmuc-panel-title" style={{ margin: 0 }}>
            📅 Lịch Mốc Công tác Tháng {String(viewMonth).padStart(2, '0')}/{viewYear} ({monthEventCount} mốc)
          </h3>
          <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
            ⏰ Hết hạn NTĐ · ⭐ Đủ 12 tháng Dự bị → Chính thức · ⏱️ Hạn SLA các bước
          </div>
        </div>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {onNavigateTab && (
            <button type="button" className="btn btn-xs btn-secondary" onClick={() => onNavigateTab('batch-review')}>
              🏛️ Phiên họp Xét duyệt
            </button>
          )}
          <button type="button" className="btn btn-xs btn-secondary" onClick={() => shiftMonth(-1)}>
            ‹ Tháng trước
          </button>
          <button
            type="button"
            className="btn btn-xs btn-secondary"
            onClick={() => {
              setViewYear(vnNow.year);
              setViewMonth(vnNow.month);
              setSelectedDayIso(todayIso);
            }}
          >
            Hôm nay
          </button>
          <button type="button" className="btn btn-xs btn-secondary" onClick={() => shiftMonth(1)}>
            Tháng sau ›
          </button>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
          gap: '4px',
        }}
      >
        {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((dow) => (
          <div
            key={dow}
            style={{
              textAlign: 'center',
              fontSize: '11px',
              fontWeight: 700,
              color: 'var(--color-text-muted)',
              padding: '4px 0',
            }}
          >
            {dow}
          </div>
        ))}
        {monthCells.map((cell, idx) => {
          if (!cell) {
            return <div key={`empty-${idx}`} style={{ minHeight: '54px' }} />;
          }
          const isToday = cell.iso === todayIso;
          const isSelected = cell.iso === selectedDayIso;
          const hasEvents = cell.events.length > 0;
          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => setSelectedDayIso(hasEvents ? cell.iso : '')}
              style={{
                minHeight: '56px',
                padding: '4px 5px',
                borderRadius: '8px',
                border: isSelected
                  ? '2px solid var(--color-primary)'
                  : isToday
                  ? '1px solid rgba(217, 119, 6, 0.7)'
                  : '1px solid var(--color-border)',
                background: hasEvents ? 'var(--color-surface)' : 'var(--color-bg-secondary)',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                cursor: hasEvents ? 'pointer' : 'default',
                opacity: hasEvents || isToday ? 1 : 0.7,
                color: 'inherit',
              }}
            >
              <span style={{ fontSize: '11px', fontWeight: isToday ? 700 : 600 }}>{cell.day}</span>
              {hasEvents && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px', marginTop: '2px' }}>
                  {cell.events.slice(0, 2).map((ev, eIdx) => (
                    <span
                      key={eIdx}
                      style={{
                        fontSize: '10px',
                        lineHeight: 1.2,
                        padding: '1px 4px',
                        borderRadius: '4px',
                        background: `${ev.color}22`,
                        color: ev.color,
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {ev.applicant.hoTen.split(' ').slice(-1)[0]}
                    </span>
                  ))}
                  {cell.events.length > 2 && (
                    <span style={{ fontSize: '10px', color: 'var(--color-text-muted)' }}>
                      +{cell.events.length - 2}
                    </span>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {selectedDayIso && selectedEvents.length > 0 && (
        <div
          style={{
            marginTop: '0.75rem',
            padding: '10px 12px',
            borderRadius: '8px',
            background: 'var(--color-bg-secondary)',
            border: '1px solid var(--color-border)',
          }}
        >
          <div style={{ fontSize: 'var(--text-xs)', fontWeight: 700, marginBottom: '6px' }}>
            📌 Các mốc ngày {selectedDayIso.split('-').reverse().join('/')} ({selectedEvents.length}):
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {selectedEvents.map((ev, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: 'var(--text-xs)',
                }}
              >
                <div>
                  <span style={{ color: ev.color, fontWeight: 700 }}>{ev.badge}</span> ·{' '}
                  <button
                    type="button"
                    className="dashboard-name-btn"
                    onClick={() => onSelectApplicant?.(ev.applicant)}
                    style={{ fontWeight: 700 }}
                  >
                    {ev.applicant.hoTen}
                  </button>{' '}
                  <span style={{ color: 'var(--color-text-muted)' }}>({ev.applicant.chiBoDangBo})</span> — {ev.detail}
                </div>
                {onOpenApplicant && (
                  <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-xs btn-secondary"
                      onClick={() => onOpenApplicant(ev.applicant.id, 'processes', ev.applicant.hoTen)}
                      title="Mở thẳng hồ sơ trong Tiến độ"
                    >
                      ⚡ Tiến độ
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs btn-secondary"
                      onClick={() => onOpenApplicant(ev.applicant.id, 'applicants', ev.applicant.hoTen)}
                      title="Mở trong Danh sách Quần chúng"
                    >
                      👤 Danh sách
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
