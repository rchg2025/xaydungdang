'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import {
  fetchGeminiAiStatus,
  getCurrentUser,
  ROLES,
  sendAiChatMessage,
} from '../lib/apiClient';
import { SparklesIcon } from './Icons';

function renderFormattedText(text) {
  const lines = String(text || '').split('\n');
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <div key={lineIdx} style={{ minHeight: line.trim() === '' ? '0.5rem' : undefined }}>
        {parts.map((part, pIdx) => {
          if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return <strong key={pIdx}>{part.slice(2, -2)}</strong>;
          }
          return <span key={pIdx}>{part}</span>;
        })}
      </div>
    );
  });
}

export default function AiChatWidget({ currentUser }) {
  const [aiStatus, setAiStatus] = useState({
    enabled: false,
    configured: false,
    chatEnabled: false,
  });
  const [localUser, setLocalUser] = useState(null);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastScopeLabel, setLastScopeLabel] = useState('');
  const endRef = useRef(null);
  const prevUserKeyRef = useRef('');

  useEffect(() => {
    let cancelled = false;
    fetchGeminiAiStatus()
      .then((st) => {
        if (!cancelled && st) setAiStatus(st);
      })
      .catch(() => {});

    if (currentUser === undefined) {
      Promise.resolve().then(() => {
        if (!cancelled) setLocalUser(getCurrentUser());
      });
    }

    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  const effectiveUser = currentUser === undefined ? localUser : currentUser;
  const userKey = `${effectiveUser?.id || 'guest'}:${effectiveUser?.role || ''}:${effectiveUser?.chiBoDangBo || ''}`;

  // Reset chat history cleanly if login session or member unit switches
  useEffect(() => {
    if (prevUserKeyRef.current && prevUserKeyRef.current !== userKey) {
      Promise.resolve().then(() => {
        setMessages([]);
        setError('');
        setLastScopeLabel('');
      });
    }
    prevUserKeyRef.current = userKey;
  }, [userKey]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, open]);

  const scopeBadge = useMemo(() => {
    if (!effectiveUser?.id) {
      return {
        icon: '📊',
        text: 'Thống kê công khai & Quy trình (Chưa đăng nhập)',
        isMember: false,
      };
    }
    if (effectiveUser.role === ROLES.THANH_VIEN) {
      return {
        icon: '🏛️',
        text: effectiveUser.chiBoDangBo
          ? `Đơn vị: ${effectiveUser.chiBoDangBo} (Thành viên)`
          : 'Chưa gán Chi bộ (Thành viên)',
        isMember: true,
      };
    }
    return {
      icon: '🌐',
      text: `Toàn Đảng bộ (${effectiveUser.role === ROLES.ADMIN ? 'Quản trị viên' : 'Biên tập viên'})`,
      isMember: false,
    };
  }, [effectiveUser]);

  const quickPrompts = useMemo(() => {
    if (!effectiveUser?.id) {
      return [
        'Tổng quan số lượng hồ sơ hiện nay thế nào?',
        'Quy trình kết nạp Đảng gồm những bước nào?',
        'Bước nào đang có nhiều hồ sơ xử lý nhất?',
      ];
    }
    if (effectiveUser.role === ROLES.THANH_VIEN) {
      return [
        'Tổng hợp tình hình hồ sơ thuộc đơn vị của tôi?',
        'Đơn vị tôi có hồ sơ nào sắp hết hạn nhận thức Đảng không?',
        'Những hồ sơ nào của đơn vị đang cần xử lý ở bước hiện tại?',
      ];
    }
    return [
      'Thống kê tổng quan tiến độ các hồ sơ hiện nay?',
      'Có những hồ sơ nào sắp hết hạn hoặc đã hết hạn nhận thức Đảng?',
      'Chi bộ nào đang có nhiều hồ sơ cần đôn đốc nhất?',
    ];
  }, [effectiveUser]);

  if (!aiStatus.enabled || !aiStatus.configured || aiStatus.chatEnabled === false) {
    return null;
  }

  const handleSend = async (customText) => {
    const text = String(customText !== undefined ? customText : input).trim();
    if (!text || loading) return;

    const userMsg = { role: 'user', content: text };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (customText === undefined) setInput('');
    setLoading(true);
    setError('');

    try {
      const res = await sendAiChatMessage({
        message: text,
        history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
      });
      if (res.scope?.label) {
        setLastScopeLabel(res.scope.label);
      }
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.reply,
          model: res.model,
          fallbackUsed: Boolean(res.fallbackUsed),
          count: res.scope?.applicantCount,
          citations: Array.isArray(res.citations) ? res.citations : [],
        },
      ]);
    } catch (err) {
      setError(err.message || 'Không thể kết nối với Trợ lý AI.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Floating Chat Trigger */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Mở hộp thoại Hỏi với AI"
          style={{
            position: 'fixed',
            right: '20px',
            bottom: '20px',
            zIndex: 950,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '11px 18px',
            borderRadius: '999px',
            border: '1px solid rgba(255,255,255,0.2)',
            background: 'linear-gradient(135deg, #c41e2a, #991b1b)',
            color: '#fff',
            fontWeight: 700,
            fontSize: 'var(--text-sm)',
            boxShadow: '0 8px 24px rgba(196, 30, 42, 0.35)',
            cursor: 'pointer',
          }}
        >
          <SparklesIcon size={17} />
          <span>Hỏi với AI</span>
        </button>
      )}

      {/* Chatbox Dialog */}
      {open && (
        <div
          role="dialog"
          aria-label="Hộp thoại Hỏi với AI"
          style={{
            position: 'fixed',
            right: '16px',
            bottom: '16px',
            zIndex: 960,
            width: 'min(420px, calc(100vw - 24px))',
            height: 'min(590px, calc(100vh - 88px))',
            borderRadius: '16px',
            border: '1px solid var(--color-border)',
            background: 'var(--color-bg-card)',
            boxShadow: '0 16px 42px rgba(0, 0, 0, 0.28)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '0.85rem 1rem',
              background: 'linear-gradient(135deg, #b91c1c, #7f1d1d)',
              color: '#fff',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: '8px',
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 'var(--text-base)', display: 'flex', alignItems: 'center', gap: '7px' }}>
                <SparklesIcon size={17} />
                <span>Hỏi với AI (Dữ liệu Đảng bộ)</span>
              </div>
              <div
                style={{
                  marginTop: '4px',
                  fontSize: '11px',
                  opacity: 0.92,
                  background: 'rgba(255,255,255,0.14)',
                  padding: '2px 8px',
                  borderRadius: '999px',
                  display: 'inline-block',
                  maxWidth: '100%',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={lastScopeLabel || scopeBadge.text}
              >
                {scopeBadge.icon} {lastScopeLabel || scopeBadge.text}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => { setMessages([]); setError(''); }}
                  title="Làm mới cuộc trò chuyện"
                  style={{
                    background: 'rgba(255,255,255,0.16)',
                    border: 'none',
                    color: '#fff',
                    borderRadius: '6px',
                    padding: '4px 8px',
                    fontSize: '11px',
                    cursor: 'pointer',
                  }}
                >
                  Xóa chat
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng hộp thoại AI"
                style={{
                  background: 'rgba(255,255,255,0.16)',
                  border: 'none',
                  color: '#fff',
                  borderRadius: '6px',
                  width: '26px',
                  height: '26px',
                  cursor: 'pointer',
                  fontWeight: 700,
                }}
              >
                ✕
              </button>
            </div>
          </div>

          {/* Messages Body */}
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '0.85rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.7rem',
              background: 'var(--color-bg-secondary)',
            }}
          >
            {messages.length === 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <div
                  style={{
                    padding: '0.75rem 0.9rem',
                    borderRadius: '12px',
                    background: 'var(--color-bg-card)',
                    border: '1px solid var(--color-border)',
                    fontSize: 'var(--text-xs)',
                    lineHeight: 1.55,
                    color: 'var(--color-text-secondary)',
                  }}
                >
                  Xin chào{effectiveUser?.hoTen ? ` **${effectiveUser.hoTen}**`.replace(/\*\*/g, '') : ''}! Tôi trả lời trực tiếp dựa trên dữ liệu hệ thống trong phạm vi quyền của bạn ({scopeBadge.text}). Hãy chọn câu hỏi gợi ý hoặc nhập câu hỏi bên dưới:
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {quickPrompts.map((q, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSend(q)}
                      style={{
                        textAlign: 'left',
                        padding: '0.55rem 0.75rem',
                        borderRadius: '10px',
                        border: '1px solid var(--color-border)',
                        background: 'var(--color-bg-card)',
                        color: 'var(--color-text)',
                        fontSize: 'var(--text-xs)',
                        cursor: 'pointer',
                        transition: 'border-color 0.15s',
                      }}
                    >
                      💬 {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, idx) => {
              const isUser = m.role === 'user';
              return (
                <div
                  key={idx}
                  style={{
                    alignSelf: isUser ? 'flex-end' : 'flex-start',
                    maxWidth: '88%',
                    padding: '0.65rem 0.85rem',
                    borderRadius: isUser ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                    background: isUser ? 'var(--color-primary)' : 'var(--color-bg-card)',
                    color: isUser ? '#fff' : 'var(--color-text)',
                    border: isUser ? 'none' : '1px solid var(--color-border)',
                    fontSize: 'var(--text-xs)',
                    lineHeight: 1.55,
                    wordBreak: 'break-word',
                  }}
                >
                  <div>{isUser ? m.content : renderFormattedText(m.content)}</div>
                  {!isUser && Array.isArray(m.citations) && m.citations.length > 0 && (
                    <div style={{ marginTop: '6px', display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                      {m.citations.slice(0, 3).map((c, cIdx) => (
                        <span
                          key={cIdx}
                          style={{
                            fontSize: '10px',
                            padding: '2px 6px',
                            borderRadius: '6px',
                            background: 'var(--color-bg-secondary)',
                            border: '1px solid var(--color-border)',
                            color: 'var(--color-text-secondary)',
                          }}
                          title={c.heading || c.sourceRef}
                        >
                          📚 {c.title}
                        </span>
                      ))}
                    </div>
                  )}
                  {!isUser && m.model && (
                    <div
                      style={{
                        marginTop: '6px',
                        paddingTop: '4px',
                        borderTop: '1px dashed var(--color-border)',
                        fontSize: '10px',
                        color: 'var(--color-text-muted)',
                      }}
                    >
                      {m.model}
                      {m.fallbackUsed ? ' (tự động đổi model)' : ''}
                      {typeof m.count === 'number' ? ` · ${m.count} hồ sơ phạm vi` : ''}
                    </div>
                  )}
                </div>
              );
            })}

            {loading && (
              <div
                style={{
                  alignSelf: 'flex-start',
                  padding: '0.55rem 0.85rem',
                  borderRadius: '12px',
                  background: 'var(--color-bg-card)',
                  border: '1px solid var(--color-border)',
                  fontSize: 'var(--text-xs)',
                  color: 'var(--color-text-secondary)',
                }}
              >
                ⏳ AI đang truy xuất database và tổng hợp câu trả lời...
              </div>
            )}

            {error && (
              <div className="alert alert-error" style={{ fontSize: 'var(--text-xs)', margin: 0 }}>
                ❌ {error}
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            style={{
              padding: '0.65rem 0.75rem',
              borderTop: '1px solid var(--color-border)',
              background: 'var(--color-bg-card)',
              display: 'flex',
              gap: '8px',
              alignItems: 'flex-end',
            }}
          >
            <textarea
              rows={1}
              className="form-input"
              placeholder="Nhập câu hỏi về tiến độ, Chi bộ, hồ sơ..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              disabled={loading}
              style={{
                flex: 1,
                resize: 'none',
                minHeight: '38px',
                maxHeight: '96px',
                fontSize: 'var(--text-xs)',
                paddingTop: '8px',
                paddingBottom: '8px',
              }}
            />
            <button
              type="submit"
              className="btn btn-sm btn-primary"
              disabled={loading || !input.trim()}
              style={{ height: '38px', flexShrink: 0 }}
            >
              Gửi
            </button>
          </form>
        </div>
      )}
    </>
  );
}
