// =============================================
// Email Template Store (localStorage)
// =============================================

import { getVNDateString } from './dateUtils';

const TEMPLATE_KEY = 'xaydungdang_email_templates';
const EMAILJS_CONFIG_KEY = 'xaydungdang_emailjs_config';

export const TEMPLATE_TYPES = {
  CAP_NHAT_BUOC: 'cap_nhat_buoc',
  HOAN_THANH: 'hoan_thanh',
  HUY_HO_SO: 'huy_ho_so',
  NHAC_HAN: 'nhac_han',
};

export const TEMPLATE_LABELS = {
  cap_nhat_buoc: '🔔 Cập nhật Bước → Chi bộ',
  hoan_thanh: '✅ Hoàn thành Quy trình → Chi bộ',
  huy_ho_so: '❌ Hủy / Điều chỉnh Hồ sơ → Chi bộ',
  nhac_han: '⏰ Cảnh báo Nhắc hạn Định kỳ → Chi bộ',
};

// ---- Template variables user can use ----
export const TEMPLATE_VARIABLES = [
  { key: '{{hoTen}}', label: 'Họ tên quần chúng' },
  { key: '{{cccd}}', label: 'Số CCCD' },
  { key: '{{chiBo}}', label: 'Chi bộ/Đảng bộ' },
  { key: '{{buocHienTai}}', label: 'Số bước hiện tại' },
  { key: '{{tenBuoc}}', label: 'Tên bước quy trình' },
  { key: '{{trangThai}}', label: 'Trạng thái bước' },
  { key: '{{tongBuoc}}', label: 'Tổng số bước' },
  { key: '{{ngay}}', label: 'Ngày hiện tại' },
  { key: '{{nguoiGui}}', label: 'Tên người gửi' },
];

// ---- Unified Official System Templates ----
export const DEFAULT_EMAIL_TEMPLATES = {
  cap_nhat_buoc: {
    subject: '[Cập nhật Hồ sơ] {{hoTen}} - Bước {{buocHienTai}}: {{tenBuoc}}',
    body: `Kính gửi Chi ủy / Bí thư {{chiBo}},

Ban Xây dựng Đảng — Đảng ủy Phường Chánh Hưng xin thông báo tình hình xử lý hồ sơ quần chúng:

- Họ và tên: {{hoTen}}
- Số CCCD: {{cccd}}
- Chi bộ / Đảng bộ: {{chiBo}}
- Bước đang xử lý: Bước {{buocHienTai}}/{{tongBuoc}} — {{tenBuoc}}
- Trạng thái: {{trangThai}}
- Ngày cập nhật: {{ngay}}
- Cán bộ cập nhật: {{nguoiGui}}

Đề nghị Chi bộ theo dõi và phối hợp thực hiện các bước tiếp theo theo đúng quy định.

Trân trọng,
{{nguoiGui}}
Ban Xây dựng Đảng — Đảng ủy Phường Chánh Hưng`,
  },
  hoan_thanh: {
    subject: '[Hoàn thành Quy trình] {{hoTen}} - {{chiBo}}',
    body: `Kính gửi Chi ủy / Bí thư {{chiBo}},

Ban Xây dựng Đảng — Đảng ủy Phường Chánh Hưng chúc mừng và thông báo hồ sơ quần chúng đã hoàn thành toàn bộ quy trình kết nạp Đảng:

- Họ và tên: {{hoTen}}
- Số CCCD: {{cccd}}
- Chi bộ / Đảng bộ: {{chiBo}}
- Tiến độ: Hoàn thành {{tongBuoc}}/{{tongBuoc}} bước
- Ngày ghi nhận: {{ngay}}
- Cán bộ xử lý: {{nguoiGui}}

Đề nghị Chi bộ tiếp tục hướng dẫn, bồi dưỡng và theo dõi đảng viên theo đúng quy định Điều lệ Đảng.

Trân trọng,
{{nguoiGui}}
Ban Xây dựng Đảng — Đảng ủy Phường Chánh Hưng`,
  },
  huy_ho_so: {
    subject: '[Thông báo Hủy hồ sơ] {{hoTen}} - {{chiBo}}',
    body: `Kính gửi Chi ủy / Bí thư {{chiBo}},

Ban Xây dựng Đảng — Đảng ủy Phường Chánh Hưng xin thông báo tình trạng hồ sơ quần chúng cần điều chỉnh / dừng xử lý:

- Họ và tên: {{hoTen}}
- Số CCCD: {{cccd}}
- Chi bộ / Đảng bộ: {{chiBo}}
- Bước phát sinh: Bước {{buocHienTai}}/{{tongBuoc}} — {{tenBuoc}}
- Trạng thái: {{trangThai}}
- Ngày cập nhật: {{ngay}}
- Cán bộ xử lý: {{nguoiGui}}

Đề nghị Chi bộ kiểm tra lại thông tin hồ sơ và liên hệ Văn phòng / Ban Xây dựng Đảng để được hướng dẫn xử lý kịp thời.

Trân trọng,
{{nguoiGui}}
Ban Xây dựng Đảng — Đảng ủy Phường Chánh Hưng`,
  },
  nhac_han: {
    subject: '[Cảnh báo & Nhắc hạn {{ngay}}] {{chiBo}} - Hồ sơ cần xử lý',
    body: `Kính gửi Chi ủy / Bí thư {{chiBo}},

Ban Xây dựng Đảng — Đảng ủy Phường Chánh Hưng đề nghị Chi bộ rà soát, đôn đốc xử lý các hồ sơ sắp đến hạn / quá hạn theo quy định:

- Đơn vị tiếp nhận: {{chiBo}}
- Ngày tổng hợp: {{ngay}}
- Nội dung rà soát: Quá hạn SLA từng bước, hạn 12 tháng Đảng viên dự bị và hạn 05 năm Giấy chứng nhận Nhận thức về Đảng

Chi tiết danh sách hồ sơ cần lưu ý được tổng hợp ở bảng bên dưới. Đề nghị Chi bộ khẩn trương phối hợp thực hiện.

Trân trọng,
{{nguoiGui}}
Ban Xây dựng Đảng — Đảng ủy Phường Chánh Hưng`,
  },
};

