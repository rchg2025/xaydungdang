// =============================================
// API Client — All database operations via API routes
// Replaces localStorage-based store.js, userStore.js, emailTemplateStore.js
// =============================================

const API = '/api/db';

// ---- Client-side short TTL cache + in-flight deduplication ----
function createSharedFetcher(loader, ttlMs = 15_000) {
  let cachedValue = undefined;
  let cachedAt = 0;
  let inflight = null;

  const fn = async ({ force = false } = {}) => {
    const now = Date.now();
    if (!force && cachedValue !== undefined && now - cachedAt < ttlMs) {
      return cachedValue;
    }
    if (!force && inflight) {
      return inflight;
    }
    const promise = Promise.resolve()
      .then(loader)
      .then((res) => {
        cachedValue = res;
        cachedAt = Date.now();
        return res;
      })
      .finally(() => {
        if (inflight === promise) inflight = null;
      });
    inflight = promise;
    return promise;
  };

  fn.invalidate = () => {
    cachedValue = undefined;
    cachedAt = 0;
    inflight = null;
  };

  return fn;
}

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
export async function fetchApplicants(chiBoDangBo, options = {}) {
  const sp = new URLSearchParams();
  if (chiBoDangBo) sp.set('chiBoDangBo', chiBoDangBo);
  if (options?.year) sp.set('year', String(options.year));
  if (options?.archived && options.archived !== 'all') sp.set('archived', options.archived);
  const qs = sp.toString() ? `?${sp.toString()}` : '';
  return apiFetch(`${API}/applicants${qs}`);
}

export async function fetchApplicant(id) {
  return apiFetch(`${API}/applicants/${id}`);
}

export async function createApplicant(data) {
  const res = await apiFetch(`${API}/applicants`, { method: 'POST', body: JSON.stringify(data) });
  fetchChiBoListShared.invalidate();
  return res;
}

