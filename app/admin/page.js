'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  fetchApplicants,
  fetchChiBoList,
  fetchProcessTemplates,
  fetchUser,
  fetchNotificationsAPI,
  loginAPI,
  updateUserAPI,
  fetchGoogleAuthStatus,
  exchangeGoogleSession,
  getCurrentUser,
  setCurrentUser as saveSession,
  logout as logoutSession,
  SUPERADMIN_USERNAME,
  ROLES,
  ROLE_LABELS,
} from '../lib/apiClient';
import { computeApplicantDashboardStats } from '../lib/applicantFilters';
import { getVNYear } from '../lib/dateUtils';
import { isRecentOutcomeDate } from '../lib/notificationService';

// Lazy-loaded Tab components to reduce initial JS bundle & memory footprint
const TabFallback = () => (
  <div className="empty-state" style={{ padding: '48px 16px' }}>
    <p>⏳ Đang tải phân hệ...</p>
  </div>
);

const DashboardTab = dynamic(() => import('../components/DashboardTab'), { loading: TabFallback });
const ApplicantTab = dynamic(() => import('../components/ApplicantTab'), { loading: TabFallback });
const ProcessesTab = dynamic(() => import('../components/ProcessesTab'), { loading: TabFallback });
const DanhMucTab = dynamic(() => import('../components/DanhMucTab'), { loading: TabFallback });
const UserManagementTab = dynamic(() => import('../components/UserManagementTab'), { loading: TabFallback });
const EmailTemplateTab = dynamic(() => import('../components/EmailTemplateTab'), { loading: TabFallback });
const DriveTab = dynamic(() => import('../components/DriveTab'), { loading: TabFallback });
const BackupTab = dynamic(() => import('../components/BackupTab'), { loading: TabFallback });
const GoogleAuthTab = dynamic(() => import('../components/GoogleAuthTab'), { loading: TabFallback });
const GeminiAiTab = dynamic(() => import('../components/GeminiAiTab'), { loading: TabFallback });
const AlertConfigTab = dynamic(() => import('../components/AlertConfigTab'), { loading: TabFallback });
const ZaloBotTab = dynamic(() => import('../components/ZaloBotTab'), { loading: TabFallback });
const NotificationLogsTab = dynamic(() => import('../components/NotificationLogsTab'), { loading: TabFallback });
const BatchReviewTab = dynamic(() => import('../components/BatchReviewTab'), { loading: TabFallback });
const QuotasTab = dynamic(() => import('../components/QuotasTab'), { loading: TabFallback });
const ReportTab = dynamic(() => import('../components/ReportTab'), { loading: TabFallback });
const SystemHealthTab = dynamic(() => import('../components/SystemHealthTab'), { loading: TabFallback });
const IdleSessionGuard = dynamic(() => import('../components/IdleSessionGuard'), { ssr: false });
const AiChatWidget = dynamic(() => import('../components/AiChatWidget'), { ssr: false });
import ThemeToggle from '../components/ThemeToggle';
import NotificationBell from '../components/NotificationBell';
import {
  BellIcon,
  ChartBarIcon,
  CheckSquareIcon,
  CloudIcon,
  DatabaseIcon,
  FileReportIcon,
  FolderIcon,
  GoogleIcon,
  KeyIcon,
  LockIcon,
  LogOutIcon,
  MailIcon,
  MessageSquareIcon,
  ScrollTextIcon,
  SearchIcon,
  ShieldIcon,
  SlidersIcon,
  SparklesIcon,
  TargetIcon,
  UserIcon,
  UsersIcon,
  WorkflowIcon,
} from '../components/Icons';

