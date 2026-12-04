// =============================================
// Excel Import / Export Utilities (SheetJS)
// =============================================

import { STATUSES } from './constants';

// ---- Tiêu đề cột xuất file ----
const EXPORT_HEADERS = [
  'STT',
  'Họ và Tên',
  'Số Căn cước',
  'Ngày Sinh',
  'Số Điện Thoại',
  'Email',
  'Chi bộ / Đảng bộ',
  'Thời gian học lớp nhận thức Đảng',
  'Viết lý lịch người xin vào Đảng',
  'Thẩm tra, xác minh',
  'Ngày Tạo Hồ Sơ',
  'Tiến Độ (%)',
  'Bước Hiện Tại',
  'Trạng Thái',
];

// Tiêu đề cột import (khớp mẫu mới)
export const IMPORT_TEMPLATE_HEADERS = [
  'STT',
  'Họ và Tên',
  'Số Căn cước',
  'Ngày Sinh',
  'Số Điện Thoại',
  'Email',
  'Chi bộ / Đảng bộ',
  'Thời gian học lớp nhận thức Đảng',
  'Viết lý lịch người xin vào Đảng',
  'Thẩm tra, xác minh',
];

// ---- Lấy trạng thái tổng thể ----
function getOverallStatus(applicant) {
  const quyTrinh = applicant.quyTrinh || [];
  const hasHuy = quyTrinh.some((s) => s.trangThai === STATUSES.HUY_HO_SO);
  if (hasHuy) return 'Hồ sơ bị từ chối';
  const allDone = quyTrinh.length > 0 && quyTrinh.every((s) => s.trangThai === STATUSES.DA_NHAN_PHAN_HOI);
  if (allDone) return 'Hoàn thành';
  const hasDang = quyTrinh.some((s) => s.trangThai === STATUSES.DANG_XU_LY);
  if (hasDang) return 'Đang xử lý';
  const hasGui = quyTrinh.some((s) => s.trangThai === STATUSES.DA_GUI);
  if (hasGui) return 'Đã gửi';
  return 'Chờ xử lý';
}

// ---- Tính tiến độ ----
function getProgress(applicant) {
  const quyTrinh = applicant.quyTrinh || [];
  if (quyTrinh.length === 0) return 0;
  const done = quyTrinh.filter((s) => s.trangThai === STATUSES.DA_NHAN_PHAN_HOI).length;
  return Math.round((done / quyTrinh.length) * 100);
}

// ---- Bước hiện tại ----
function getCurrentStepLabel(applicant) {
  const quyTrinh = applicant.quyTrinh || [];
  const hasHuy = quyTrinh.some((s) => s.trangThai === STATUSES.HUY_HO_SO);
  if (hasHuy) return 'Hồ sơ bị từ chối';
  let last = 0;
  quyTrinh.forEach((s) => {
    if (s.trangThai === STATUSES.DA_NHAN_PHAN_HOI) last = s.soThuTu;
  });
  return `${last}/${quyTrinh.length}`;
}

