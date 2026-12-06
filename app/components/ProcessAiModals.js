'use client';

import { useState, useEffect } from 'react';
import {
  draftAiReminderEmail,
  precheckApplicantDossier,
} from '../lib/apiClient';
import SmartCombobox from './SmartCombobox';
import { SparklesIcon } from './Icons';

const TONE_OPTIONS = [
  { value: 'nhac_viec', label: 'Đôn đốc tiến độ xử lý bước hiện tại' },
  { value: 'bo_sung', label: 'Đề nghị bổ sung hồ sơ / giấy tờ còn thiếu' },
  { value: 'sap_het_han', label: 'Cảnh báo sắp hết / đã hết hạn Nhận thức Đảng' },
  { value: 'tu_choi', label: 'Thông báo lý do cần điều chỉnh / tạm dừng' },
];

const VERDICT_META = {
  dat: { label: '✅ Đạt yêu cầu (Tham mưu)', bg: 'rgba(22, 163, 74, 0.12)', color: '#16a34a' },
  can_bo_sung: { label: '⚠️ Cần bổ sung / rà soát thêm', bg: 'rgba(217, 119, 6, 0.12)', color: '#d97706' },
  khong_hop_le: { label: '❌ Có sai lệch / chưa hợp lệ', bg: 'rgba(220, 38, 38, 0.12)', color: '#dc2626' },
};