export async function updateApplicantAPI(id, data) {
  const res = await apiFetch(`${API}/applicants/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  fetchChiBoListShared.invalidate();
  return res;
}

export async function deleteApplicantAPI(id, { permanent = false } = {}) {
  const qs = permanent ? '?permanent=true' : '';
  const res = await apiFetch(`${API}/applicants/${id}${qs}`, { method: 'DELETE' });
  fetchChiBoListShared.invalidate();
  return res;
}

export async function fetchDeletedApplicants() {
  return apiFetch(`${API}/applicants?deletedOnly=1`);
}

export async function restoreApplicantAPI(id) {
  const res = await apiFetch(`${API}/applicants/${id}`, { method: 'PATCH' });
  fetchChiBoListShared.invalidate();
  return res;
}

export async function bulkDeleteApplicantsAPI(ids) {
  const res = await apiFetch(`${API}/applicants/bulk`, {
    method: 'POST',
    body: JSON.stringify({ action: 'delete', ids }),
  });
  fetchChiBoListShared.invalidate();
  return res;
}

export async function bulkRestoreApplicantsAPI(ids) {
  const res = await apiFetch(`${API}/applicants/bulk`, {
    method: 'POST',
    body: JSON.stringify({ action: 'restore', ids }),
  });
  fetchChiBoListShared.invalidate();
  return res;
}

export async function bulkPurgeApplicantsAPI(ids) {
  const res = await apiFetch(`${API}/applicants/bulk`, {
    method: 'POST',
    body: JSON.stringify({ action: 'purge', ids }),
  });
  fetchChiBoListShared.invalidate();
  return res;
}

export async function bulkUpdateStepAPI(ids, soThuTu, trangThai, ghiChu = '', lyDoTuChoi = '') {
  return apiFetch(`${API}/applicants/bulk`, {
    method: 'POST',
    body: JSON.stringify({ action: 'update_step', ids, soThuTu, trangThai, ghiChu, lyDoTuChoi }),
  });
}

export async function bulkApproveApplicantsAPI(ids) {
  return apiFetch(`${API}/applicants/bulk`, {
    method: 'POST',
    body: JSON.stringify({ action: 'approve', ids }),
  });
}

export async function updateProcessStepAPI(id, soThuTu, trangThai, ghiChu = '', nguoiCapNhat = '', lyDoTuChoi = '') {
  return apiFetch(`${API}/applicants/${id}/process`, {
    method: 'PUT',
    body: JSON.stringify({ soThuTu, trangThai, ghiChu, nguoiCapNhat, lyDoTuChoi }),
  });
}

export async function searchApplicantsAPI(query = '', chiBo = '', last4 = '') {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  if (chiBo) params.set('chiBo', chiBo);
  if (last4) params.set('last4', last4);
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
const fetchChiBoListShared = createSharedFetcher(() => apiFetch(`${API}/chibo`), 5_000);

export async function fetchChiBoList(options = {}) {
  return fetchChiBoListShared(options);
}

export async function createChiBo(data) {
  const res = await apiFetch(`${API}/chibo`, { method: 'POST', body: JSON.stringify(data) });
  fetchChiBoListShared.invalidate();
  return res;
}

export async function updateChiBoAPI(oldTen, data) {
  const res = await apiFetch(`${API}/chibo`, { method: 'PUT', body: JSON.stringify({ oldTen, data }) });
  fetchChiBoListShared.invalidate();
  return res;
}

export async function deleteChiBoAPI(ten, transferToTen = '') {
  const res = await apiFetch(`${API}/chibo`, {
    method: 'DELETE',
    body: JSON.stringify({ ten, transferToTen }),
  });
  fetchChiBoListShared.invalidate();
  return res;
}

export async function bulkDeleteChiBoAPI(tens = [], transferToTen = '') {
  const res = await apiFetch(`${API}/chibo`, {
    method: 'DELETE',
    body: JSON.stringify({ tens, transferToTen }),
  });
  fetchChiBoListShared.invalidate();
  return res;
}

// =============================================
// PROCESS TEMPLATES
// =============================================
const fetchProcessTemplatesShared = createSharedFetcher(
  () => apiFetch(`${API}/process-templates`),
  15_000
);

export async function fetchProcessTemplates(options = {}) {
  return fetchProcessTemplatesShared(options);
}

export async function createProcessTemplate(tenQuyTrinh, slaDays = 0, requiredDocTypes = []) {
  const res = await apiFetch(`${API}/process-templates`, {
    method: 'POST',
    body: JSON.stringify({ tenQuyTrinh, slaDays: Number(slaDays || 0), requiredDocTypes }),
  });
  fetchProcessTemplatesShared.invalidate();
  return res;
}

export async function renameProcessTemplate(soThuTu, tenQuyTrinh, slaDays, requiredDocTypes) {
  const res = await apiFetch(`${API}/process-templates`, {
    method: 'PUT',
    body: JSON.stringify({ soThuTu, tenQuyTrinh, slaDays, requiredDocTypes, action: 'rename' }),
  });
  fetchProcessTemplatesShared.invalidate();
  return res;
}

export async function seedDefaultProcessChecklistsAPI() {
  const res = await apiFetch(`${API}/process-templates`, {
    method: 'PUT',
    body: JSON.stringify({ action: 'seed_default_checklists' }),
  });
  fetchProcessTemplatesShared.invalidate();
  return res;
}

export async function updateProcessTemplateSlaAPI(soThuTu, slaDays) {
  const res = await apiFetch(`${API}/process-templates`, {
    method: 'PUT',
    body: JSON.stringify({ soThuTu, slaDays: Number(slaDays || 0), action: 'set_sla' }),
  });
  fetchProcessTemplatesShared.invalidate();
  return res;
}

export async function moveProcessTemplate(soThuTu, direction) {
  const res = await apiFetch(`${API}/process-templates`, {
    method: 'PUT', body: JSON.stringify({ soThuTu, direction, action: 'move' }),
  });
  fetchProcessTemplatesShared.invalidate();
  return res;
}

export async function updateProcessTemplatesOrder(orderedTemplates) {
  const res = await apiFetch(`${API}/process-templates`, {
    method: 'PUT', body: JSON.stringify({ orderedTemplates, action: 'reorder' }),
  });
  fetchProcessTemplatesShared.invalidate();
  return res;
}

export async function deleteProcessTemplate(soThuTu) {
  const res = await apiFetch(`${API}/process-templates`, { method: 'DELETE', body: JSON.stringify({ soThuTu }) });
  fetchProcessTemplatesShared.invalidate();
  return res;
}

export async function syncProcessTemplatesWithApplicants() {
  const res = await apiFetch(`${API}/process-templates/sync`, { method: 'POST' });
  fetchProcessTemplatesShared.invalidate();
  return res;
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
const fetchGeminiAiStatusShared = createSharedFetcher(async () => {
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
}, 30_000);

export async function fetchGeminiAiStatus(options = {}) {
  return fetchGeminiAiStatusShared(options);
}

export async function fetchGeminiAiConfig() {
  return apiFetch('/api/ai/config');
}

export async function saveGeminiAiConfig(data) {
  const res = await apiFetch('/api/ai/config', { method: 'POST', body: JSON.stringify(data) });
  fetchGeminiAiStatusShared.invalidate();
  return res;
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

export function getApplicantDocumentsZipUrl(applicantId) {
  if (!applicantId) return '';
  return `${API}/applicants/${encodeURIComponent(applicantId)}/documents/zip`;
}

export async function fetchProbationReviewsAPI(applicantId) {
  return apiFetch(`${API}/applicants/${encodeURIComponent(applicantId)}/probation-reviews`, { cache: 'no-store' });
}

export async function createProbationReviewAPI(applicantId, payload) {
  return apiFetch(`${API}/applicants/${encodeURIComponent(applicantId)}/probation-reviews`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteProbationReviewAPI(applicantId, reviewId) {
  return apiFetch(
    `${API}/applicants/${encodeURIComponent(applicantId)}/probation-reviews?reviewId=${encodeURIComponent(reviewId)}`,
    { method: 'DELETE' }
  );
}

export async function transferApplicantUnitAPI(applicantId, payload) {
  return apiFetch(`${API}/applicants/${encodeURIComponent(applicantId)}/transfer`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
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

export async function testZaloAlertAPI(payload) {
  return apiFetch('/api/alerts/config', {
    method: 'POST',
    body: JSON.stringify({ ...payload, action: 'test_zalo' }),
  });
}

export async function checkZaloStatusAPI(payload) {
  return apiFetch('/api/alerts/config', {
    method: 'POST',
    body: JSON.stringify({ ...payload, action: 'check_zalo_status' }),
  });
}

export async function fetchZaloRecentChatsAPI(payload) {
  return apiFetch('/api/alerts/config', {
    method: 'POST',
    body: JSON.stringify({ ...payload, action: 'fetch_zalo_chats' }),
  });
}

export async function registerZaloWebhookAPI(payload) {
  return apiFetch('/api/alerts/config', {
    method: 'POST',
    body: JSON.stringify({ ...payload, action: 'register_zalo_webhook' }),
  });
}

export async function deleteZaloWebhookAPI(payload) {
  return apiFetch('/api/alerts/config', {
    method: 'POST',
    body: JSON.stringify({ ...payload, action: 'delete_zalo_webhook' }),
  });
}

export async function sendZaloNoticeAPI(payload) {
  return apiFetch('/api/zalo/send-notice', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function dispatchAlertsNowAPI() {
  return apiFetch('/api/alerts/config', {
    method: 'POST',
    body: JSON.stringify({ action: 'send_now' }),
  });
}

export async function fetchNotificationLogsAPI(params = {}) {
  const sp = new URLSearchParams();
  if (params.channel && params.channel !== 'all') sp.set('channel', params.channel);
  if (params.status && params.status !== 'all') sp.set('status', params.status);
  if (params.limit) sp.set('limit', String(params.limit));
  const qs = sp.toString() ? `?${sp.toString()}` : '';
  return apiFetch(`/api/alerts/logs${qs}`, { cache: 'no-store' });
}

export async function retryNotificationLogAPI(id) {
  return apiFetch('/api/alerts/logs', {
    method: 'POST',
    body: JSON.stringify({ action: 'retry', id }),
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
  const isFormData = typeof FormData !== 'undefined' && payload instanceof FormData;
  const res = await fetch(`/api/public/register/${encodeURIComponent(chiBoId)}`, {
    method: 'POST',
    headers: isFormData ? undefined : { 'Content-Type': 'application/json' },
    body: isFormData ? payload : JSON.stringify(payload),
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
export const LAST_ACTIVITY_KEY = 'xaydungdang_last_activity';
export const LOGOUT_REASON_KEY = 'xaydungdang_logout_reason';
export const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000;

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
  localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
  localStorage.removeItem(LOGOUT_REASON_KEY);
}

export function logout(reason = 'manual') {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(LAST_ACTIVITY_KEY);
  if (reason === 'idle_timeout') {
    localStorage.setItem(LOGOUT_REASON_KEY, 'idle_timeout');
  } else {
    localStorage.setItem(LOGOUT_REASON_KEY, 'manual');
  }
  fetch('/api/auth/logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
    keepalive: true,
  }).catch(() => {});
}

export async function refreshSessionAPI() {
  const res = await fetch('/api/auth/session-refresh', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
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

// =============================================
// SYSTEM HEALTH & PUBLIC SECURITY (4B & 3B)
// =============================================
export async function fetchSystemHealthAPI({ verify = false } = {}) {
  const qs = verify ? '?verify=1' : '';
  return apiFetch(`/api/admin/health${qs}`, { cache: 'no-store' });
}

export async function savePublicSecurityConfigAPI(payload) {
  return apiFetch('/api/admin/health', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
