// =============================================
// API Client — All database operations via API routes
// Replaces localStorage-based store.js, userStore.js, emailTemplateStore.js
// =============================================

const API = '/api/db';

// ---- Actor headers helper ----
export function getActorHeaders() {
  if (typeof window === 'undefined') return {};
  const user = getCurrentUser();
  const headers = {};
  if (user?.id) headers['X-Actor-Id'] = String(user.id);
  if (user?.hoTen || user?.username) {
    headers['X-Actor-Name'] = encodeURIComponent(user.hoTen || user.username);
  }
  if (user?.role) headers['X-Actor-Role'] = String(user.role);
  if (user?.chiBoDangBo) {
    headers['X-Actor-ChiBo'] = encodeURIComponent(user.chiBoDangBo);
  }
  return headers;
}

// ---- Generic fetch helper ----
async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...getActorHeaders(),
      ...(options.headers || {}),
    },
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || 'Lỗi không xác định');
    if (data.errorCode) err.errorCode = data.errorCode;
    if (data.attempts) err.attempts = data.attempts;
    throw err;
  }
  return data;
}

// =============================================
// APPLICANTS
// =============================================
export async function fetchApplicants(chiBoDangBo) {
  const url = chiBoDangBo ? `${API}/applicants?chiBoDangBo=${encodeURIComponent(chiBoDangBo)}` : `${API}/applicants`;
  return apiFetch(url);
}

export async function fetchApplicant(id) {
  return apiFetch(`${API}/applicants/${id}`);
}

export async function createApplicant(data) {
  return apiFetch(`${API}/applicants`, { method: 'POST', body: JSON.stringify(data) });
}

export async function updateApplicantAPI(id, data) {
  return apiFetch(`${API}/applicants/${id}`, { method: 'PUT', body: JSON.stringify(data) });
}

export async function deleteApplicantAPI(id, { permanent = false } = {}) {
  const qs = permanent ? '?permanent=true' : '';
  return apiFetch(`${API}/applicants/${id}${qs}`, { method: 'DELETE' });
}

export async function fetchDeletedApplicants() {
  return apiFetch(`${API}/applicants?deletedOnly=1`);
}

export async function restoreApplicantAPI(id) {
  return apiFetch(`${API}/applicants/${id}`, { method: 'PATCH' });
}

export async function bulkDeleteApplicantsAPI(ids) {
  return apiFetch(`${API}/applicants/bulk`, {
    method: 'POST',
    body: JSON.stringify({ action: 'delete', ids }),
  });
}

export async function bulkRestoreApplicantsAPI(ids) {
  return apiFetch(`${API}/applicants/bulk`, {
    method: 'POST',
    body: JSON.stringify({ action: 'restore', ids }),
  });
}

export async function bulkPurgeApplicantsAPI(ids) {
  return apiFetch(`${API}/applicants/bulk`, {
    method: 'POST',
    body: JSON.stringify({ action: 'purge', ids }),
  });
}

export async function bulkUpdateStepAPI(ids, soThuTu, trangThai, ghiChu = '', lyDoTuChoi = '') {
  return apiFetch(`${API}/applicants/bulk`, {
    method: 'POST',
    body: JSON.stringify({ action: 'update_step', ids, soThuTu, trangThai, ghiChu, lyDoTuChoi }),
  });
}

export async function updateProcessStepAPI(id, soThuTu, trangThai, ghiChu = '', nguoiCapNhat = '', lyDoTuChoi = '') {
  return apiFetch(`${API}/applicants/${id}/process`, {
    method: 'PUT',
    body: JSON.stringify({ soThuTu, trangThai, ghiChu, nguoiCapNhat, lyDoTuChoi }),
  });
}

export async function searchApplicantsAPI(query = '', chiBo = '') {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (chiBo) params.set('chiBo', chiBo);
  return apiFetch(`${API}/applicants/search?${params}`);
}