// =============================================
// Admin Page — Auth shell + Tab routing
// =============================================
export default function AdminPage() {
  const [currentUser, setCurrentUser] = useState(null);
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState('');
  const [sessionNotice, setSessionNotice] = useState('');
  const [googleAuthStatus, setGoogleAuthStatus] = useState({ enabled: false, configured: false });
  const [googleLoginLoading, setGoogleLoginLoading] = useState(false);
  const [showForgotPwd, setShowForgotPwd] = useState(false);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [configMenuOpen, setConfigMenuOpen] = useState(false);
  const [archiveScope, setArchiveScope] = useState('all'); // 'all' | 'exclude' | 'only'

  // Sync tab with URL hash
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#', '');
      if (hash && hash !== 'history' && hash !== 'calendar') {
        setActiveTab(hash);
        if (hash === 'email' || hash === 'drive' || hash === 'backup' || hash === 'google' || hash === 'gemini') {
          setConfigMenuOpen(true);
        }
      } else if (hash === 'history' || hash === 'calendar') {
        setActiveTab('dashboard');
      }
    };
    handleHashChange();
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const changeTab = (tab) => {
    window.location.hash = tab;
    setActiveTab(tab);
    setMobileMenuOpen(false);
    if (tab === 'email' || tab === 'drive' || tab === 'backup' || tab === 'google' || tab === 'gemini') {
      setConfigMenuOpen(true);
    }
  };

  // Forgot password OTP flow
  const [otpStep, setOtpStep] = useState(1); // 1=email, 2=otp, 3=newpwd
  const [fpEmail, setFpEmail] = useState('');
  const [fpOtp, setFpOtp] = useState('');
  const [fpNewPwd, setFpNewPwd] = useState('');
  const [fpConfirmPwd, setFpConfirmPwd] = useState('');
  const [fpLoading, setFpLoading] = useState(false);
  const [fpError, setFpError] = useState('');
  const [fpSuccess, setFpSuccess] = useState('');
  const [fpCountdown, setFpCountdown] = useState(0);
  const [showFpPwd, setShowFpPwd] = useState(false);

  // Shared data
  const [applicants, setApplicants] = useState([]);
  const [stats, setStats] = useState(null);
  const [chiBoList, setChiBoList] = useState([]);
  const [processTemplates, setProcessTemplates] = useState([]);
  const [notifCounts, setNotifCounts] = useState({});
  const [dataVersion, setDataVersion] = useState(0);
  const [notificationFocus, setNotificationFocus] = useState(null);
  const [alert, setAlert] = useState(null);
  const countdownIntervalRef = useRef(null);

  // Profile Modal
  const [showProfile, setShowProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({ hoTen: '', email: '', soDienThoai: '', password: '', avatar: '' });
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);

  const openProfile = () => {
    setProfileForm({
      hoTen: currentUser.hoTen || '',
      email: currentUser.email || '',
      soDienThoai: currentUser.soDienThoai || '',
      avatar: currentUser.avatar || '',
      password: ''
    });
    setAvatarFile(null);
    setAvatarPreview(null);
    setShowProfile(true);
  };

  const handleAvatarChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setAvatarFile(file);
      setAvatarPreview(URL.createObjectURL(file));
    }
  };

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    setProfileLoading(true);
    try {
      let finalAvatarId = profileForm.avatar;

      // Upload avatar to Drive if a new file is selected
      if (avatarFile) {
        const formData = new FormData();
        formData.append('file', avatarFile);
        const uploadRes = await fetch('/api/drive/upload', {
          method: 'POST',
          body: formData
        });
        if (!uploadRes.ok) {
           const err = await uploadRes.json();
           throw new Error(err.error || 'Upload ảnh thất bại');
        }
        const data = await uploadRes.json();
        finalAvatarId = data.fileId;
      }

      const payload = { 
        hoTen: profileForm.hoTen, 
        email: profileForm.email,
        soDienThoai: profileForm.soDienThoai,
        avatar: finalAvatarId
      };
      if (profileForm.password) payload.password = profileForm.password;
      
      const updatedUser = await updateUserAPI(currentUser.id, payload);
      saveSession(updatedUser);
      setCurrentUser(updatedUser);
      setAlert({ type: 'success', message: 'Cập nhật thông tin thành công!' });
      setShowProfile(false);
    } catch (err) {
      setAlert({ type: 'error', message: err.message });
    } finally {
      setProfileLoading(false);
    }
  };

  // ---- Init + refresh authoritative user session + handle Google OAuth return ----
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const googleError = params.get('google_error');
    const googleLogin = params.get('google_login');

    if (googleError) {
      setLoginError(googleError);
      const cleanUrl = window.location.pathname + window.location.hash;
      window.history.replaceState({}, '', cleanUrl);
    }

    fetchGoogleAuthStatus().then(setGoogleAuthStatus).catch(() => {});

    if (googleLogin === '1') {
      setGoogleLoginLoading(true);
      exchangeGoogleSession()
        .then((googleUser) => {
          saveSession(googleUser);
          setCurrentUser(googleUser);
          setLoginError('');
          setSessionNotice('');
        })
        .catch((err) => {
          setLoginError(err.message || 'Đăng nhập Google thất bại');
        })
        .finally(() => {
          setGoogleLoginLoading(false);
          const cleanUrl = window.location.pathname + window.location.hash;
          window.history.replaceState({}, '', cleanUrl);
        });
      return;
    }

    const user = getCurrentUser();
    if (user) {
      if (!user.id) {
        logoutSession(); // Clear stale session from before DB migration
        setCurrentUser(null);
      } else {
        setCurrentUser(user);
        fetchUser(user.id)
          .then((fresh) => {
            if (fresh && fresh.active !== false) {
              saveSession(fresh);
              setCurrentUser(fresh);
            } else if (fresh && fresh.active === false) {
              logoutSession();
              setCurrentUser(null);
            }
          })
          .catch(() => {});
      }
    }
  }, []);

  // ---- Load data ----
  const loadData = useCallback(async () => {
    if (!currentUser) return;
    try {
      const isMember = currentUser.role === ROLES.THANH_VIEN;
      let apps = [];
      if (isMember && !currentUser.chiBoDangBo) {
        apps = [];
      } else {
        apps = await fetchApplicants(isMember ? currentUser.chiBoDangBo : null, { archived: archiveScope });
        if (isMember) {
          apps = apps.filter((a) => a.chiBoDangBo === currentUser.chiBoDangBo);
        }
      }
      const [cb, templates, notifDigest] = await Promise.all([
        fetchChiBoList(),
        fetchProcessTemplates(),
        fetchNotificationsAPI().catch(() => null),
      ]);
      setApplicants(apps);
      setChiBoList(cb);
      setProcessTemplates(templates);
      if (notifDigest?.counts) {
        setNotifCounts(notifDigest.counts);
      }

      // Tính toán trực tiếp qua helper dùng chung
      setStats(computeApplicantDashboardStats(apps, templates));
      setDataVersion((v) => v + 1);

    } catch (err) {
      console.error('Load data error:', err);
    }
  }, [currentUser, archiveScope]);

  useEffect(() => {
    if (currentUser) loadData();
  }, [currentUser, loadData]);

  // ---- Auto-hide alerts ----
  useEffect(() => {
    if (alert) {
      const t = setTimeout(() => setAlert(null), 4000);
      return () => clearTimeout(t);
    }
  }, [alert]);

  const userIsAdmin = currentUser?.role === 'admin';
  const isThanhVien = currentUser?.role === 'thanh_vien';
  // ---- Auth ----
  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError('');
    setSessionNotice('');
    try {
      const user = await loginAPI(usernameInput, passwordInput);
      saveSession(user);
      setCurrentUser(user);
    } catch (err) {
      setLoginError(err.message || 'Tên đăng nhập hoặc mật khẩu không đúng!');
    }
  };

  const handleLogout = (reason = 'manual') => {
    logoutSession(reason === 'idle_timeout' ? 'idle_timeout' : 'manual');
    setCurrentUser(null);
    setUsernameInput('');
    setPasswordInput('');
    setShowProfile(false);
    setSessionNotice(
      reason === 'idle_timeout'
        ? '🔒 Tài khoản đã tự động đăng xuất do không thao tác trong 30 phút để đảm bảo an toàn bảo mật.'
        : ''
    );
    changeTab('dashboard');
  };

  // ---- Forgot password handlers ----
  const openForgotPwd = () => {
    setShowForgotPwd(true);
    setOtpStep(1);
    setFpEmail('');
    setFpOtp('');
    setFpNewPwd('');
    setFpConfirmPwd('');
    setFpError('');
    setFpSuccess('');
    setFpCountdown(0);
  };

  const clearCountdownTimer = () => {
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
  };

  useEffect(() => clearCountdownTimer, []);

  const closeForgotPwd = () => {
    clearCountdownTimer();
    setShowForgotPwd(false);
    setFpError('');
    setFpSuccess('');
  };

  // Countdown timer để resend OTP
  const startCountdown = (seconds = 60) => {
    clearCountdownTimer();
    setFpCountdown(seconds);
    countdownIntervalRef.current = setInterval(() => {
      setFpCountdown((prev) => {
        if (prev <= 1) {
          clearCountdownTimer();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  // Bước 1: Gửi OTP đến email (server tự kiểm tra email tồn tại & đang hoạt động)
  const handleSendOtp = async (e) => {
    e.preventDefault();
    setFpError('');
    setFpSuccess('');
    setFpLoading(true);
    try {
      const res = await fetch('/api/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: fpEmail }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lỗi gửi OTP');
      setFpSuccess(data.message);
      setOtpStep(2);
      startCountdown(60);
    } catch (err) {
      setFpError(err.message);
    } finally {
      setFpLoading(false);
    }
  };

  // Resend OTP
  const handleResendOtp = async () => {
    if (fpCountdown > 0) return;
    setFpError('');
    setFpSuccess('');
    setFpLoading(true);
    try {
      const res = await fetch('/api/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: fpEmail }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lỗi gửi OTP');
      setFpSuccess('Đã gửi lại mã OTP mới!');
      startCountdown(60);
    } catch (err) {
      setFpError(err.message);
    } finally {
      setFpLoading(false);
    }
  };

  // Bước 2: Xác thực OTP
  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setFpError('');
    setFpSuccess('');
    setFpLoading(true);
    try {
      const res = await fetch('/api/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: fpEmail, otp: fpOtp }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lỗi xác thực OTP');
      setFpSuccess(data.message);
      setOtpStep(3);
    } catch (err) {
      setFpError(err.message);
    } finally {
      setFpLoading(false);
    }
  };

  // Bước 3: Đặt mật khẩu mới
  const handleResetPassword = async (e) => {
    e.preventDefault();
    setFpError('');

    if (fpNewPwd.length < 6) {
      setFpError('Mật khẩu phải có ít nhất 6 ký tự!');
      return;
    }
    if (fpNewPwd !== fpConfirmPwd) {
      setFpError('Xác nhận mật khẩu không khớp!');
      return;
    }

    setFpLoading(true);
    try {
      // Server tự xác thực OTP và băm + cập nhật mật khẩu trực tiếp vào DB
      const res = await fetch('/api/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: fpEmail, otp: fpOtp, newPassword: fpNewPwd }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lỗi đặt lại mật khẩu');

      setFpSuccess('🎉 Đặt lại mật khẩu thành công! Đang chuyển về trang đăng nhập...');
      setTimeout(() => {
        closeForgotPwd();
      }, 2500);
    } catch (err) {
      setFpError(err.message);
    } finally {
      setFpLoading(false);
    }
  };

  // ====== LOGIN SCREEN ======
  if (!currentUser) {
    return (
      <>
        <header className="header">
          <div className="header-inner">
            <Link href="/" className="header-logo">
              <Image src="/logo.png" alt="Logo" width={40} height={40} className="header-logo-img" style={{ objectFit: 'contain' }} priority />
              <div className="header-logo-text">XÂY DỰNG <span>ĐẢNG</span><br /><span className="header-logo-sub">Đảng bộ Phường Chánh Hưng, TP.HCM</span></div>
            </Link>
            <nav className="header-nav">
              <Link href="/" className="header-nav-link">
                <SearchIcon size={15} />
                <span className="header-nav-text">Tra cứu</span>
              </Link>
              <Link href="/admin" className="header-nav-link active">
                <LockIcon size={15} />
                <span className="header-nav-text">Quản trị</span>
              </Link>
              <ThemeToggle />
            </nav>
          </div>
        </header>

        <div className="admin-login">
          <div className="admin-login-card">

            {showForgotPwd ? (
              /* ======== FORGOT PASSWORD PANEL ======== */
              <div className="forgot-otp-panel">
                {/* Stepper */}
                <div className="otp-stepper">
                  {[1, 2, 3].map((step) => (
                    <div key={step} className={`otp-step ${otpStep === step ? 'active' : ''} ${otpStep > step ? 'done' : ''}`}>
                      <div className="otp-step-circle">
                        {otpStep > step ? '✓' : step}
                      </div>
                      <span className="otp-step-label">
                        {step === 1 ? 'Nhập email' : step === 2 ? 'Xác thực OTP' : 'Mật khẩu mới'}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Messages */}
                {fpError && (
                  <div className="otp-msg otp-msg-error">
                    <span>⚠️</span> {fpError}
                  </div>
                )}
                {fpSuccess && (
                  <div className="otp-msg otp-msg-success">
                    <span>✅</span> {fpSuccess}
                  </div>
                )}

                {/* Bước 1: Nhập email */}
                {otpStep === 1 && (
                  <form onSubmit={handleSendOtp} className="otp-form">
                    <div className="otp-header">
                      <div className="otp-icon">📧</div>
                      <h3>Nhập địa chỉ Email</h3>
                      <p>Nhập email đã đăng ký trong hệ thống để nhận mã xác thực.</p>
                    </div>
                    <div className="form-group">
                      <label htmlFor="fp-email">Địa chỉ Email</label>
                      <input
                        id="fp-email"
                        type="email"
                        className="form-input"
                        placeholder="example@gmail.com"
                        value={fpEmail}
                        onChange={e => setFpEmail(e.target.value)}
                        required
                        autoFocus
                      />
                    </div>
                    <button
                      type="submit"
                      className="btn btn-primary btn-block"
                      disabled={fpLoading}
                    >
                      {fpLoading ? (
                        <span className="otp-loading">⏳ Đang gửi mã OTP...</span>
                      ) : (
                        '📨 Gửi mã OTP'
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-block"
                      onClick={closeForgotPwd}
                      style={{ marginTop: '8px' }}
                    >
                      ← Quay lại đăng nhập
                    </button>
                  </form>
                )}

                {/* Bước 2: Nhập mã OTP */}
                {otpStep === 2 && (
                  <form onSubmit={handleVerifyOtp} className="otp-form">
                    <div className="otp-header">
                      <div className="otp-icon">🔢</div>
                      <h3>Nhập mã OTP</h3>
                      <p>
                        Mã xác thực 6 số đã được gửi đến<br />
                        <strong>{fpEmail}</strong>
                      </p>
                    </div>
                    <div className="form-group">
                      <label htmlFor="fp-otp">Mã OTP (6 số)</label>
                      <input
                        id="fp-otp"
                        type="text"
                        inputMode="numeric"
                        className="form-input otp-input-field"
                        placeholder="• • • • • •"
                        maxLength={6}
                        value={fpOtp}
                        onChange={e => setFpOtp(e.target.value.replace(/\D/g, ''))}
                        required
                        autoFocus
                      />
                      <p className="otp-hint">⏱ Mã có hiệu lực trong 5 phút</p>
                    </div>
                    <button
                      type="submit"
                      className="btn btn-primary btn-block"
                      disabled={fpLoading || fpOtp.length !== 6}
                    >
                      {fpLoading ? (
                        <span className="otp-loading">⏳ Đang xác thực...</span>
                      ) : (
                        '✅ Xác nhận mã OTP'
                      )}
                    </button>
                    <div className="otp-resend">
                      Chưa nhận được mã?{' '}
                      <button
                        type="button"
                        className="link-btn"
                        onClick={handleResendOtp}
                        disabled={fpCountdown > 0 || fpLoading}
                      >
                        {fpCountdown > 0 ? `Gửi lại sau ${fpCountdown}s` : 'Gửi lại OTP'}
                      </button>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-block"
                      onClick={() => { setOtpStep(1); setFpOtp(''); setFpError(''); setFpSuccess(''); }}
                      style={{ marginTop: '8px' }}
                    >
                      ← Đổi email khác
                    </button>
                  </form>
                )}

                {/* Bước 3: Đặt mật khẩu mới */}
                {otpStep === 3 && (
                  <form onSubmit={handleResetPassword} className="otp-form">
                    <div className="otp-header">
                      <div className="otp-icon">🔒</div>
                      <h3>Đặt mật khẩu mới</h3>
                      <p>Tạo mật khẩu mới cho tài khoản của bạn.</p>
                    </div>
                    <div className="form-group">
                      <label htmlFor="fp-newpwd">Mật khẩu mới</label>
                      <div className="pwd-input-wrap">
                        <input
                          id="fp-newpwd"
                          type={showFpPwd ? 'text' : 'password'}
                          className="form-input"
                          placeholder="Ít nhất 6 ký tự"
                          value={fpNewPwd}
                          onChange={e => setFpNewPwd(e.target.value)}
                          required
                          autoFocus
                          minLength={6}
                        />
                        <button
                          type="button"
                          className="pwd-toggle-btn"
                          onClick={() => setShowFpPwd(v => !v)}
                          tabIndex={-1}
                        >
                          {showFpPwd ? '🙈' : '👁️'}
                        </button>
                      </div>
                    </div>
                    <div className="form-group">
                      <label htmlFor="fp-confirmpwd">Xác nhận mật khẩu</label>
                      <div className="pwd-input-wrap">
                        <input
                          id="fp-confirmpwd"
                          type={showFpPwd ? 'text' : 'password'}
                          className="form-input"
                          placeholder="Nhập lại mật khẩu"
                          value={fpConfirmPwd}
                          onChange={e => setFpConfirmPwd(e.target.value)}
                          required
                          minLength={6}
                        />
                      </div>
                      {fpNewPwd && fpConfirmPwd && fpNewPwd !== fpConfirmPwd && (
                        <p className="pwd-mismatch">⚠️ Mật khẩu không khớp</p>
                      )}
                      {fpNewPwd && fpConfirmPwd && fpNewPwd === fpConfirmPwd && fpNewPwd.length >= 6 && (
                        <p className="pwd-match">✅ Mật khẩu khớp</p>
                      )}
                    </div>
                    <button
                      type="submit"
                      className="btn btn-primary btn-block"
                      disabled={fpLoading || fpNewPwd.length < 6 || fpNewPwd !== fpConfirmPwd}
                    >
                      {fpLoading ? (
                        <span className="otp-loading">⏳ Đang cập nhật...</span>
                      ) : (
                        '🔐 Đặt lại mật khẩu'
                      )}
                    </button>
                  </form>
                )}
              </div>
            ) : (
              /* ======== LOGIN FORM ======== */
              <>
                <div className="admin-login-icon"><LockIcon size={24} /></div>
                <h2>Đăng nhập Quản trị</h2>
                <p>Nhập thông tin tài khoản cán bộ để truy cập hệ thống quản lý</p>

                {sessionNotice && <div className="alert alert-warning" style={{ marginBottom: '12px' }}>{sessionNotice}</div>}
                {loginError && <div className="alert alert-error">{loginError}</div>}

                <form onSubmit={handleLogin}>
                  <div className="form-group">
                    <label htmlFor="login-username">Tên đăng nhập</label>
                    <input id="login-username" type="text" className="form-input"
                      placeholder="Nhập tên đăng nhập" value={usernameInput}
                      onChange={e => setUsernameInput(e.target.value)} required />
                  </div>
                  <div className="form-group">
                    <label htmlFor="login-password">Mật khẩu</label>
                    <input id="login-password" type="password" className="form-input"
                      placeholder="Nhập mật khẩu" value={passwordInput}
                      onChange={e => setPasswordInput(e.target.value)} required />
                  </div>
                  <button type="submit" className="btn btn-primary btn-block mt-2">Đăng nhập</button>
                  {googleAuthStatus.enabled && googleAuthStatus.configured && (
                    <>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          margin: '14px 0',
                          color: 'var(--color-text-muted)',
                          fontSize: 'var(--text-xs)',
                        }}
                      >
                        <span style={{ flex: 1, height: '1px', background: 'var(--color-border)' }} />
                        <span>hoặc</span>
                        <span style={{ flex: 1, height: '1px', background: 'var(--color-border)' }} />
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-block"
                        disabled={googleLoginLoading}
                        onClick={() => {
                          setGoogleLoginLoading(true);
                          window.location.href = '/api/auth/google';
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '10px',
                          fontWeight: 600,
                        }}
                      >
                        <GoogleIcon size={18} />
                        <span>{googleLoginLoading ? 'Đang xác thực Google...' : 'Đăng nhập bằng Google'}</span>
                      </button>
                    </>
                  )}
                  <div className="forgot-pwd-link">
                    <button type="button" onClick={openForgotPwd} className="link-btn">
                      Quên mật khẩu?
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      </>
    );
  }

  const openLinkedApplicant = (applicantId, targetTab = 'processes', hoTen = '', chiBoDangBo = '') => {
    const resolvedTab = isThanhVien && targetTab === 'processes' ? 'applicants' : targetTab;
    changeTab(resolvedTab);
    setNotificationFocus({
      applicantId: applicantId || '',
      hoTen: hoTen || '',
      chiBoDangBo: chiBoDangBo || '',
      targetTab: resolvedTab,
      nonce: Date.now(),
    });
  };

  // ====== ADMIN DASHBOARD ======
  const isConfigActive =
    activeTab === 'email' ||
    activeTab === 'drive' ||
    activeTab === 'backup' ||
    activeTab === 'google' ||
    activeTab === 'gemini' ||
    activeTab === 'health';

  const pendingApprovalCount = (applicants || []).filter((a) => a.trangThaiDuyet === 'cho_duyet').length;
  const memberRejectedCount = isThanhVien
    ? (applicants || []).filter((a) => a.trangThaiDuyet === 'tu_choi').length
    : 0;
  const memberApprovedCount = isThanhVien
    ? (applicants || []).filter((a) => a.trangThaiDuyet === 'da_duyet' && isRecentOutcomeDate(a, 14)).length
    : 0;
  const applicantsMenuBadge = isThanhVien
    ? memberRejectedCount + memberApprovedCount
    : pendingApprovalCount;
  const applicantsMenuTone = isThanhVien
    ? (memberRejectedCount > 0 ? 'danger' : 'success')
    : 'danger';
  const applicantsMenuTitle = isThanhVien
    ? `${memberRejectedCount} hồ sơ bị từ chối · ${memberApprovedCount} mới được phê duyệt`
    : `${pendingApprovalCount} hồ sơ đang chờ phê duyệt`;

  const processesMenuBadge = !isThanhVien
    ? (notifCounts.pendingStepRequests || 0) + (notifCounts.slaOverdue || 0)
    : 0;
  const processesMenuTone = (notifCounts.slaOverdue || 0) > 0 ? 'danger' : 'warning';
  const processesMenuTitle = `${notifCounts.pendingStepRequests || 0} đề xuất chuyển bước chờ duyệt · ${notifCounts.slaOverdue || 0} hồ sơ quá hạn SLA`;

  const primaryMenuItems = [
    { id: 'dashboard', icon: <ChartBarIcon size={16} />, label: 'Tổng quan', show: true },
    {
      id: 'applicants',
      icon: <UsersIcon size={16} />,
      label: 'Danh sách Quần chúng',
      show: true,
      badge: applicantsMenuBadge,
      badgeTone: applicantsMenuTone,
      badgeTitle: applicantsMenuTitle,
    },
    {
      id: 'processes',
      icon: <WorkflowIcon size={16} />,
      label: 'Tiến độ hồ sơ',
      show: !isThanhVien,
      badge: processesMenuBadge,
      badgeTone: processesMenuTone,
      badgeTitle: processesMenuTitle,
    },
    { id: 'batch-review', icon: <CheckSquareIcon size={16} />, label: 'Phiên họp Xét duyệt', show: !isThanhVien },
    { id: 'quotas', icon: <TargetIcon size={16} />, label: 'Chỉ tiêu năm', show: true },
    { id: 'report', icon: <FileReportIcon size={16} />, label: 'Báo cáo - Thống kê', show: true },
  ].filter(item => item.show);

  const notificationMenuItems = userIsAdmin
    ? [
        { id: 'alerts', icon: <BellIcon size={16} />, label: 'Lịch Nhắc hạn & Telegram' },
        { id: 'zalo', icon: <MessageSquareIcon size={16} />, label: 'BOT Zalo 2 chiều' },
        { id: 'notification-logs', icon: <ScrollTextIcon size={16} />, label: 'Nhật ký Gửi tin' },
      ]
    : [];

  const managementMenuItems = userIsAdmin
    ? [
        { id: 'danhmuc', icon: <FolderIcon size={16} />, label: 'Danh mục' },
        { id: 'users', icon: <UserIcon size={16} />, label: 'Thành viên' },
      ]
    : [];

  const configSubItems = userIsAdmin
    ? [
        { id: 'email', icon: <MailIcon size={15} />, label: 'Cấu hình Email' },
        { id: 'drive', icon: <CloudIcon size={15} />, label: 'Lưu trữ (Drive)' },
        { id: 'backup', icon: <DatabaseIcon size={15} />, label: 'Sao lưu định kỳ' },
        { id: 'google', icon: <KeyIcon size={15} />, label: 'Đăng nhập Google' },
        { id: 'gemini', icon: <SparklesIcon size={15} />, label: 'Trợ lý Gemini AI' },
        { id: 'health', icon: <ShieldIcon size={15} />, label: 'Sức khỏe & Bảo mật' },
      ]
    : [];

  const activePageMeta = {
    dashboard: { icon: <ChartBarIcon size={17} />, title: 'Tổng quan', group: 'Nghiệp vụ' },
    applicants: { icon: <UsersIcon size={17} />, title: 'Danh sách Quần chúng', group: 'Nghiệp vụ' },
    processes: { icon: <WorkflowIcon size={17} />, title: 'Tiến độ hồ sơ', group: 'Nghiệp vụ' },
    'batch-review': { icon: <CheckSquareIcon size={17} />, title: 'Phiên họp Xét duyệt (05-HD/VPTW)', group: 'Nghiệp vụ' },
    quotas: { icon: <TargetIcon size={17} />, title: 'Chỉ tiêu Kết nạp Đảng theo năm', group: 'Nghiệp vụ' },
    report: { icon: <FileReportIcon size={17} />, title: 'Báo cáo - Thống kê', group: 'Nghiệp vụ' },
    alerts: { icon: <BellIcon size={17} />, title: 'Lịch Nhắc hạn & Telegram', group: 'Thông báo' },
    zalo: { icon: <MessageSquareIcon size={17} />, title: 'BOT Zalo 2 chiều & Liên kết SĐT', group: 'Thông báo' },
    'notification-logs': { icon: <ScrollTextIcon size={17} />, title: 'Nhật ký Gửi tin (Email / Zalo / Telegram)', group: 'Thông báo' },
    danhmuc: { icon: <FolderIcon size={17} />, title: 'Danh mục', group: 'Quản trị' },
    users: { icon: <UserIcon size={17} />, title: 'Thành viên', group: 'Quản trị' },
    email: { icon: <MailIcon size={17} />, title: 'Cấu hình Email', group: 'Cấu hình' },
    drive: { icon: <CloudIcon size={17} />, title: 'Lưu trữ (Google Drive)', group: 'Cấu hình' },
    backup: { icon: <DatabaseIcon size={17} />, title: 'Sao lưu định kỳ (Google Drive)', group: 'Cấu hình' },
    google: { icon: <KeyIcon size={17} />, title: 'Đăng nhập bằng Google (OAuth 2.0)', group: 'Cấu hình' },
    gemini: { icon: <SparklesIcon size={17} />, title: 'Cấu hình Trợ lý Gemini AI', group: 'Cấu hình' },
    health: { icon: <ShieldIcon size={17} />, title: 'Sức khỏe Hệ thống & Bảo mật', group: 'Cấu hình' },
  }[activeTab] || { icon: <ChartBarIcon size={17} />, title: 'Tổng quan', group: 'Nghiệp vụ' };

  return (
    <>
      <header className="header">
        <div className="header-inner">
          <div className="header-left-group">
            <button
              type="button"
              className="sidebar-mobile-toggle"
              onClick={() => setMobileMenuOpen(v => !v)}
              aria-label="Mở menu"
              title="Mở menu điều hướng"
            >
              {mobileMenuOpen ? '✕' : '☰'}
            </button>
            <Link href="/" className="header-logo">
              <Image src="/logo.png" alt="Logo" width={40} height={40} className="header-logo-img" style={{ objectFit: 'contain' }} priority />
              <div className="header-logo-text">XÂY DỰNG <span>ĐẢNG</span></div>
            </Link>
          </div>
          <nav className="header-nav">
            <Link href="/" className="header-nav-link">
              <SearchIcon size={15} />
              <span className="header-nav-text">Tra cứu</span>
            </Link>
            <Link href="/admin" className="header-nav-link active">
              <LockIcon size={15} />
              <span className="header-nav-text">Quản trị</span>
            </Link>
            <NotificationBell
              refreshTrigger={dataVersion}
              onNavigateTab={(tab, item) => {
                const resolvedTab = isThanhVien && tab === 'processes' ? 'applicants' : tab;
                changeTab(resolvedTab);
                if (item) {
                  setNotificationFocus({
                    ...item,
                    targetTab: resolvedTab,
                    nonce: Date.now(),
                  });
                }
              }}
            />
            <ThemeToggle />
            <div 
              className="user-session-badge" 
              onClick={openProfile} 
              style={{ cursor: 'pointer' }}
              title="Cập nhật thông tin cá nhân"
            >
              <div className={`user-avatar user-avatar-${currentUser.role}`} style={{ overflow: 'hidden' }}>
                {currentUser.avatar ? (
                  <img src={`/api/drive/image/${currentUser.avatar}`} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  (currentUser.hoTen || currentUser.username || 'U').charAt(0).toUpperCase()
                )}
              </div>
              <div className="user-session-info">
                <span className="user-session-name">{currentUser.hoTen || currentUser.username}</span>
                <span className={`role-badge-sm role-${currentUser.role}`}>
                  {userIsAdmin ? <ShieldIcon size={11} /> : <UserIcon size={11} />} {ROLE_LABELS[currentUser.role]}
                </span>
              </div>
            </div>
            <button onClick={() => handleLogout('manual')} className="btn btn-sm btn-secondary header-logout-btn" title="Đăng xuất">
              <LogOutIcon size={15} />
            </button>
          </nav>
        </div>
      </header>

      <div className={`admin-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
        {/* Mobile Backdrop */}
        {mobileMenuOpen && (
          <div className="admin-sidebar-backdrop" onClick={() => setMobileMenuOpen(false)} />
        )}

        {/* Sidebar Navigation */}
        <aside className={`admin-sidebar ${mobileMenuOpen ? 'mobile-open' : ''}`} aria-label="Menu quản trị">
          <div className="sidebar-header">
            {!sidebarCollapsed && <span className="sidebar-header-title">ĐIỀU HƯỚNG</span>}
            <button
              type="button"
              className="sidebar-collapse-btn"
              onClick={() => setSidebarCollapsed(v => !v)}
              title={sidebarCollapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
            >
              {sidebarCollapsed ? '»' : '«'}
            </button>
          </div>

          <nav className="sidebar-nav">
            {/* Nhóm Nghiệp vụ */}
            <div className="sidebar-group">
              {!sidebarCollapsed && <div className="sidebar-group-label">Nghiệp vụ & Theo dõi</div>}
              {primaryMenuItems.map(item => (
                <button
                  key={item.id}
                  type="button"
                  id={`tab-${item.id}`}
                  className={`sidebar-item ${activeTab === item.id ? 'active' : ''}`}
                  onClick={() => changeTab(item.id)}
                  title={sidebarCollapsed ? (item.badge > 0 ? `${item.label} (${item.badgeTitle})` : item.label) : (item.badge > 0 ? item.badgeTitle : undefined)}
                >
                  <span className="sidebar-item-icon">{item.icon}</span>
                  {!sidebarCollapsed && <span className="sidebar-item-label">{item.label}</span>}
                  {item.badge > 0 && !sidebarCollapsed && (
                    <span className={`sidebar-badge sidebar-badge-${item.badgeTone || 'danger'}`}>
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                  {item.badge > 0 && sidebarCollapsed && (
                    <span className={`sidebar-badge-dot sidebar-badge-${item.badgeTone || 'danger'}`}>
                      {item.badge > 9 ? '9+' : item.badge}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Nhóm Thông báo & Tự động hóa */}
            {userIsAdmin && (
              <div className="sidebar-group">
                {!sidebarCollapsed && <div className="sidebar-group-label">Thông báo &amp; BOT</div>}
                {notificationMenuItems.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    id={`tab-${item.id}`}
                    className={`sidebar-item ${activeTab === item.id ? 'active' : ''}`}
                    onClick={() => changeTab(item.id)}
                    title={sidebarCollapsed ? item.label : undefined}
                  >
                    <span className="sidebar-item-icon">{item.icon}</span>
                    {!sidebarCollapsed && <span className="sidebar-item-label">{item.label}</span>}
                  </button>
                ))}
              </div>
            )}

            {/* Nhóm Quản trị & Cấu hình */}
            {userIsAdmin && (
              <div className="sidebar-group">
                {!sidebarCollapsed && <div className="sidebar-group-label">Quản trị hệ thống</div>}
                {managementMenuItems.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    id={`tab-${item.id}`}
                    className={`sidebar-item ${activeTab === item.id ? 'active' : ''}`}
                    onClick={() => changeTab(item.id)}
                    title={sidebarCollapsed ? item.label : undefined}
                  >
                    <span className="sidebar-item-icon">{item.icon}</span>
                    {!sidebarCollapsed && <span className="sidebar-item-label">{item.label}</span>}
                  </button>
                ))}

                {/* Menu Cấu hình (chứa Email & Google Drive) */}
                <div className="sidebar-submenu-wrap">
                  <button
                    type="button"
                    id="menu-config"
                    className={`sidebar-item sidebar-parent ${isConfigActive ? 'active-parent' : ''}`}
                    onClick={() => {
                      if (sidebarCollapsed) {
                        setSidebarCollapsed(false);
                        setConfigMenuOpen(true);
                      } else {
                        setConfigMenuOpen(v => !v);
                      }
                    }}
                    title={sidebarCollapsed ? 'Cấu hình' : undefined}
                    aria-expanded={configMenuOpen}
                  >
                    <span className="sidebar-item-icon"><SlidersIcon size={16} /></span>
                    {!sidebarCollapsed && (
                      <>
                        <span className="sidebar-item-label">Cấu hình</span>
                        <span className={`sidebar-chevron ${configMenuOpen ? 'open' : ''}`}>▾</span>
                      </>
                    )}
                  </button>

                  {!sidebarCollapsed && configMenuOpen && (
                    <div className="sidebar-submenu">
                      {configSubItems.map(sub => (
                        <button
                          key={sub.id}
                          type="button"
                          id={`tab-${sub.id}`}
                          className={`sidebar-subitem ${activeTab === sub.id ? 'active' : ''}`}
                          onClick={() => changeTab(sub.id)}
                        >
                          <span className="sidebar-item-icon">{sub.icon}</span>
                          <span className="sidebar-item-label">{sub.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </nav>
        </aside>

        {/* Main Content */}
        <main className="admin-main">
          <div className="admin-page-topbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div className="admin-page-breadcrumb">
              <span className="admin-breadcrumb-group">{activePageMeta.group}</span>
              <span className="admin-breadcrumb-sep">/</span>
              <span className="admin-breadcrumb-current" style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                {activePageMeta.icon}
                <span>{activePageMeta.title}</span>
              </span>
            </div>
            {['dashboard', 'applicants', 'processes', 'batch-review', 'quotas', 'report'].includes(activeTab) && (
              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', alignItems: 'center' }} title="Lọc phạm vi hồ sơ theo năm / lưu trữ">
                {[
                  { value: 'all', label: '📦 Tất cả năm' },
                  { value: 'exclude', label: '📂 Đang mở / Năm nay' },
                  { value: 'only', label: '🗄️ Lưu trữ năm trước' },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className={`btn btn-xs ${archiveScope === opt.value ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setArchiveScope(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Alert */}
          {alert && (
            <div className={`alert alert-${alert.type}`}>
              {alert.type === 'success' ? '✅' : '❌'} {alert.message}
            </div>
          )}

          {/* Tab content */}
        {activeTab === 'dashboard' && (
          <DashboardTab
            applicants={applicants}
            stats={stats}
            chiBoList={chiBoList}
            processTemplates={processTemplates}
            currentUser={currentUser}
            onNavigateTab={changeTab}
            onOpenApplicant={openLinkedApplicant}
          />
        )}
        {activeTab === 'batch-review' && !isThanhVien && (
          <BatchReviewTab
            applicants={applicants}
            processTemplates={processTemplates}
            currentUser={currentUser}
            onAlert={setAlert}
            onReload={loadData}
            onOpenApplicant={openLinkedApplicant}
            onNavigateTab={changeTab}
          />
        )}
        {activeTab === 'quotas' && (
          <QuotasTab
            chiBoList={chiBoList}
            applicants={applicants}
            currentUser={currentUser}
            onAlert={setAlert}
            onNavigateTab={changeTab}
            onOpenChiBoApplicants={(chiBoName) => openLinkedApplicant('', 'applicants', '', chiBoName)}
          />
        )}
        {activeTab === 'report' && (
          <ReportTab
            applicants={applicants}
            chiBoList={chiBoList}
            processTemplates={processTemplates}
            currentUser={currentUser}
            onNavigateTab={changeTab}
          />
        )}
        {activeTab === 'applicants' && (
          <ApplicantTab
            applicants={applicants}
            chiBoList={chiBoList}
            processTemplates={processTemplates}
            userIsAdmin={userIsAdmin}
            currentUser={currentUser}
            onAlert={setAlert}
            onReload={loadData}
            notificationFocus={notificationFocus}
            onClearNotificationFocus={() => setNotificationFocus(null)}
          />
        )}
        {activeTab === 'processes' && (
          <ProcessesTab
            applicants={applicants}
            chiBoList={chiBoList}
            processTemplates={processTemplates}
            userIsAdmin={userIsAdmin}
            currentUser={currentUser}
            onAlert={setAlert}
            onReload={loadData}
            notificationFocus={notificationFocus}
            onClearNotificationFocus={() => setNotificationFocus(null)}
          />
        )}
        {activeTab === 'danhmuc' && userIsAdmin && (
          <DanhMucTab
            onAlert={setAlert}
            onReload={loadData}
            onChiBoChanged={loadData}
            currentUser={currentUser}
            chiBoList={chiBoList}
            onOpenChiBoApplicants={(chiBoName) => openLinkedApplicant('', 'applicants', '', chiBoName)}
          />
        )}
        {activeTab === 'users' && userIsAdmin && (
          <UserManagementTab
            onAlert={setAlert}
            currentUser={currentUser}
            chiBoList={chiBoList}
            onNavigateTab={changeTab}
          />
        )}
        {activeTab === 'email' && userIsAdmin && (
          <EmailTemplateTab onAlert={setAlert} currentUser={currentUser} />
        )}
        {activeTab === 'drive' && userIsAdmin && (
          <DriveTab onAlert={setAlert} currentUser={currentUser} />
        )}
        {activeTab === 'backup' && userIsAdmin && (
          <BackupTab
            onAlert={setAlert}
            onGoToDrive={() => changeTab('drive')}
            onReload={loadData}
            currentUser={currentUser}
          />
        )}
        {activeTab === 'alerts' && userIsAdmin && (
          <AlertConfigTab onAlert={setAlert} onNavigateTab={changeTab} />
        )}
        {activeTab === 'zalo' && userIsAdmin && (
          <ZaloBotTab onAlert={setAlert} onNavigateTab={changeTab} />
        )}
        {activeTab === 'notification-logs' && userIsAdmin && (
          <NotificationLogsTab
            onAlert={setAlert}
            onNavigateTab={changeTab}
            onOpenApplicant={openLinkedApplicant}
          />
        )}
        {activeTab === 'google' && userIsAdmin && (
          <GoogleAuthTab onAlert={setAlert} currentUser={currentUser} />
        )}
        {activeTab === 'gemini' && userIsAdmin && (
          <GeminiAiTab onAlert={setAlert} currentUser={currentUser} />
        )}
        {activeTab === 'health' && userIsAdmin && (
          <SystemHealthTab onAlert={setAlert} onNavigateTab={changeTab} />
        )}

        {/* ====== PROFILE MODAL ====== */}
        {showProfile && (
          <div className="modal-overlay">
            <div className="modal" onClick={e => e.stopPropagation()}>
              <div className="modal-header">
                <h3>Thông tin cá nhân</h3>
                <button className="modal-close" onClick={() => setShowProfile(false)}>✕</button>
              </div>
              <form onSubmit={handleUpdateProfile}>
                <div className="modal-body">
                  <div className="form-group" style={{ textAlign: 'center' }}>
                    <label>Ảnh đại diện</label>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                      <div className="user-avatar" style={{ width: '80px', height: '80px', fontSize: '32px', overflow: 'hidden', background: 'var(--color-bg-secondary)' }}>
                        {avatarPreview ? (
                          <img src={avatarPreview} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : profileForm.avatar ? (
                          <img src={`/api/drive/image/${profileForm.avatar}`} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          (currentUser.hoTen || currentUser.username || 'U').charAt(0).toUpperCase()
                        )}
                      </div>
                      <input type="file" accept="image/*" onChange={handleAvatarChange} style={{ fontSize: '12px' }} />
                    </div>
                  </div>
                  <div className="form-group">
                    <label>Tên đăng nhập</label>
                    <input type="text" className="form-input" disabled value={currentUser.username} />
                  </div>
                  <div className="form-group">
                    <label>Vai trò</label>
                    <input type="text" className="form-input" disabled value={ROLE_LABELS[currentUser.role]} />
                  </div>
                  {isThanhVien && (
                    <div className="form-group">
                      <label>Chi bộ / Đảng bộ</label>
                      <input type="text" className="form-input" disabled value={currentUser.chiBoDangBo} />
                    </div>
                  )}
                  <div className="form-group">
                    <label>Họ tên *</label>
                    <input type="text" className="form-input" required 
                      value={profileForm.hoTen} 
                      onChange={e => setProfileForm({ ...profileForm, hoTen: e.target.value })} 
                    />
                  </div>
                  <div className="form-group">
                    <label>Email liên hệ</label>
                    <input type="email" className="form-input" 
                      value={profileForm.email} 
                      onChange={e => setProfileForm({ ...profileForm, email: e.target.value })} 
                      placeholder="Dùng để nhận thông báo"
                    />
                  </div>
                  <div className="form-group">
                    <label>Số điện thoại</label>
                    <input type="tel" className="form-input" 
                      value={profileForm.soDienThoai} 
                      onChange={e => setProfileForm({ ...profileForm, soDienThoai: e.target.value })} 
                      placeholder="0901234567"
                    />
                    <div style={{ fontSize: '11px', marginTop: '5px', color: currentUser.zaloChatId ? 'var(--color-success)' : 'var(--color-text-muted)' }}>
                      {currentUser.zaloChatId
                        ? `💬 Bot Zalo: Đã liên kết nhận thông báo (Chat ID: ${currentUser.zaloChatId})`
                        : `💬 Bot Zalo: Chưa liên kết — Lưu SĐT rồi nhắn chính SĐT này cho Bot Zalo để tự nhận thông báo.`}
                    </div>
                  </div>
                  <div className="form-group">
                    <label>Đổi mật khẩu mới (Bỏ trống nếu không đổi)</label>
                    <input type="password" className="form-input" 
                      value={profileForm.password} 
                      onChange={e => setProfileForm({ ...profileForm, password: e.target.value })} 
                      placeholder="Nhập mật khẩu mới..."
                    />
                  </div>
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-secondary" onClick={() => setShowProfile(false)}>Hủy</button>
                  <button type="submit" className="btn btn-primary" disabled={profileLoading}>
                    {profileLoading ? 'Đang lưu...' : 'Lưu thay đổi'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Footer */}
        <footer style={{ textAlign: 'center', marginTop: '3rem', padding: '1.5rem 0', borderTop: '1px solid var(--color-border)', color: 'var(--color-text-muted)', fontSize: 'var(--text-xs)' }}>
          © {getVNYear()} Xây dựng Đảng — Đảng bộ Phường Chánh Hưng. Phát triển bởi <a href="https://rongcon.net" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-accent)' }}>Rồng Con HG</a>
        </footer>
        </main>
      </div>
      <IdleSessionGuard
        currentUser={currentUser}
        onIdleLogout={() => handleLogout('idle_timeout')}
        onExternalLogout={(reason) => handleLogout(reason || 'manual')}
      />
      <AiChatWidget currentUser={currentUser} />
    </>
  );
}