const DEFAULT_TEMPLATES = DEFAULT_EMAIL_TEMPLATES;

// =============================================
// TEMPLATE CRUD
// =============================================
export function getTemplate(type) {
  // Use DEFAULT_TEMPLATES as fallback if we wanted, but not really needed here since UI loads from API now.
  return DEFAULT_TEMPLATES[type] || DEFAULT_TEMPLATES.hoan_thanh;
}

// =============================================
// EMAILJS CONFIG
// =============================================
export function getEmailJSConfig() {
  if (typeof window === 'undefined') return { serviceId: '', templateId: '', publicKey: '' };
  try {
    const raw = localStorage.getItem(EMAILJS_CONFIG_KEY);
    return raw ? JSON.parse(raw) : { serviceId: '', templateId: '', publicKey: '' };
  } catch {
    return { serviceId: '', templateId: '', publicKey: '' };
  }
}

export function saveEmailJSConfig(config) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(EMAILJS_CONFIG_KEY, JSON.stringify(config));
}

export function processTemplate(templateType, data = {}) {
  const template = getTemplate(templateType);
  return processTemplateData(template, data);
}

export function processTemplateData(template, data = {}) {
  const now = new Date();

  const vars = {
    '{{hoTen}}': data.hoTen || 'Nguyễn Văn A',
    '{{cccd}}': data.cccd || '079201001234',
    '{{chiBo}}': data.chiBo || 'Chi bộ ...',
    '{{buocHienTai}}': data.buocHienTai || '1',
    '{{tenBuoc}}': data.tenBuoc || 'Nộp đơn xin vào Đảng',
    '{{trangThai}}': data.trangThai || 'Đang xử lý',
    '{{tongBuoc}}': data.tongBuoc || '10',
    '{{ngay}}': getVNDateString(now),
    '{{nguoiGui}}': data.nguoiGui || 'Quản trị viên',
  };

  let subject = template.subject || '';
  let body = template.body || '';

  Object.entries(vars).forEach(([key, value]) => {
    subject = subject.replaceAll(key, value);
    body = body.replaceAll(key, value);
  });

  return { subject, body };
}