export async function fetchStats(filters = {}, options = {}) {
  const params = new URLSearchParams();
  if (filters.chiBo) params.set('chiBo', filters.chiBo);
  if (filters.statuses?.length) params.set('statuses', filters.statuses.join(','));
  if (filters.step) params.set('step', String(filters.step));
  if (filters.hocNhanThuc) params.set('hocNhanThuc', filters.hocNhanThuc);
  if (filters.hanNhanThuc) params.set('hanNhanThuc', filters.hanNhanThuc);
  if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) params.set('dateTo', filters.dateTo);
  const qs = params.toString();
  return apiFetch(qs ? `${API}/applicants/stats?${qs}` : `${API}/applicants/stats`, {
    cache: 'no-store',
    ...(options.signal ? { signal: options.signal } : {}),
  });
}

// =============================================
// USERS
// =============================================
export async function fetchUsers() {
  return apiFetch(`${API}/users`);
}

export async function fetchUser(id) {
  return apiFetch(`${API}/users/${id}`);
}

export async function createUser(data) {
  return apiFetch(`${API}/users`, { method: 'POST', body: JSON.stringify(data) });
}

export async function updateUserAPI(id, data) {
  return apiFetch(`${API}/users/${id}`, { method: 'PUT', body: JSON.stringify(data) });
}

export async function deleteUserAPI(id) {
  return apiFetch(`${API}/users/${id}`, { method: 'DELETE' });
}

export async function loginAPI(username, password) {
  return apiFetch(`${API}/users/login`, { method: 'POST', body: JSON.stringify({ username, password }) });
}

// =============================================
// CHI BỘ
// =============================================
export async function fetchChiBoList() {
  return apiFetch(`${API}/chibo`);
}

export async function createChiBo(data) {
  return apiFetch(`${API}/chibo`, { method: 'POST', body: JSON.stringify(data) });
}

export async function updateChiBoAPI(oldTen, data) {
  return apiFetch(`${API}/chibo`, { method: 'PUT', body: JSON.stringify({ oldTen, data }) });
}

export async function deleteChiBoAPI(ten, transferToTen = '') {
  return apiFetch(`${API}/chibo`, {
    method: 'DELETE',
    body: JSON.stringify({ ten, transferToTen }),
  });
}

export async function bulkDeleteChiBoAPI(tens = [], transferToTen = '') {
  return apiFetch(`${API}/chibo`, {
    method: 'DELETE',
    body: JSON.stringify({ tens, transferToTen }),
  });
}

// =============================================
// PROCESS TEMPLATES
// =============================================
export async function fetchProcessTemplates() {
  return apiFetch(`${API}/process-templates`);
}

export async function createProcessTemplate(tenQuyTrinh, slaDays = 0) {
  return apiFetch(`${API}/process-templates`, {
    method: 'POST',
    body: JSON.stringify({ tenQuyTrinh, slaDays: Number(slaDays || 0) }),
  });
}

export async function renameProcessTemplate(soThuTu, tenQuyTrinh, slaDays) {
  return apiFetch(`${API}/process-templates`, {
    method: 'PUT',
    body: JSON.stringify({ soThuTu, tenQuyTrinh, slaDays, action: 'rename' }),
  });
}

export async function updateProcessTemplateSlaAPI(soThuTu, slaDays) {
  return apiFetch(`${API}/process-templates`, {
    method: 'PUT',
    body: JSON.stringify({ soThuTu, slaDays: Number(slaDays || 0), action: 'set_sla' }),
  });
}

export async function moveProcessTemplate(soThuTu, direction) {
  return apiFetch(`${API}/process-templates`, {
    method: 'PUT', body: JSON.stringify({ soThuTu, direction, action: 'move' }),
  });
}

export async function updateProcessTemplatesOrder(orderedTemplates) {
  return apiFetch(`${API}/process-templates`, {
    method: 'PUT', body: JSON.stringify({ orderedTemplates, action: 'reorder' }),
  });
}

export async function deleteProcessTemplate(soThuTu) {
  return apiFetch(`${API}/process-templates`, { method: 'DELETE', body: JSON.stringify({ soThuTu }) });
}

export async function syncProcessTemplatesWithApplicants() {
  return apiFetch(`${API}/process-templates/sync`, { method: 'POST' });
}

// =============================================
// EMAIL TEMPLATES
// =============================================
export async function fetchEmailTemplates() {
  return apiFetch(`${API}/email-templates`);
}

export async function saveEmailTemplate(type, subject, body) {
  return apiFetch(`${API}/email-templates`, { method: 'POST', body: JSON.stringify({ type, subject, body }) });
}