// =============================================
// EXPORT
// =============================================
export async function exportApplicantsToXlsx(applicants, label) {
  const XLSX = await import('xlsx');
  // --- Sheet 1: Danh sách quần chúng ---
  const rows = applicants.map((a, i) => ({
    STT: i + 1,
    'Họ và Tên': a.hoTen || '',
    'Số Căn cước': a.cccd || '',
    'Ngày Sinh': a.ngaySinh || '',
    'Số Điện Thoại': a.soDienThoai || '',
    Email: a.email || '',
    'Chi bộ / Đảng bộ': a.chiBoDangBo || '',
    'Thời gian học lớp nhận thức Đảng': a.thoiGianHocNhanThucDang || '',
    'Viết lý lịch người xin vào Đảng': a.vietLyLich || '',
    'Thẩm tra, xác minh': a.thamTraXacMinh || '',
    'Ngày Tạo Hồ Sơ': a.ngayTao || '',
    'Tiến Độ (%)': getProgress(a),
    'Bước Hiện Tại': getCurrentStepLabel(a),
    'Trạng Thái': getOverallStatus(a),
  }));

  const ws1 = XLSX.utils.json_to_sheet(rows, { header: EXPORT_HEADERS });

  // Set column widths
  ws1['!cols'] = [
    { wch: 6 },   // STT
    { wch: 25 },  // Họ và Tên
    { wch: 16 },  // Số Căn cước
    { wch: 14 },  // Ngày Sinh
    { wch: 15 },  // Số Điện Thoại
    { wch: 28 },  // Email
    { wch: 36 },  // Chi bộ / Đảng bộ
    { wch: 30 },  // Thời gian học lớp nhận thức Đảng
    { wch: 28 },  // Viết lý lịch người xin vào Đảng
    { wch: 22 },  // Thẩm tra, xác minh
    { wch: 16 },  // Ngày Tạo Hồ Sơ
    { wch: 12 },  // Tiến Độ (%)
    { wch: 14 },  // Bước Hiện Tại
    { wch: 16 },  // Trạng Thái
  ];

  // --- Sheet 2: Chi tiết quy trình ---
  const processRows = [];
  applicants.forEach((a) => {
    (a.quyTrinh || []).forEach((step) => {
      processRows.push({
        'Họ và Tên': a.hoTen || '',
        'Số Căn cước': a.cccd || '',
        'Chi bộ / Đảng bộ': a.chiBoDangBo || '',
        'STT Bước': step.soThuTu,
        'Tên Bước': step.tenQuyTrinh,
        'Trạng Thái': step.trangThai,
        'Ngày Cập Nhật': step.ngayCapNhat || '',
        'Ghi Chú': step.ghiChu || '',
      });
    });
  });

  const ws2 = XLSX.utils.json_to_sheet(processRows);
  ws2['!cols'] = [
    { wch: 25 }, { wch: 16 }, { wch: 36 },
    { wch: 10 }, { wch: 55 }, { wch: 20 }, { wch: 14 }, { wch: 30 },
  ];

  // --- Sheet 3: Mẫu nhập liệu ---
  const templateRows = [
    {
      STT: 1,
      'Họ và Tên': 'Nguyễn Văn A',
      'Số Căn cước': '079201001234',
      'Ngày Sinh': '1998-05-15',
      'Số Điện Thoại': '0901234567',
      Email: 'example@email.com',
      'Chi bộ / Đảng bộ': 'Chi bộ khu phố 2',
      'Thời gian học lớp nhận thức Đảng': '2026-04-01',
      'Viết lý lịch người xin vào Đảng': 'Đã viết',
      'Thẩm tra, xác minh': 'Đang xác minh',
    },
  ];
  const ws3 = XLSX.utils.json_to_sheet(templateRows, { header: IMPORT_TEMPLATE_HEADERS });
  ws3['!cols'] = [
    { wch: 6 }, { wch: 25 }, { wch: 16 }, { wch: 14 }, { wch: 15 },
    { wch: 28 }, { wch: 36 }, { wch: 30 }, { wch: 28 }, { wch: 22 },
  ];

  // --- Workbook ---
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws1, 'Danh Sách Quần Chúng');
  XLSX.utils.book_append_sheet(wb, ws2, 'Chi Tiết Quy Trình');
  XLSX.utils.book_append_sheet(wb, ws3, 'Mẫu Nhập Liệu');

  const today = new Date().toISOString().split('T')[0];
  const suffix = label ? `_${label}` : '';
  XLSX.writeFile(wb, `DanhSachQuanChung${suffix}_${today}.xlsx`);
}

