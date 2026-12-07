// =============================================
// Unified System Email HTML Layout & Text Helpers
// Shared across /api/send-email, alertService, send-otp, ProcessAiModals & Preview
// =============================================

export function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineBold(text) {
  const escaped = escapeHtml(text);
  return escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

export function formatEmailBodyLinesToHtml(message = '') {
  const lines = String(message || '').replace(/\r\n/g, '\n').split('\n');
  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (trimmed === '' || trimmed === '---') {
        return '<div style="height: 12px;"></div>';
      }
      if (trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
        const content = trimmed.slice(2).trim();
        const colonIdx = content.indexOf(':');
        if (colonIdx > 0 && colonIdx < 60) {
          const lbl = content.slice(0, colonIdx).replace(/\*\*/g, '').trim();
          const val = content.slice(colonIdx + 1).trim();
          return `<div style="margin: 6px 0; padding: 9px 14px; background-color: #fdfaf9; border-left: 4px solid #b71c1c; border-radius: 0 4px 4px 0;"><strong style="color: #b71c1c;">${escapeHtml(lbl)}:</strong> <span style="color: #222222;">${renderInlineBold(val)}</span></div>`;
        }
        return `<div style="margin: 6px 0; padding: 6px 12px; border-left: 3px solid #b71c1c; color: #333333;">${renderInlineBold(content)}</div>`;
      }
      return `<p style="margin: 0 0 6px 0;">${renderInlineBold(trimmed)}</p>`;
    })
    .join('\n');
}