export async function resetEmailTemplate(type) {
  return apiFetch(`${API}/email-templates`, { method: 'POST', body: JSON.stringify({ type, action: 'reset' }) });
}

// =============================================
// SYSTEM CONFIG & AUDIT LOGS
// =============================================
export async function saveSystemConfig(data) {
  return apiFetch(`${API}/config`, { method: 'POST', body: JSON.stringify(data) });
}

export async function fetchAuditLogs(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v) search.set(k, String(v));
  });
  const qs = search.toString();
  return apiFetch(qs ? `${API}/audit-logs?${qs}` : `${API}/audit-logs`);
}

// =============================================
// GOOGLE DRIVE BACKUP
// =============================================
export async function fetchBackupStatus() {
  return apiFetch('/api/backup/config');
}

export async function saveBackupConfig(data) {
  return apiFetch('/api/backup/config', { method: 'POST', body: JSON.stringify(data) });
}

export async function runBackupNow(options = {}) {
  return apiFetch('/api/backup/run', { method: 'POST', body: JSON.stringify(options) });
}

export async function deleteBackupFile(fileId, fileName = '') {
  const params = new URLSearchParams({ fileId });
  if (fileName) params.set('fileName', fileName);
  return apiFetch(`/api/backup/file?${params.toString()}`, { method: 'DELETE' });
}