// =============================================
// EXPORT TEMPLATE CHỈ (file mẫu trống)
// =============================================
export async function exportImportTemplate(chiBoDangBo = '') {
  const XLSX = await import('xlsx');
  const rows = [
    ['LƯU Ý: Điền từ hàng 3 trở đi. Họ và Tên và Chi bộ / Đảng bộ là bắt buộc. Số Căn cước (12 số) và Ngày Sinh (YYYY-MM-DD hoặc năm sinh) có thể để trống.'],
    IMPORT_TEMPLATE_HEADERS,
  ];
  if (chiBoDangBo) {
    rows.push([1, '', '', '', '', '', chiBoDangBo, '', '', '']);
  }

  const note = XLSX.utils.aoa_to_sheet(rows);
  note['!cols'] = [
    { wch: 6 },  // STT
    { wch: 26 }, // Họ và Tên
    { wch: 16 }, // Số Căn cước
    { wch: 14 }, // Ngày Sinh
    { wch: 15 }, // Số Điện Thoại
    { wch: 28 }, // Email
    { wch: 36 }, // Chi bộ / Đảng bộ
    { wch: 30 }, // Thời gian học lớp nhận thức Đảng
    { wch: 28 }, // Viết lý lịch người xin vào Đảng
    { wch: 22 }, // Thẩm tra, xác minh
  ];
  note['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 9 } }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, note, 'Mẫu Nhập Liệu');
  XLSX.writeFile(wb, 'MauNhapLieuQuanChung.xlsx');
}

// =============================================
// IMPORT
// =============================================
const normalizeHeader = (h) =>
  String(h || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

const HEADER_ALIASES = {
  hoTen: ['họ và tên', 'họ tên', 'ho va ten', 'ho ten'],
  cccd: ['số căn cước', 'căn cước', 'số cccd', 'cccd', 'so cccd', 'so can cuoc'],
  ngaySinh: ['ngày sinh', 'ngày sinh (yyyy-mm-dd)', 'ngay sinh', 'năm sinh'],
  soDienThoai: ['số điện thoại', 'so dien thoai', 'sđt', 'sdt', 'điện thoại'],
  email: ['email'],
  chiBoDangBo: ['chi bộ / đảng bộ', 'chi bộ/đảng bộ', 'chi bộ', 'chi bo / dang bo', 'chi bo'],
  thoiGianHocNhanThucDang: [
    'thời gian học lớp nhận thức đảng',
    'thoi gian hoc lop nhan thuc dang',
    'học lớp nhận thức đảng',
  ],
  vietLyLich: [
    'viết lý lịch người xin vào đảng',
    'viet ly lich nguoi xin vao dang',
    'viết lý lịch',
  ],
  thamTraXacMinh: [
    'thẩm tra, xác minh',
    'thẩm tra xác minh',
    'tham tra, xac minh',
    'tham tra xac minh',
    'tiến độ hồ sơ',
    'tien do ho so',
  ],
};

function detectColumnMap(headerRow) {
  const map = {};
  headerRow.forEach((cell, colIdx) => {
    const norm = normalizeHeader(cell);
    if (!norm) return;
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      if (aliases.includes(norm) && !(field in map)) {
        map[field] = colIdx;
      }
    }
  });
  return map;
}

export async function parseXlsxFile(file) {
  const XLSX = await import('xlsx');
  const isCsv = file.name?.toLowerCase().endsWith('.csv');

  const readContent = () =>
    isCsv
      ? file.text().then((text) => XLSX.read(text, { type: 'string', raw: false }))
      : new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (e) => {
            try {
              const data = new Uint8Array(e.target.result);
              resolve(XLSX.read(data, { type: 'array' }));
            } catch (err) {
              reject(err);
            }
          };
          reader.onerror = () => reject(new Error('Lỗi khi đọc file!'));
          reader.readAsArrayBuffer(file);
        });

  try {
    const workbook = await readContent();

    // Tìm sheet có dữ liệu (ưu tiên Danh Sách Quần Chúng)
    let sheetName = workbook.SheetNames[0];
    if (workbook.SheetNames.includes('Danh Sách Quần Chúng')) {
      sheetName = 'Danh Sách Quần Chúng';
    } else if (workbook.SheetNames.includes('Mẫu Nhập Liệu') && workbook.SheetNames.length === 1) {
      sheetName = 'Mẫu Nhập Liệu';
    }

    const worksheet = workbook.Sheets[sheetName];
    const rawRows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '', raw: false });

    if (!rawRows || rawRows.length === 0) {
      throw new Error('File không có dữ liệu!');
    }

    // Tự động tìm dòng tiêu đề (bỏ qua dòng LƯU Ý hoặc dòng trống đầu file)
    let headerRowIdx = -1;
    let colMap = {};
    for (let i = 0; i < Math.min(rawRows.length, 15); i++) {
      const candidate = detectColumnMap(rawRows[i] || []);
      if ('hoTen' in candidate || 'chiBoDangBo' in candidate) {
        headerRowIdx = i;
        colMap = candidate;
        break;
      }
    }

    if (headerRowIdx === -1) {
      throw new Error('Không tìm thấy dòng tiêu đề hợp lệ (cần có cột "Họ và Tên", "Chi bộ / Đảng bộ")!');
    }

    const parsed = [];
    const errors = [];

    for (let i = headerRowIdx + 1; i < rawRows.length; i++) {
      const row = rawRows[i] || [];
      const getVal = (field) => {
        const idx = colMap[field];
        return idx !== undefined ? String(row[idx] ?? '').trim() : '';
      };

      const hoTen = getVal('hoTen');
      const cccd = getVal('cccd');
      const ngaySinh = getVal('ngaySinh');
      const soDienThoai = getVal('soDienThoai');
      const email = getVal('email');
      const chiBoDangBo = getVal('chiBoDangBo');
      const thoiGianHocNhanThucDang = getVal('thoiGianHocNhanThucDang');
      const vietLyLich = getVal('vietLyLich');
      const thamTraXacMinh = getVal('thamTraXacMinh');

      // Bỏ qua dòng hoàn toàn trống
      const hasAnyData = [
        hoTen, cccd, ngaySinh, soDienThoai, email, chiBoDangBo,
        thoiGianHocNhanThucDang, vietLyLich, thamTraXacMinh,
      ].some(Boolean);
      if (!hasAnyData) continue;

      const rowNum = i + 1;
      if (!hoTen) { errors.push(`Hàng ${rowNum}: Thiếu Họ và Tên`); continue; }
      if (!chiBoDangBo) { errors.push(`Hàng ${rowNum}: Thiếu Chi bộ / Đảng bộ`); continue; }

      if (cccd) {
        if (cccd.length !== 12 || !/^\d+$/.test(cccd)) {
          errors.push(`Hàng ${rowNum}: Số Căn cước "${cccd}" không hợp lệ (nếu nhập phải đủ 12 chữ số)`);
          continue;
        }
        if (parsed.some((p) => p.cccd && p.cccd === cccd)) {
          errors.push(`Hàng ${rowNum}: Số Căn cước "${cccd}" bị trùng trong file`);
          continue;
        }
      }

      parsed.push({
        hoTen,
        cccd,
        ngaySinh,
        soDienThoai,
        email,
        chiBoDangBo,
        thoiGianHocNhanThucDang,
        vietLyLich,
        thamTraXacMinh,
      });
    }

    return { data: parsed, errors };
  } catch (err) {
    throw new Error(err.message.startsWith('Không thể') || err.message.startsWith('File') || err.message.startsWith('Không tìm thấy')
      ? err.message
      : 'Không thể đọc file Excel: ' + err.message);
  }
}

