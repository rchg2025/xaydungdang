'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import ProcessTimeline from './components/ProcessTimeline';
import ThemeToggle from './components/ThemeToggle';
import Pagination, { DEFAULT_PAGE_SIZE } from './components/Pagination';
import { searchApplicantsAPI, fetchStats, fetchChiBoList, getCurrentStep, formatNgaySinh } from './lib/apiClient';
import { formatDateDDMMYYYY } from './lib/dateUtils';

export default function HomePage() {
  const [query, setQuery] = useState('');
  const [chiBo, setChiBo] = useState('');
  const [chiBoList, setChiBoList] = useState([]);
  const [results, setResults] = useState([]);
  const [page, setPage] = useState(1);
  const [searched, setSearched] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [isSearching, setIsSearching] = useState(false);
  const [stats, setStats] = useState(null);

  useEffect(() => {
    fetchStats().then(setStats).catch(console.error);
    fetchChiBoList().then(setChiBoList).catch(console.error);
  }, []);

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!query.trim() && !chiBo.trim()) return;
    setIsSearching(true);
    try {
      const found = await searchApplicantsAPI(query, chiBo);
      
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
      console.error(err);
    } finally {
      setIsSearching(false);
    }
  };

  const handleReset = () => {
    setQuery('');
    setChiBo('');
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
            <Link href="/" className="header-nav-link active">🔍 <span className="header-nav-text">Tra cứu</span></Link>
            <Link href="/admin" className="header-nav-link">🔐 <span className="header-nav-text">Quản trị</span></Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="hero">
        <div className="hero-badge">
          <span className="hero-badge-dot"></span>
          Hệ thống tra cứu trực tuyến
        </div>
        <h1>
          Tra cứu<br />
          <span className="gradient-text">Quy trình tiếp nhận hồ sơ Kết nạp Đảng</span>
        </h1>
        <p>
          Tra cứu nhanh tiến độ xử lý hồ sơ kết nạp Đảng viên bằng số CCCD, họ và tên (hỗ trợ không dấu) hoặc Chi bộ/Đảng bộ cơ sở
        </p>
      </section>

      {/* Public Stats */}
      {stats && (
        <section style={{ maxWidth: '100%', margin: '0 auto', padding: '0 1.5rem 1.5rem' }}>
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-card-icon" style={{ background: 'rgba(59,130,246,0.12)', color: '#60a5fa', boxShadow: '0 0 0 1px rgba(59,130,246,0.2)' }}>📁</div>
              <div className="stat-card-body">
                <div className="stat-card-value" style={{ color: '#60a5fa' }}>{stats.tongSo}</div>
                <div className="stat-card-label">Tổng hồ sơ</div>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-card-icon" style={{ background: 'rgba(99,102,241,0.12)', color: '#818cf8', boxShadow: '0 0 0 1px rgba(99,102,241,0.2)' }}>🔄</div>
              <div className="stat-card-body">
                <div className="stat-card-value" style={{ color: '#818cf8' }}>{stats.dangXuLy}</div>
                <div className="stat-card-label">Đang xử lý</div>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-card-icon" style={{ background: 'rgba(16,185,129,0.12)', color: '#34d399', boxShadow: '0 0 0 1px rgba(16,185,129,0.2)' }}>✅</div>
              <div className="stat-card-body">
                <div className="stat-card-value" style={{ color: '#10b981' }}>{stats.daHoanThanh}</div>
                <div className="stat-card-label">Hoàn thành</div>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-card-icon" style={{ background: 'rgba(245,158,11,0.12)', color: '#fbbf24', boxShadow: '0 0 0 1px rgba(245,158,11,0.2)' }}>⏳</div>
              <div className="stat-card-body">
                <div className="stat-card-value" style={{ color: '#f59e0b' }}>{stats.choXuLy}</div>
                <div className="stat-card-label">Chờ xử lý</div>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-card-icon" style={{ background: 'rgba(239,68,68,0.12)', color: '#f87171', boxShadow: '0 0 0 1px rgba(239,68,68,0.2)' }}>❌</div>
              <div className="stat-card-body">
                <div className="stat-card-value" style={{ color: '#ef4444' }}>{stats.daHuy}</div>
                <div className="stat-card-label">Hồ sơ bị từ chối</div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Search */}
      <section className="search-section">
        <form onSubmit={handleSearch} className="search-card">
          <div className="search-fields">
            <div className="search-field">
              <label htmlFor="search-cccd">Số CCCD hoặc Họ và Tên</label>
              <div className="search-input-wrap">
                <span className="search-input-icon">🪪</span>
                <input
                  id="search-cccd"
                  type="text"
                  placeholder="Nhập số CCCD hoặc họ tên (có dấu / không dấu)..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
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
              <div className="search-input-wrap">
                <span className="search-input-icon">🏛️</span>
                <input
                  id="search-chibo"
                  list="public-chibo-options"
                  type="text"
                  placeholder="Nhập tên chi bộ (có dấu / không dấu)..."
                  value={chiBo}
                  onChange={(e) => setChiBo(e.target.value)}
                />
                <datalist id="public-chibo-options">
                  {chiBoList.map((cb) => (
                    <option key={cb.ten} value={cb.ten} />
                  ))}
                </datalist>
                {chiBo && (
                  <button
                    type="button"
                    className="search-clear-field-btn"
                    onClick={() => setChiBo('')}
                    title="Xóa"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          </div>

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
                  <span className="search-btn-icon">🔍</span>
                  Tra cứu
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
              <div className="no-results-icon">🔍</div>
              <h3>Không tìm thấy kết quả</h3>
              <p className="text-muted">
                Vui lòng kiểm tra lại thông tin tra cứu hoặc liên hệ Chi bộ/Đảng bộ cơ sở
              </p>
              <button className="btn btn-secondary" onClick={handleReset} style={{ marginTop: '1rem' }}>
                ↩ Tra cứu lại
              </button>
            </div>
          ) : (
            <>
              {results
                .slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE)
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
                          🏛️ {applicant.chiBoDangBo}
                        </div>
                      </div>

                      {/* Info grid */}
                      <div className="applicant-info">
                        <div className="applicant-info-item">
                          <span className="applicant-info-label">Số Căn cước</span>
                          <span className="applicant-info-value">{applicant.cccd || 'Chưa cập nhật'}</span>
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
                pageSize={DEFAULT_PAGE_SIZE}
                onPage={(p) => { setPage(p); setExpandedId(null); }}
              />
            </>
          )}
        </section>
      )}

      {/* Footer */}
      <footer className="footer">
        <p>© {new Date().getFullYear()} Xây dựng Đảng — Đảng bộ Phường Chánh Hưng, TP.HCM. Phát triển bởi <a href="https://rongcon.net" target="_blank" rel="noopener noreferrer">Rồng Con HG</a></p>
      </footer>
    </>
  );
}
