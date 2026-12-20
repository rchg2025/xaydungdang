'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import ProcessTimeline from './components/ProcessTimeline';
import ThemeToggle from './components/ThemeToggle';
import SmartCombobox from './components/SmartCombobox';
import PublicDashboard from './components/PublicDashboard';
import Pagination, { DEFAULT_PAGE_SIZE } from './components/Pagination';
import AiChatWidget from './components/AiChatWidget';
import { BuildingIcon, LockIcon, SearchIcon, UserIcon } from './components/Icons';
import { searchApplicantsAPI, fetchStats, fetchChiBoList, getCurrentStep, formatNgaySinh } from './lib/apiClient';
import { DEFAULT_SMART_FILTERS } from './lib/applicantFilters';
import { formatDateDDMMYYYY, getVNYear } from './lib/dateUtils';

function formatMaskedSearchDisplay(rawQuery, shouldMask = true) {
  if (!shouldMask || !rawQuery) return rawQuery;
  const trimmed = rawQuery.trim();
  if (!/^\d+$/.test(trimmed)) return rawQuery;
  if (trimmed.length <= 4) return rawQuery;
  const maskedDigits =
    trimmed.length <= 8
      ? `${trimmed.slice(0, 4)}${'•'.repeat(trimmed.length - 4)}`
      : `${trimmed.slice(0, 4)}${'•'.repeat(trimmed.length - 8)}${trimmed.slice(-4)}`;
  return rawQuery.replace(trimmed, maskedDigits);
}

function reconcileMaskedQueryInput(prevRaw, prevDisplay, nextDisplay) {
  if (!nextDisplay.includes('•')) {
    return nextDisplay;
  }
  let prefix = 0;
  const minLen = Math.min(prevDisplay.length, nextDisplay.length);
  while (prefix < minLen && prevDisplay[prefix] === nextDisplay[prefix]) {
    prefix++;
  }
  let suffix = 0;
  const maxSuffix = minLen - prefix;
  while (
    suffix < maxSuffix &&
    prevDisplay[prevDisplay.length - 1 - suffix] === nextDisplay[nextDisplay.length - 1 - suffix]
  ) {
    suffix++;
  }
  const inserted = nextDisplay.slice(prefix, nextDisplay.length - suffix);
  return prevRaw.slice(0, prefix) + inserted + prevRaw.slice(prevRaw.length - suffix);
}