// =============================================
// CHI BỘ / ĐẢNG BỘ EXPORT & IMPORT
// =============================================

const EXPORT_HEADERS_CHIBO = [
  'STT',
  'Tên Chi bộ / Đảng bộ',
  'Bí thư',
  'Chánh Văn phòng',
  'Số điện thoại',
  'Email'
];

export const IMPORT_TEMPLATE_HEADERS_CHIBO = [
  'Tên Chi bộ / Đảng bộ',
  'Bí thư',
  'Chánh Văn phòng',
  'Số điện thoại',
  'Email'
];

export async function exportChiBoToXlsx(chiBoList) {
  const XLSX = await import('xlsx');
  const rows = chiBoList.map((cb, i) => ({
    STT: i + 1,
    'Tên Chi bộ / Đảng bộ': cb.ten || '',
    'Bí thư': cb.biThu || '',
    'Chánh Văn phòng': cb.chanhVanPhong || '',
    'Số điện thoại': cb.soDienThoai || '',
    'Email': cb.email || '',
  }));

  const ws = XLSX.utils.json_to_sheet(rows, { header: EXPORT_HEADERS_CHIBO });
  ws['!cols'] = [
    { wch: 5 },   // STT
    { wch: 40 },  // Tên Chi bộ / Đảng bộ
    { wch: 25 },  // Bí thư
    { wch: 25 },  // Chánh Văn phòng
    { wch: 15 },  // Số điện thoại
    { wch: 30 },  // Email
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Danh Sách Chi Bộ');

  const today = new Date().toISOString().split('T')[0];
  XLSX.writeFile(wb, `DanhSachChiBo_${today}.xlsx`);
}

export async function exportImportTemplateChiBo() {
  const XLSX = await import('xlsx');
  const templateRows = [
    {
      'Tên Chi bộ / Đảng bộ': 'Chi bộ Mẫu',
      'Bí thư': 'Nguyễn Văn A',
      'Chánh Văn phòng': 'Trần Thị B',
      'Số điện thoại': '0901234567',
      'Email': 'chibo@example.com',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(templateRows, { header: IMPORT_TEMPLATE_HEADERS_CHIBO });
  ws['!cols'] = [
    { wch: 40 }, { wch: 25 }, { wch: 25 }, { wch: 15 }, { wch: 30 },
  ];

  const note = XLSX.utils.aoa_to_sheet([
    ['LƯU Ý: Điền từ hàng 2 trở đi. Tên Chi bộ / Đảng bộ là bắt buộc.'],
    IMPORT_TEMPLATE_HEADERS_CHIBO,
  ]);
  note['!cols'] = [{ wch: 40 }, { wch: 25 }, { wch: 25 }, { wch: 15 }, { wch: 30 }];
  note['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 4 } }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, note, 'Mẫu Nhập Liệu');
  XLSX.writeFile(wb, 'MauNhapLieuChiBo.xlsx');
}

export async function parseXlsxFileChiBo(file) {
  const XLSX = await import('xlsx');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });

        let sheetName = workbook.SheetNames[0];
        if (workbook.SheetNames.includes('Danh Sách Chi Bộ')) {
          sheetName = 'Danh Sách Chi Bộ';
        }
        if (workbook.SheetNames.includes('Mẫu Nhập Liệu') && workbook.SheetNames.length === 1) {
          sheetName = 'Mẫu Nhập Liệu';
        }

        const worksheet = workbook.Sheets[sheetName];
        const jsonData = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

        if (!jsonData || jsonData.length === 0) {
          reject(new Error('File không có dữ liệu!'));
          return;
        }

        const parsed = [];
        const errors = [];

        jsonData.forEach((row, idx) => {
          const keys = Object.keys(row);
          if (keys.length === 1 && String(row[keys[0]]).startsWith('LƯU Ý')) return;
          if (String(row[keys[0]]).startsWith('LƯU Ý')) return;

          const ten = String(
            row['Tên Chi bộ / Đảng bộ'] || row['Tên Chi bộ'] || row['Chi bộ'] || ''
          ).trim();
          const biThu = String(row['Bí thư'] || '').trim();
          const chanhVanPhong = String(row['Chánh Văn phòng'] || row['CVP'] || '').trim();
          const soDienThoai = String(row['Số điện thoại'] || row['SĐT'] || '').trim();
          const email = String(row['Email'] || '').trim();

          const rowNum = idx + 2;
          if (!ten) {
            errors.push(`Hàng ${rowNum}: Thiếu tên Chi bộ / Đảng bộ`);
            return;
          }

          if (parsed.some((p) => p.ten === ten)) {
            errors.push(`Hàng ${rowNum}: Tên Chi bộ "${ten}" bị trùng trong file`);
            return;
          }

          parsed.push({ ten, biThu, chanhVanPhong, soDienThoai, email });
        });

        resolve({ data: parsed, errors });
      } catch (err) {
        reject(new Error('Không thể đọc file Excel: ' + err.message));
      }
    };
    reader.onerror = () => reject(new Error('Lỗi khi đọc file!'));
    reader.readAsArrayBuffer(file);
  });
}