export async function restoreBackupFromDrive(payload) {
  return apiFetch('/api/backup/restore', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function restoreBackupFromFile(formData) {
  const res = await fetch('/api/backup/restore', {
    method: 'POST',
    headers: getActorHeaders(),
    body: formData,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Khôi phục thất bại');
  return data;
}

// =============================================
// GOOGLE OAUTH LOGIN
// =============================================
export async function fetchGoogleAuthStatus() {
  const res = await fetch('/api/auth/google/status');
  if (!res.ok) return { enabled: false, configured: false };
  return res.json();
}

export async function fetchGoogleAuthConfig() {
  return apiFetch('/api/auth/google/config');
}

export async function saveGoogleAuthConfig(data) {
  return apiFetch('/api/auth/google/config', { method: 'POST', body: JSON.stringify(data) });
}

export async function testGoogleAuthConfig(data) {
  return apiFetch('/api/auth/google/test', { method: 'POST', body: JSON.stringify(data) });
}

export async function exchangeGoogleSession() {
  return apiFetch('/api/auth/google/session', { method: 'POST' });
}

// =============================================
// GEMINI AI ASSISTANT & ANALYTICS
// =============================================
export async function fetchGeminiAiStatus() {
  const res = await fetch('/api/ai/status');
  if (!res.ok) {
    return {
      enabled: false,
      configured: false,
      smartFilterEnabled: false,
      insightsEnabled: false,
      chatEnabled: false,
    };
  }
  return res.json();
}

export async function fetchGeminiAiConfig() {
  return apiFetch('/api/ai/config');
}

export async function saveGeminiAiConfig(data) {
  return apiFetch('/api/ai/config', { method: 'POST', body: JSON.stringify(data) });
}

export async function testGeminiAiConfig(data = {}) {
  return apiFetch('/api/ai/test', { method: 'POST', body: JSON.stringify(data) });
}

export async function queryAiSmartFilter(query) {
  return apiFetch('/api/ai/smart-filter', {
    method: 'POST',
    body: JSON.stringify({ query }),
  });
}

export async function fetchAiBottleneckInsights() {
  return apiFetch('/api/ai/insights', { method: 'POST' });
}

export async function sendAiChatMessage({ message, history = [] }) {
  return apiFetch('/api/ai/chat', {
    method: 'POST',
    body: JSON.stringify({ message, history }),
  });
}

export async function draftAiReminderEmail({ applicantId, stepNumber, tone, customNote }) {
  return apiFetch('/api/ai/draft-email', {
    method: 'POST',
    body: JSON.stringify({ applicantId, stepNumber, tone, customNote }),
  });
}

export async function draftAiProgressReport({ periodLabel, filters }) {
  return apiFetch('/api/ai/draft-report', {
    method: 'POST',
    body: JSON.stringify({ periodLabel, filters }),
  });
}

export async function ocrApplicantDocument(file) {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch('/api/ai/ocr-applicant', {
    method: 'POST',
    headers: getActorHeaders(),
    body: formData,
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || 'Quét tài liệu AI thất bại');
    if (data.errorCode) err.errorCode = data.errorCode;
    throw err;
  }
  return data;
}

export async function precheckApplicantDossier({ applicantId, stepNumber, checklistNote, files, driveDocIds }) {
  const formData = new FormData();
  formData.append('applicantId', applicantId);
  if (stepNumber) formData.append('stepNumber', String(stepNumber));
  if (checklistNote) formData.append('checklistNote', checklistNote);
  for (const f of files || []) {
    formData.append('files', f);
  }
  if (Array.isArray(driveDocIds) && driveDocIds.length > 0) {
    formData.append('driveDocIds', JSON.stringify(driveDocIds));
  }
  const res = await fetch('/api/ai/precheck', {
    method: 'POST',
    headers: getActorHeaders(),
    body: formData,
  });
  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || 'Tiền kiểm hồ sơ AI thất bại');
    if (data.errorCode) err.errorCode = data.errorCode;
    throw err;
  }
  return data;
}

// =============================================
// DIGITAL DOSSIER DOCUMENTS (GOOGLE DRIVE)
// =============================================
export async function fetchApplicantDocumentsAPI(applicantId) {
  return apiFetch(`${API}/applicants/${encodeURIComponent(applicantId)}/documents`);
}

export async function uploadApplicantDocumentAPI(applicantId, { file, tenTaiLieu, loaiTaiLieu, soThuTu = 0 }) {
  const formData = new FormData();
  formData.append('file', file);
  if (tenTaiLieu) formData.append('tenTaiLieu', tenTaiLieu);
  if (loaiTaiLieu) formData.append('loaiTaiLieu', loaiTaiLieu);
  formData.append('soThuTu', String(soThuTu || 0));

  const res = await fetch(`${API}/applicants/${encodeURIComponent(applicantId)}/documents`, {
    method: 'POST',
    headers: getActorHeaders(),
    body: formData,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Tải tài liệu lên Drive thất bại');
  return data;
}

export async function deleteApplicantDocumentAPI(applicantId, docId) {
  return apiFetch(
    `${API}/applicants/${encodeURIComponent(applicantId)}/documents?docId=${encodeURIComponent(docId)}`,
    { method: 'DELETE' }
  );
}

export function getApplicantDocumentFileUrl(docId, { download = false } = {}) {
  if (!docId) return '';
  return `/api/drive/file/${encodeURIComponent(docId)}${download ? '?download=1' : ''}`;
}

// =============================================
// NOTIFICATIONS, ALERT CRON & ANNUAL QUOTAS
// =============================================
export async function fetchNotificationsAPI() {
  return apiFetch('/api/notifications', { cache: 'no-store' });
}

export async function fetchAlertConfigAPI() {
  return apiFetch('/api/alerts/config', { cache: 'no-store' });
}

export async function saveAlertConfigAPI(payload) {
  return apiFetch('/api/alerts/config', {
    method: 'POST',
    body: JSON.stringify({ ...payload, action: 'save' }),
  });
}

export async function testTelegramAlertAPI(payload) {
  return apiFetch('/api/alerts/config', {
    method: 'POST',
    body: JSON.stringify({ ...payload, action: 'test_telegram' }),
  });
}

export async function dispatchAlertsNowAPI() {
  return apiFetch('/api/alerts/config', {
    method: 'POST',
    body: JSON.stringify({ action: 'send_now' }),
  });
}

export async function fetchAnnualQuotasAPI(year) {
  const qs = year ? `?year=${encodeURIComponent(year)}` : '';
  return apiFetch(`${API}/quotas${qs}`, { cache: 'no-store' });
}

export async function saveAnnualQuotasAPI(year, quotas) {
  return apiFetch(`${API}/quotas`, {
    method: 'POST',
    body: JSON.stringify({ year, quotas }),
  });
}

export async function fetchKnowledgeDocs() {
  return apiFetch('/api/ai/knowledge');
}

export async function seedDefaultKnowledgeDocs() {
  return apiFetch('/api/ai/knowledge', {
    method: 'POST',
    body: JSON.stringify({ action: 'seed' }),
  });
}

export async function createKnowledgeDoc(payload) {
  if (payload instanceof FormData) {
    const res = await fetch('/api/ai/knowledge', {
      method: 'POST',
      headers: getActorHeaders(),
      body: payload,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Lưu tài liệu thất bại');
    return data;
  }
  return apiFetch('/api/ai/knowledge', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteKnowledgeDoc(id) {
  return apiFetch(`/api/ai/knowledge?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

// =============================================
// STEP CHANGE REQUESTS (ĐỀ NGHỊ CHUYỂN BƯỚC C1)
// =============================================
export async function fetchStepRequestsAPI({ status = '', applicantId = '' } = {}) {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (applicantId) params.set('applicantId', applicantId);
  const qs = params.toString();
  return apiFetch(`${API}/step-requests${qs ? `?${qs}` : ''}`, { cache: 'no-store' });
}

export async function createStepRequestAPI({ applicantId, soThuTu, targetStatus = 'da_nhan_phan_hoi', note = '', file = null }) {
  if (file) {
    const formData = new FormData();
    formData.append('applicantId', applicantId);
    formData.append('soThuTu', String(soThuTu));
    formData.append('targetStatus', targetStatus);
    if (note) formData.append('note', note);
    formData.append('file', file);

    const res = await fetch(`${API}/step-requests`, {
      method: 'POST',
      headers: getActorHeaders(),
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Gửi đề nghị chuyển bước thất bại');
    return data;
  }

  return apiFetch(`${API}/step-requests`, {
    method: 'POST',
    body: JSON.stringify({ applicantId, soThuTu, targetStatus, note }),
  });
}

export async function reviewStepRequestAPI(id, decision, reviewNote = '') {
  return apiFetch(`${API}/step-requests`, {
    method: 'PATCH',
    body: JSON.stringify({ id, decision, reviewNote }),
  });
}

// =============================================
// PUBLIC QR SELF-DECLARATION (TỰ KHAI C2)
// =============================================
export async function fetchPublicRegisterInfoAPI(chiBoId) {
  const res = await fetch(`/api/public/register/${encodeURIComponent(chiBoId)}`, { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Không tìm thấy đơn vị');
  return data;
}

export async function submitPublicRegisterAPI(chiBoId, payload) {
  const res = await fetch(`/api/public/register/${encodeURIComponent(chiBoId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Gửi thông tin tự khai thất bại');
  return data;
}

export async function ocrPublicRegisterDocumentAPI(chiBoId, file) {
  const formData = new FormData();
  formData.append('file', file);
  const res = await fetch(`/api/public/register/${encodeURIComponent(chiBoId)}/ocr`, {
    method: 'POST',
    body: formData,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Quét ảnh tự điền thất bại');
  return data;
}

// =============================================
// SESSION (localStorage only — per browser)
// =============================================
const SESSION_KEY = 'xaydungdang_session';

export function getCurrentUser() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setCurrentUser(user) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(SESSION_KEY, JSON.stringify(user));
}

export function logout() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(SESSION_KEY);
  fetch('/api/auth/logout', { method: 'POST', keepalive: true }).catch(() => {});
}

// =============================================
// HELPERS
// =============================================
export function getCurrentStep(applicant) {
  if (!applicant?.quyTrinh) return 0;
  const hasHuy = applicant.quyTrinh.some(s => s.trangThai === 'huy_ho_so');
  if (hasHuy) return -1;
  const nextStep = applicant.quyTrinh.find(s => s.trangThai !== 'da_nhan_phan_hoi');
  if (!nextStep) return applicant.quyTrinh.length;
  return nextStep.soThuTu;
}

import { formatDateDDMMYYYY } from './dateUtils';

export function formatNgaySinh(val) {
  return formatDateDDMMYYYY(val);
}

// SuperAdmin constant
export const SUPERADMIN_USERNAME = 'qtv';

export const ROLES = {
  ADMIN: 'admin',
  BIEN_TAP_VIEN: 'bien_tap_vien',
  THANH_VIEN: 'thanh_vien',
};

export const ROLE_LABELS = {
  admin: 'Quản trị viên',
  bien_tap_vien: 'Biên tập viên',
  thanh_vien: 'Thành viên',
};