export default function ProcessAiModals({
  emailApplicant,
  onCloseEmail,
  precheckApplicant,
  onClosePrecheck,
  chiBoList = [],
  onAlert,
}) {
  // ---- Email Drafting State ----
  const [tone, setTone] = useState('nhac_viec');
  const [customNote, setCustomNote] = useState('');
  const [draftLoading, setDraftLoading] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [draftModel, setDraftModel] = useState('');

  useEffect(() => {
    if (!emailApplicant) return;
    const matchedChiBo = chiBoList.find((cb) => cb.ten === emailApplicant.chiBoDangBo);
    Promise.resolve().then(() => {
      setTone('nhac_viec');
      setCustomNote('');
      setRecipientEmail(matchedChiBo?.email || '');
      setEmailSubject('');
      setEmailBody('');
      setDraftModel('');
    });
  }, [emailApplicant, chiBoList]);

  // ---- Precheck State ----
  const [precheckStep, setPrecheckStep] = useState('');
  const [checklistNote, setChecklistNote] = useState('');
  const [precheckFiles, setPrecheckFiles] = useState([]);
  const [precheckLoading, setPrecheckLoading] = useState(false);
  const [precheckRes, setPrecheckRes] = useState(null);

  useEffect(() => {
    if (!precheckApplicant) return;
    const steps = precheckApplicant.quyTrinh || [];
    const active = steps.find((s) => s.trangThai !== 'da_nhan_phan_hoi') || steps[steps.length - 1];
    Promise.resolve().then(() => {
      setPrecheckStep(active ? String(active.soThuTu) : '');
      setChecklistNote('');
      setPrecheckFiles([]);
      setPrecheckRes(null);
    });
  }, [precheckApplicant]);

  const handleGenerateEmail = async () => {
    if (!emailApplicant) return;
    setDraftLoading(true);
    try {
      const res = await draftAiReminderEmail({
        applicantId: emailApplicant.id,
        tone,
        customNote,
      });
      setEmailSubject(res.subject || '');
      setEmailBody(res.body || '');
      if (res.recipientEmail && !recipientEmail) {
        setRecipientEmail(res.recipientEmail);
      }
      setDraftModel(res.model || '');
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setDraftLoading(false);
    }
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(`${emailSubject}\n\n${emailBody}`);
      onAlert?.({ type: 'success', message: 'Đã sao chép nội dung email!' });
    } catch {
      onAlert?.({ type: 'error', message: 'Không thể sao chép tự động.' });
    }
  };

  const handleSendEmail = async (e) => {
    e.preventDefault();
    if (!recipientEmail.trim() || !emailSubject.trim() || !emailBody.trim()) {
      onAlert?.({ type: 'error', message: 'Vui lòng điền đủ email người nhận, tiêu đề và nội dung.' });
      return;
    }
    setSendingEmail(true);
    try {
      const res = await fetch('/api/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: recipientEmail.trim(),
          toName: emailApplicant?.chiBoDangBo || '',
          subject: emailSubject.trim(),
          message: emailBody.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gửi email thất bại');
      onAlert?.({ type: 'success', message: `Đã gửi email nhắc tiến độ tới ${recipientEmail.trim()}!` });
      onCloseEmail?.();
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setSendingEmail(false);
    }
  };

  const handleRunPrecheck = async (e) => {
    e.preventDefault();
    if (!precheckApplicant || precheckFiles.length === 0) return;
    setPrecheckLoading(true);
    try {
      const res = await precheckApplicantDossier({
        applicantId: precheckApplicant.id,
        stepNumber: precheckStep ? Number(precheckStep) : undefined,
        checklistNote,
        files: precheckFiles,
      });
      setPrecheckRes(res);
    } catch (err) {
      onAlert?.({ type: 'error', message: err.message });
    } finally {
      setPrecheckLoading(false);
    }
  };

  return (
    <>
      {/* ====== MODAL 1: AI EMAIL REMINDER ====== */}
      {emailApplicant && (
        <div className="modal-overlay" onClick={onCloseEmail}>
          <div className="modal" style={{ maxWidth: '640px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <SparklesIcon size={18} />
                  <span>Soạn thông báo nhắc Chi bộ (Gemini AI)</span>
                </h3>
                <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                  Hồ sơ: <strong>{emailApplicant.hoTen}</strong> · {emailApplicant.chiBoDangBo}
                </div>
              </div>
              <button type="button" className="modal-close" onClick={onCloseEmail}>✕</button>
            </div>

            <form onSubmit={handleSendEmail}>
              <div className="modal-body" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
                <div className="form-group">
                  <label>Mục đích thông báo</label>
                  <SmartCombobox
                    allowCustom={false}
                    options={TONE_OPTIONS}
                    value={tone}
                    onChange={(val) => setTone(val || 'nhac_viec')}
                  />
                </div>

                <div className="form-group">
                  <label>Ghi chú thêm cho AI (tùy chọn)</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="VD: Đề nghị gửi biên bản họp Chi bộ trước ngày 15/12..."
                    value={customNote}
                    onChange={(e) => setCustomNote(e.target.value)}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={handleGenerateEmail}
                    disabled={draftLoading}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <SparklesIcon size={14} />
                    <span>{draftLoading ? '⏳ AI đang soạn...' : emailBody ? '🔄 Soạn lại nội dung' : '✨ AI soạn nội dung'}</span>
                  </button>
                  {draftModel && (
                    <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
                      Model: {draftModel}
                    </span>
                  )}
                </div>

                <div className="form-group">
                  <label>Email Chi bộ / Người nhận</label>
                  <input
                    type="email"
                    className="form-input"
                    placeholder="chibo@example.com"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label>Tiêu đề email</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Tiêu đề sẽ hiện sau khi bấm AI soạn nội dung..."
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label>Nội dung thông báo (có thể chỉnh sửa trước khi gửi)</label>
                  <textarea
                    rows={8}
                    className="form-input"
                    placeholder="Nhấn ✨ AI soạn nội dung để tạo dự thảo email chuẩn..."
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                  />
                </div>
              </div>

              <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  onClick={handleCopyEmail}
                  disabled={!emailBody.trim()}
                >
                  📋 Sao chép nội dung
                </button>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" className="btn btn-secondary" onClick={onCloseEmail}>Đóng</button>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={sendingEmail || !recipientEmail.trim() || !emailSubject.trim() || !emailBody.trim()}
                  >
                    {sendingEmail ? '⏳ Đang gửi...' : '📤 Gửi Email'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====== MODAL 2: AI MULTIMODAL DOSSIER PRECHECK ====== */}
      {precheckApplicant && (
        <div className="modal-overlay" onClick={onClosePrecheck}>
          <div className="modal" style={{ maxWidth: '680px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <SparklesIcon size={18} />
                  <span>Tiền kiểm Hồ sơ Đa phương thức (Gemini AI)</span>
                </h3>
                <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                  Hồ sơ: <strong>{precheckApplicant.hoTen}</strong> · {precheckApplicant.chiBoDangBo}
                </div>
              </div>
              <button type="button" className="modal-close" onClick={onClosePrecheck}>✕</button>
            </div>

            <form onSubmit={handleRunPrecheck}>
              <div className="modal-body" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
                <div className="form-group">
                  <label>Bước quy trình cần rà soát</label>
                  <SmartCombobox
                    allowCustom={false}
                    options={(precheckApplicant.quyTrinh || []).map((s) => ({
                      value: String(s.soThuTu),
                      label: `Bước ${s.soThuTu}: ${s.tenQuyTrinh}`,
                    }))}
                    value={precheckStep}
                    onChange={(val) => setPrecheckStep(val || '')}
                  />
                </div>

                <div className="form-group">
                  <label>Tải ảnh chụp hoặc file PDF bộ hồ sơ (tối đa 4 tệp, mỗi tệp &le; 8 MB)</label>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="form-input"
                    onChange={(e) => setPrecheckFiles(Array.from(e.target.files || []).slice(0, 4))}
                  />
                  {precheckFiles.length > 0 && (
                    <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '4px' }}>
                      Đã chọn {precheckFiles.length} tệp: {precheckFiles.map((f) => f.name).join(', ')}
                    </div>
                  )}
                </div>

                <div className="form-group">
                  <label>Lưu ý kiểm tra riêng (tùy chọn)</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="VD: Kiểm tra kỹ ngày cấp giấy chứng nhận và dấu xác nhận nơi cư trú..."
                    value={checklistNote}
                    onChange={(e) => setChecklistNote(e.target.value)}
                  />
                </div>

                {precheckRes?.result && (
                  <div
                    style={{
                      marginTop: '1rem',
                      padding: '0.9rem 1rem',
                      borderRadius: '10px',
                      background: 'var(--color-bg-secondary)',
                      border: '1px solid var(--color-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.7rem',
                    }}
                  >
                    {(() => {
                      const vm = VERDICT_META[precheckRes.result.overallVerdict] || VERDICT_META.can_bo_sung;
                      return (
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                          <span style={{ padding: '4px 10px', borderRadius: '999px', background: vm.bg, color: vm.color, fontWeight: 700, fontSize: 'var(--text-xs)' }}>
                            {vm.label}
                          </span>
                          <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
                            {precheckRes.stepLabel} · {precheckRes.model}
                          </span>
                        </div>
                      );
                    })()}

                    <div style={{ fontSize: 'var(--text-sm)', lineHeight: 1.55 }}>
                      {precheckRes.result.summary}
                    </div>

                    {Array.isArray(precheckRes.result.checks) && precheckRes.result.checks.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                        {precheckRes.result.checks.map((ch, idx) => (
                          <div
                            key={idx}
                            style={{
                              padding: '0.5rem 0.7rem',
                              borderRadius: '8px',
                              background: 'var(--color-bg-card)',
                              border: '1px solid var(--color-border)',
                              fontSize: 'var(--text-xs)',
                            }}
                          >
                            <strong>
                              {ch.status === 'pass' ? '✅' : ch.status === 'fail' ? '❌' : '⚠️'} {ch.item}:
                            </strong>{' '}
                            <span>{ch.detail}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {Array.isArray(precheckRes.result.missingOrMismatched) && precheckRes.result.missingOrMismatched.length > 0 && (
                      <div style={{ fontSize: 'var(--text-xs)', color: '#d97706' }}>
                        <strong>Điểm cần rà soát / bổ sung:</strong>
                        <ul style={{ margin: '4px 0 0', paddingLeft: '1.2rem' }}>
                          {precheckRes.result.missingOrMismatched.map((m, i) => (
                            <li key={i}>{m}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-primary)', fontWeight: 600 }}>
                      💡 Đề xuất: {precheckRes.result.recommendedAction}
                    </div>
                  </div>
                )}
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={onClosePrecheck}>Đóng</button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={precheckLoading || precheckFiles.length === 0}
                >
                  {precheckLoading ? '⏳ AI đang đối chiếu...' : '🔍 Chạy AI tiền kiểm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