// =============================================
// THÀNH VIÊN (USERS) EXPORT & IMPORT
// =============================================

const EXPORT_HEADERS_USER = [
  'STT',
  'Họ tên',
  'Tên đăng nhập',
  'Email',
  'Vai trò',
  'Chi bộ / Đảng bộ',
  'Trạng thái',
  'Ngày tạo'
];

export const IMPORT_TEMPLATE_HEADERS_USER = [
  'Họ tên',
  'Tên đăng nhập',
  'Mật khẩu',
  'Email',
  'Vai trò',
  'Chi bộ / Đảng bộ'
];

export async function exportUsersToXlsx(users) {
  const XLSX = await import('xlsx');
  
  // ROLE_LABELS logic (can be hardcoded here or imported, we'll just map manually)
  const getRoleLabel = (role) => {
    if (role === 'admin') return 'Quản trị viên';
    if (role === 'bien_tap_vien') return 'Biên tập viên';
    if (role === 'thanh_vien') return 'Thành viên';
    return role;
  };

  const rows = users.map((u, i) => ({
    STT: i + 1,
    'Họ tên': u.hoTen || '',
    'Tên đăng nhập': u.username || '',
    'Email': u.email || '',
    'Vai trò': getRoleLabel(u.role),
    'Chi bộ / Đảng bộ': u.chiBoDangBo || '',
    'Trạng thái': u.active ? 'Hoạt động' : 'Vô hiệu hóa',
    'Ngày tạo': new Date(u.ngayTao).toLocaleDateString('vi-VN')
  }));

  const ws = XLSX.utils.json_to_sheet(rows, { header: EXPORT_HEADERS_USER });
  ws['!cols'] = [
    { wch: 5 },   // STT
    { wch: 25 },  // Họ tên
    { wch: 20 },  // Tên đăng nhập
    { wch: 30 },  // Email
    { wch: 20 },  // Vai trò
    { wch: 40 },  // Chi bộ
    { wch: 15 },  // Trạng thái
    { wch: 15 },  // Ngày tạo
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Danh Sach Thanh Vien');

  const today = new Date().toISOString().split('T')[0];
  XLSX.writeFile(wb, `DanhSachThanhVien_${today}.xlsx`);
}

export async function exportImportTemplateUser(chiBoDangBo = '') {
  const XLSX = await import('xlsx');
  const templateRows = [
    {
      'Họ tên': 'Nguyễn Văn A',
      'Tên đăng nhập': 'nguyenvana',
      'Mật khẩu': '123456',
      'Email': 'nguyenvana@example.com',
      'Vai trò': 'thanh_vien',
      'Chi bộ / Đảng bộ': chiBoDangBo,
    },
    {
      'Họ tên': 'Trần Thị B',
      'Tên đăng nhập': 'tranthib',
      'Mật khẩu': '123456',
      'Email': 'tranthib@example.com',
      'Vai trò': 'bien_tap_vien',
      'Chi bộ / Đảng bộ': '',
    }
  ];
  const ws = XLSX.utils.json_to_sheet(templateRows, { header: IMPORT_TEMPLATE_HEADERS_USER });
  ws['!cols'] = [
    { wch: 25 }, { wch: 20 }, { wch: 15 }, { wch: 30 }, { wch: 15 }, { wch: 40 },
  ];

  const note = XLSX.utils.aoa_to_sheet([
    ['LƯU Ý: Vai trò chỉ được điền: admin, bien_tap_vien, thanh_vien. Nếu vai trò là thanh_vien thì BẮT BUỘC phải có Tên Chi bộ / Đảng bộ.'],
    IMPORT_TEMPLATE_HEADERS_USER,
  ]);
  note['!cols'] = [{ wch: 25 }, { wch: 20 }, { wch: 15 }, { wch: 30 }, { wch: 15 }, { wch: 40 }];
  note['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, note, 'Mau Nhap Lieu');
  XLSX.writeFile(wb, 'MauNhapLieuThanhVien.xlsx');
}

export async function parseXlsxFileUser(file) {
  const XLSX = await import('xlsx');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });

        let sheetName = workbook.SheetNames[0];
        if (workbook.SheetNames.includes('Danh Sach Thanh Vien')) {
          sheetName = 'Danh Sach Thanh Vien';
        }
        if (workbook.SheetNames.includes('Mau Nhap Lieu') && workbook.SheetNames.length === 1) {
          sheetName = 'Mau Nhap Lieu';
        }

        const worksheet = workbook.Sheets[sheetName];
        const jsonData = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

        if (!jsonData || jsonData.length === 0) {
          reject(new Error('File không có dữ liệu!'));
          return;
        }

        const parsed = [];
        const errors = [];

        jsonData.forEach((row, idx) => {
          const keys = Object.keys(row);
          if (keys.length === 1 && String(row[keys[0]]).startsWith('LƯU Ý')) return;
          if (String(row[keys[0]]).startsWith('LƯU Ý')) return;

          const hoTen = String(row['Họ tên'] || row['Ho ten'] || row['Họ và Tên'] || '').trim();
          const username = String(row['Tên đăng nhập'] || row['Username'] || '').trim();
          const password = String(row['Mật khẩu'] || row['Password'] || '').trim();
          const email = String(row['Email'] || '').trim();
          const roleRaw = String(row['Vai trò'] || row['Vai tro'] || row['Role'] || '').trim().toLowerCase();
          const chiBoDangBo = String(row['Chi bộ / Đảng bộ'] || row['Chi bo'] || '').trim();

          const rowNum = idx + 2;
          
          if (!hoTen) { errors.push(`Hàng ${rowNum}: Thiếu Họ tên`); return; }
          if (!username) { errors.push(`Hàng ${rowNum}: Thiếu Tên đăng nhập`); return; }
          if (!password) { errors.push(`Hàng ${rowNum}: Thiếu Mật khẩu`); return; }
          
          let role = 'bien_tap_vien';
          if (roleRaw === 'admin' || roleRaw === 'quản trị viên') role = 'admin';
          else if (roleRaw === 'thanh_vien' || roleRaw === 'thành viên') role = 'thanh_vien';
          else if (roleRaw === 'bien_tap_vien' || roleRaw === 'biên tập viên') role = 'bien_tap_vien';
          else {
            errors.push(`Hàng ${rowNum}: Vai trò không hợp lệ (admin, bien_tap_vien, thanh_vien)`);
            return;
          }

          if (role === 'thanh_vien' && !chiBoDangBo) {
            errors.push(`Hàng ${rowNum}: Vai trò "thanh_vien" bắt buộc phải có Chi bộ / Đảng bộ`);
            return;
          }

          if (parsed.some((p) => p.username === username)) {
            errors.push(`Hàng ${rowNum}: Tên đăng nhập "${username}" bị trùng lặp trong file`);
            return;
          }

          parsed.push({ hoTen, username, password, email, role, chiBoDangBo });
        });

        resolve({ data: parsed, errors });
      } catch (err) {
        reject(new Error('Không thể đọc file Excel: ' + err.message));
      }
    };
    reader.onerror = () => reject(new Error('Lỗi khi đọc file!'));
    reader.readAsArrayBuffer(file);
  });
}