export function renderUnifiedSystemEmailHtml({
  message = '',
  extraHtml = '',
  subtitle = 'Ban Xây dựng Đảng — Hệ thống Theo dõi Hồ sơ Kết nạp Đảng',
  year = new Date().getFullYear(),
} = {}) {
  const bodyHtml = formatEmailBodyLinesToHtml(message);
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin: 0; padding: 0; background-color: #f4f6f9; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f4f6f9; padding: 24px 10px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 640px; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 15px rgba(0,0,0,0.06); border: 1px solid #e5e7eb;">
          <tr>
            <td style="background-color: #b71c1c; text-align: center; padding: 22px 20px; border-bottom: 4px solid #ffca28;">
              <h2 style="margin: 0; color: #ffffff; font-size: 20px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px;">
                ĐẢNG BỘ PHƯỜNG CHÁNH HƯNG, TP.HCM
              </h2>
              ${subtitle ? `<p style="margin: 6px 0 0; color: #fde68a; font-size: 13px; font-weight: 500;">${escapeHtml(subtitle)}</p>` : ''}
            </td>
          </tr>
          <tr>
            <td style="padding: 26px 30px; color: #333333; font-size: 14.5px; line-height: 1.6;">
              ${bodyHtml}
              ${extraHtml}
            </td>
          </tr>
          <tr>
            <td style="background-color: #f8f9fa; text-align: center; padding: 18px 20px; border-top: 1px solid #eeeeee; font-size: 12.5px; color: #666666;">
              <p style="margin: 0 0 4px 0;">Email được gửi tự động từ <strong>Hệ thống Tiếp nhận và Xử lý Hồ sơ Kết nạp Đảng — Đảng bộ Phường Chánh Hưng</strong>.</p>
              <p style="margin: 0;">Vui lòng không phản hồi trực tiếp vào hộp thư tự động này.</p>
            </td>
          </tr>
        </table>
        <p style="margin-top: 16px; text-align: center; font-size: 12px; color: #9ca3af;">&copy; ${escapeHtml(String(year))} Xây dựng Đảng — Đảng bộ Phường Chánh Hưng</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

const TONE_TEMPLATE_CONFIG = {
  nhac_viec: {
    subjectPrefix: '[Nhắc việc tiến độ]',
    subjectAction: 'Đôn đốc thực hiện quy trình',
    opening: 'Ban Xây dựng Đảng - Đảng bộ Phường Chánh Hưng, TP. Hồ Chí Minh xin thông báo và đề nghị Chi bộ rà soát, đôn đốc hoàn thiện bước quy trình đang xử lý:',
    closing: 'Đề nghị Chi bộ khẩn trương triển khai, cập nhật kết quả hoặc truy cập hệ thống tại https://xaydungdang.phuongchanhhung.vn để biết thêm chi tiết.',
  },
  bo_sung: {
    subjectPrefix: '[Đề nghị bổ sung hồ sơ]',
    subjectAction: 'Hoàn thiện thành phần hồ sơ',
    opening: 'Ban Xây dựng Đảng - Đảng bộ Phường Chánh Hưng, TP. Hồ Chí Minh xin thông báo và đề nghị Chi bộ kiểm tra, bổ sung các giấy tờ còn thiếu đối với hồ sơ:',
    closing: 'Đề nghị Chi bộ sớm hướng dẫn quần chúng bổ sung đầy đủ hồ sơ trên hệ thống tại https://xaydungdang.phuongchanhhung.vn để Ban Xây dựng Đảng tiếp tục thẩm định.',
  },
  sap_het_han: {
    subjectPrefix: '[Cảnh báo Hạn Nhận thức Đảng]',
    subjectAction: 'Rà soát Giấy chứng nhận Nhận thức về Đảng',
    opening: 'Ban Xây dựng Đảng - Đảng bộ Phường Chánh Hưng, TP. Hồ Chí Minh cảnh báo thời hạn Giấy chứng nhận bồi dưỡng Nhận thức về Đảng (giá trị 05 năm) của quần chúng:',
    closing: 'Đề nghị Chi bộ kịp thời rà soát, đẩy nhanh quy trình hoặc truy cập hệ thống tại https://xaydungdang.phuongchanhhung.vn để kiểm tra chi tiết.',
  },
  tu_choi: {
    subjectPrefix: '[Thông báo Điều chỉnh / Tạm dừng]',
    subjectAction: 'Thông báo rà soát hồ sơ',
    opening: 'Ban Xây dựng Đảng - Đảng bộ Phường Chánh Hưng, TP. Hồ Chí Minh thông báo hồ sơ quần chúng cần điều chỉnh / tạm dừng xử lý theo nội dung dưới đây:',
    closing: 'Đề nghị Chi bộ phối hợp kiểm tra lại thông tin và truy cập hệ thống tại https://xaydungdang.phuongchanhhung.vn hoặc liên hệ Ban Xây dựng Đảng để được hướng dẫn.',
  },
};

export function buildStandardChiBoNoticeDraft({
  tone = 'nhac_viec',
  hoTen = '',
  chiBo = '',
  buocLabel = '',
  trangThai = '',
  hanNhanThuc = '',
  customNote = '',
  nguoiGui = 'Ban Xây dựng Đảng',
} = {}) {
  const cfg = TONE_TEMPLATE_CONFIG[tone] || TONE_TEMPLATE_CONFIG.nhac_viec;
  const cleanName = hoTen || 'Quần chúng';
  const cleanChiBo = chiBo || 'Chi bộ';

  const subject = `${cfg.subjectPrefix} ${cleanName} - ${cfg.subjectAction}`;

  const bullets = [
    `- Họ và tên: ${cleanName}`,
    `- Chi bộ / Đảng bộ: ${cleanChiBo}`,
  ];
  if (buocLabel) bullets.push(`- Bước hiện tại: ${buocLabel}`);
  if (trangThai) bullets.push(`- Trạng thái: ${trangThai}`);
  if (hanNhanThuc) bullets.push(`- Hạn Nhận thức về Đảng: ${hanNhanThuc}`);
  if (customNote) bullets.push(`- Ghi chú / Yêu cầu cụ thể: ${customNote}`);

  const body = [
    `Kính gửi ${cleanChiBo},`,
    '',
    cfg.opening,
    '',
    ...bullets,
    '',
    cfg.closing,
    '',
    'Trân trọng,',
    nguoiGui || 'Ban Xây dựng Đảng - Đảng bộ Phường Chánh Hưng',
  ].join('\n');

  return { subject, body };
}

/**
 * Normalize AI-generated email text so salutations, prose paragraphs,
 * "- Label: Value" bullet blocks, and sign-off lines have clean line breaks.
 */
export function normalizeEmailLineBreaks(rawBody = '') {
  let text = String(rawBody || '')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .trim();

  // Fix inline "Trân trọng, Người gửi" onto separate lines
  text = text.replace(/(Trân trọng,|Kính thư,)[ \t]+([^\n]+)/gi, '$1\n$2');
  // Put "Ban Xây dựng Đảng" onto its own line ONLY if joined inline on the same line
  text = text.replace(/,[ \t]+(Ban Xây dựng Đảng[^\n]*)$/im, '\n$1');

  const rawLines = text.split('\n').map((l) => l.replace(/^#{1,6}\s+/, '').trimEnd());
  const normalized = [];

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i].trim();
    const prev = normalized.length > 0 ? normalized[normalized.length - 1] : '';

    if (!line) {
      if (prev !== '') normalized.push('');
      continue;
    }

    const isBullet = line.startsWith('- ') || line.startsWith('• ');
    const prevIsBullet = prev.startsWith('- ') || prev.startsWith('• ');
    const isGreeting = /^(Kính gửi|Thân gửi)\b/i.test(line);
    const isClosing = /^(Trân trọng|Kính thư|Xin trân trọng)/i.test(line);

    // Ensure blank line before first bullet in a list
    if (isBullet && prev && !prevIsBullet) {
      normalized.push('');
    }
    // Ensure blank line after bullet list before prose
    if (!isBullet && prevIsBullet) {
      normalized.push('');
    }
    // Ensure blank line before closing salutation
    if (isClosing && prev && prev !== '') {
      normalized.push('');
    }

    normalized.push(isBullet ? `- ${line.slice(2).trim()}` : line);

    // Ensure blank line right after "Kính gửi ...,"
    const nextNonEmpty = rawLines.slice(i + 1).find((x) => x.trim() !== '');
    if (isGreeting && nextNonEmpty) {
      normalized.push('');
    }
  }

  return normalized
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