export default function HomePage() {
  const [query, setQuery] = useState('');
  const [chiBo, setChiBo] = useState('');
  const [last4Cccd, setLast4Cccd] = useState('');
  const [searchError, setSearchError] = useState('');
  const [chiBoList, setChiBoList] = useState([]);
  const [results, setResults] = useState([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [searched, setSearched] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [isSearching, setIsSearching] = useState(false);
  const [stats, setStats] = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState('');
  const [dashboardFilters, setDashboardFilters] = useState({ ...DEFAULT_SMART_FILTERS });
  const statsAbortRef = useRef(null);
  const statsReqIdRef = useRef(0);
  const searchInputRef = useRef(null);
  const shouldMaskCccdInput = stats?.publicSecurity?.maskPii !== false;
  const displayedQuery = formatMaskedSearchDisplay(query, shouldMaskCccdInput);

  const handleQueryInputChange = (e) => {
    const inputEl = e.target;
    const caretPos = inputEl.selectionStart;
    const nextRaw = reconcileMaskedQueryInput(query, displayedQuery, inputEl.value);
    setQuery(nextRaw);
    if (typeof caretPos === 'number' && /^\d+$/.test(nextRaw.trim())) {
      requestAnimationFrame(() => {
        if (searchInputRef.current && document.activeElement === searchInputRef.current) {
          searchInputRef.current.setSelectionRange(caretPos, caretPos);
        }
      });
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchStats({}, { signal: controller.signal })
      .then((data) => {
        setStats(data);
        setStatsError('');
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        console.error(err);
        setStatsError(err.message || 'Lỗi kết nối máy chủ');
      });
    fetchChiBoList().then(setChiBoList).catch(console.error);
    return () => controller.abort();
  }, []);

  const handleDashboardFiltersChange = async (nextFilters) => {
    setDashboardFilters(nextFilters);
    statsAbortRef.current?.abort();
    const controller = new AbortController();
    statsAbortRef.current = controller;
    const reqId = ++statsReqIdRef.current;

    setStatsLoading(true);
    setStatsError('');
    try {
      const nextStats = await fetchStats(nextFilters, { signal: controller.signal });
      if (reqId === statsReqIdRef.current) {
        setStats(nextStats);
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      console.error(err);
      if (reqId === statsReqIdRef.current) {
        setStatsError(err.message || 'Lỗi kết nối máy chủ');
      }
    } finally {
      if (reqId === statsReqIdRef.current) {
        setStatsLoading(false);
      }
    }
  };

  const runSearch = async (searchQuery, searchChiBo, searchLast4 = last4Cccd) => {
    if (!searchQuery.trim() && !searchChiBo.trim()) return;
    setIsSearching(true);
    setSearchError('');
    try {
      const found = await searchApplicantsAPI(searchQuery, searchChiBo, searchLast4);

      const sorted = [...found].sort((a, b) => {
        const isCompletedA = a.quyTrinh?.length > 0 && a.quyTrinh.every(s => s.trangThai === 'da_nhan_phan_hoi');
        const isCompletedB = b.quyTrinh?.length > 0 && b.quyTrinh.every(s => s.trangThai === 'da_nhan_phan_hoi');

        if (isCompletedA !== isCompletedB) return isCompletedA ? 1 : -1;

        const stepA = getCurrentStep(a);
        const stepB = getCurrentStep(b);
        if (stepA !== stepB) return stepB - stepA;

        const dateA = new Date(a.updatedAt || a.createdAt || 0);
        const dateB = new Date(b.updatedAt || b.createdAt || 0);
        return dateB - dateA;
      });

      setResults(sorted);
      setPage(1);
      setSearched(true);
      setExpandedId(sorted.length === 1 ? sorted[0].id : null);
    } catch (err) {
      setSearchError(err?.message || 'Không thể tra cứu hồ sơ.');
      setResults([]);
      setSearched(false);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearch = async (e) => {
    e.preventDefault();
    await runSearch(query, chiBo, last4Cccd);
  };

  const handleQuickSearchChiBo = async (chiBoName) => {
    setQuery('');
    setChiBo(chiBoName);
    await runSearch('', chiBoName, last4Cccd);
    const el = document.getElementById('search-section');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleReset = () => {
    setQuery('');
    setChiBo('');
    setLast4Cccd('');
    setSearchError('');
    setResults([]);
    setPage(1);
    setSearched(false);
    setExpandedId(null);
  };

  const getProgressPercent = (applicant) => {
    const completed = applicant.quyTrinh.filter(s => s.trangThai === 'da_nhan_phan_hoi').length;
    return Math.round((completed / applicant.quyTrinh.length) * 100);
  };

  return (
    <>
      {/* Header */}
      <header className="header">
        <div className="header-inner">
          <Link href="/" className="header-logo">
            <Image src="/logo.png" alt="Logo" width={40} height={40} className="header-logo-img" style={{ objectFit: 'contain' }} priority />
            <div className="header-logo-text">
              XÂY DỰNG <span>ĐẢNG</span><br />
              <span className="header-logo-sub">Đảng bộ Phường Chánh Hưng, TP.HCM</span>
            </div>
          </Link>
          <nav className="header-nav">
            <Link href="/" className="header-nav-link active">
              <SearchIcon size={15} />
              <span className="header-nav-text">Tra cứu</span>
            </Link>
            <Link href="/admin" className="header-nav-link">
              <LockIcon size={15} />
              <span className="header-nav-text">Quản trị</span>
            </Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      {/* Editorial Institutional Masthead */}
      <section className="hero">
        <div className="hero-inner">
          <div className="hero-eyebrow">
            <span className="hero-eyebrow-star" aria-hidden="true">★</span>
            <span>Đảng bộ Phường Chánh Hưng · TP. Hồ Chí Minh</span>
          </div>
          <h1>
            Tra cứu Quy trình tiếp nhận hồ sơ <span className="hero-highlight">Kết nạp Đảng</span>
          </h1>
          <div className="hero-divider" aria-hidden="true" />
          <p>
            Theo dõi nhanh tiến độ xử lý hồ sơ kết nạp Đảng viên bằng số CCCD, họ và tên (hỗ trợ không dấu) hoặc đơn vị Chi bộ / Đảng bộ cơ sở.
          </p>
        </div>
      </section>

      {/* Public Overview Dashboard & Smart Filters */}
      <PublicDashboard
        stats={stats}
        filters={dashboardFilters}
        onFiltersChange={handleDashboardFiltersChange}
        chiBoList={chiBoList}
        loading={statsLoading}
        error={statsError}
        onRetry={() => handleDashboardFiltersChange(dashboardFilters)}
        onQuickSearchChiBo={handleQuickSearchChiBo}
      />

      {/* Search */}
      <section className="search-section" id="search-section">
        <form onSubmit={handleSearch} className="search-card">
          <div className="search-fields">
            <div className="search-field">
              <label htmlFor="search-cccd">Số CCCD hoặc Họ và Tên</label>
              <div className="search-input-wrap">
                <span className="search-input-icon" style={{ color: 'var(--color-text-muted)' }}>
                  <UserIcon size={16} />
                </span>
                <input
                  ref={searchInputRef}
                  id="search-cccd"
                  type="text"
                  autoComplete="off"
                  placeholder="Nhập số CCCD hoặc họ tên (có dấu / không dấu)..."
                  value={displayedQuery}
                  onChange={handleQueryInputChange}
                />
                {query && (
                  <button
                    type="button"
                    className="search-clear-field-btn"
                    onClick={() => setQuery('')}
                    title="Xóa"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
            <div className="search-field">
              <label htmlFor="search-chibo">Chi bộ / Đảng bộ</label>
              <SmartCombobox
                id="search-chibo"
                allowCustom
                prefixIcon={<BuildingIcon size={16} />}
                options={chiBoList.map((cb) => cb.ten)}
                value={chiBo}
                onChange={setChiBo}
                placeholder="Nhập hoặc chọn chi bộ (có dấu / không dấu)..."
              />
            </div>
            {(stats?.publicSecurity?.requireLast4 || searchError) && (
              <div className="search-field">
                <label htmlFor="search-last4">🔒 4 số cuối CCCD (Xác minh)</label>
                <div className="search-input-wrap">
                  <input
                    id="search-last4"
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="VD: 1234"
                    value={last4Cccd}
                    onChange={(e) => setLast4Cccd(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  />
                </div>
              </div>
            )}
          </div>

          {searchError && (
            <div className="alert alert-warning" style={{ marginTop: '10px', marginBottom: 0 }}>
              <span>🔒</span>
              <span>{searchError}</span>
            </div>
          )}

          {/* Action buttons */}
          <div className="search-actions">
            <button
              type="submit"
              className="search-btn-primary"
              disabled={isSearching || (!query.trim() && !chiBo.trim())}
              id="btn-search"
            >
              {isSearching ? (
                <>
                  <span className="search-spinner" />
                  Đang tìm...
                </>
              ) : (
                <>
                  <SearchIcon size={16} />
                  Tra cứu hồ sơ
                </>
              )}
            </button>

            {searched && (
              <button
                type="button"
                onClick={handleReset}
                className="search-btn-reset"
                id="btn-reset-search"
              >
                <span>✕</span>
                Xóa tra cứu
              </button>
            )}
          </div>
        </form>
      </section>

      {/* Results */}
      {searched && (
        <section className="results-section">
          <div className="results-header">
            <div className="results-count">
              {results.length > 0 ? (
                <>Tìm thấy <strong>{results.length}</strong> kết quả</>
              ) : (
                <>Không tìm thấy kết quả</>
              )}
            </div>
            <button
              className="results-clear-btn"
              onClick={handleReset}
              title="Xóa kết quả và tra cứu lại"
            >
              ✕ Tra cứu lại
            </button>
          </div>

          {results.length === 0 ? (
            <div className="no-results">
              <div className="no-results-icon"><SearchIcon size={36} /></div>
              <h3>Không tìm thấy kết quả</h3>
              <p className="text-muted">
                Vui lòng kiểm tra lại thông tin tra cứu hoặc liên hệ Chi bộ/Đảng bộ cơ sở
              </p>
              <button className="btn btn-secondary" onClick={handleReset} style={{ marginTop: '1rem' }}>
                Tra cứu lại
              </button>
            </div>
          ) : (
            <>
              {results
                .slice((page - 1) * pageSize, page * pageSize)
                .map((applicant, index) => {
                  const isExpanded = expandedId === applicant.id;
                  const progress = getProgressPercent(applicant);
                  const currentStep = getCurrentStep(applicant);
                  const isCancelled = currentStep === -1;

                  return (
                    <div
                      key={applicant.id}
                      className="applicant-card"
                      style={{ animationDelay: `${index * 0.05}s` }}
                    >
                      {/* Name & Chi bộ */}
                      <div style={{ marginBottom: '1rem' }}>
                        <div className="applicant-name">{applicant.hoTen}</div>
                        <div className="applicant-chibo">
                          <BuildingIcon size={13} />
                          <span>{applicant.chiBoDangBo}</span>
                        </div>
                      </div>

                      {/* Info grid */}
                      <div className="applicant-info">
                        <div className="applicant-info-item">
                          <span className="applicant-info-label">Số Căn cước</span>
                          <span className="applicant-info-value">
                            {applicant.cccd || 'Chưa cập nhật'}
                            {applicant.cccd && String(applicant.cccd).includes('•') && (
                              <span
                                title="Hệ thống che một phần số CCCD trên trang công khai để bảo vệ dữ liệu cá nhân"
                                style={{ marginLeft: '6px', fontSize: '11px', color: 'var(--color-text-muted)' }}
                              >
                                🔒
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="applicant-info-item">
                          <span className="applicant-info-label">Ngày sinh</span>
                          <span className="applicant-info-value">
                            {formatNgaySinh(applicant.ngaySinh)}
                          </span>
                        </div>
                        <div className="applicant-info-item">
                          <span className="applicant-info-label">Tiến độ</span>
                          <span className="applicant-info-value">
                            {isCancelled ? (
                              <span className="text-danger">Hồ sơ bị từ chối</span>
                            ) : (
                              <span>{progress}% — Bước {currentStep}/{applicant.quyTrinh.length}</span>
                            )}
                          </span>
                        </div>
                        <div className="applicant-info-item">
                          <span className="applicant-info-label">Ngày tạo hồ sơ</span>
                          <span className="applicant-info-value">
                            {formatDateDDMMYYYY(applicant.ngayTao)}
                          </span>
                        </div>
                      </div>

                      {/* Toggle expand */}
                      <button
                        className={`expand-btn ${isExpanded ? 'expanded' : ''}`}
                        onClick={() => setExpandedId(isExpanded ? null : applicant.id)}
                      >
                        <span className="expand-btn-icon">{isExpanded ? '▲' : '▼'}</span>
                        {isExpanded ? 'Thu gọn quy trình' : 'Xem chi tiết quy trình'}
                      </button>

                      {/* Timeline */}
                      {isExpanded && (
                        <div className="expand-content">
                          <ProcessTimeline quyTrinh={applicant.quyTrinh} />
                        </div>
                      )}
                    </div>
                  );
                })}
              <Pagination
                page={page}
                totalItems={results.length}
                pageSize={pageSize}
                onPage={(p) => { setPage(p); setExpandedId(null); }}
                onPageSizeChange={(next) => { setPageSize(next); setPage(1); setExpandedId(null); }}
              />
            </>
          )}
        </section>
      )}

      {/* Footer */}
      <footer className="footer">
        <p>© {getVNYear()} Xây dựng Đảng — Đảng bộ Phường Chánh Hưng, TP.HCM. Phát triển bởi <a href="https://rongcon.net" target="_blank" rel="noopener noreferrer">Rồng Con HG</a></p>
      </footer>
      <AiChatWidget />
    </>
  );
}
