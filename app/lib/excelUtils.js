// =============================================
// Excel Import / Export Utilities (SheetJS)
// =============================================

import { STATUSES } from './constants';
import { getApplicantStatus, getCompletionInfo } from './applicantFilters';
import {
  normalizeDateInput,
  calculateExpiryDate,
  getEffectiveExpiryDate,
  getEffectiveProbationEndDate,
  getVNTodayISO,
  getVNDateString,
} from './dateUtils';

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
  'Thời gian hết hạn',
  'Ngày Tạo Hồ Sơ',
  'Tiến Độ (%)',
  'Bước Hiện Tại',
  'Trạng Thái',
  'Ngày Hoàn Thành / Kết Nạp',
  'Giờ Cập Nhật Bước Cuối',
  'Đảng viên giúp đỡ 1',
  'Đảng viên giúp đỡ 2',
  'Ngày kết nạp (Dự bị)',
  'Hạn chuyển chính thức (12 tháng)',
  'Ngày công nhận chính thức',
  'Số QĐ / Thẻ Đảng',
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
  'Thời gian hết hạn',
];

// ---- Lấy trạng thái tổng thể ----
function getOverallStatus(applicant) {
  const st = getApplicantStatus(applicant);
  if (st === 'huy_ho_so') return 'Hồ sơ bị từ chối';
  if (st === 'hoan_thanh') return 'Hoàn thành';
  if (st === 'dang_xu_ly') return 'Đang xử lý';
  if (st === 'da_gui') return 'Đã gửi';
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
  const rows = applicants.map((a, i) => {
    const completion = getCompletionInfo(a);
    return {
      STT: i + 1,
      'Họ và Tên': a.hoTen || '',
      'Số Căn cước': a.cccd || '',
      'Ngày Sinh': normalizeDateInput(a.ngaySinh),
      'Số Điện Thoại': a.soDienThoai || '',
      Email: a.email || '',
      'Chi bộ / Đảng bộ': a.chiBoDangBo || '',
      'Thời gian học lớp nhận thức Đảng': normalizeDateInput(a.thoiGianHocNhanThucDang),
      'Thời gian hết hạn': getEffectiveExpiryDate(a),
      'Ngày Tạo Hồ Sơ': normalizeDateInput(a.ngayTao),
      'Tiến Độ (%)': getProgress(a),
      'Bước Hiện Tại': getCurrentStepLabel(a),
      'Trạng Thái': getOverallStatus(a),
      'Ngày Hoàn Thành / Kết Nạp': completion.isCompleted ? normalizeDateInput(completion.date) : '',
      'Giờ Cập Nhật Bước Cuối': completion.isCompleted ? completion.time : '',
      'Đảng viên giúp đỡ 1': a.nguoiHuongDan1 || '',
      'Đảng viên giúp đỡ 2': a.nguoiHuongDan2 || '',
      'Ngày kết nạp (Dự bị)': normalizeDateInput(a.ngayKetNapDuBi),
      'Hạn chuyển chính thức (12 tháng)': getEffectiveProbationEndDate(a),
      'Ngày công nhận chính thức': normalizeDateInput(a.ngayChuyenChinhThuc),
      'Số QĐ / Thẻ Đảng': a.soTheDangQuyetDinh || '',
    };
  });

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
    { wch: 18 },  // Thời gian hết hạn
    { wch: 16 },  // Ngày Tạo Hồ Sơ
    { wch: 12 },  // Tiến Độ (%)
    { wch: 14 },  // Bước Hiện Tại
    { wch: 16 },  // Trạng Thái
    { wch: 24 },  // Ngày Hoàn Thành / Kết Nạp
    { wch: 20 },  // Giờ Cập Nhật Bước Cuối
    { wch: 24 },  // Đảng viên giúp đỡ 1
    { wch: 24 },  // Đảng viên giúp đỡ 2
    { wch: 20 },  // Ngày kết nạp (Dự bị)
    { wch: 26 },  // Hạn chuyển chính thức (12 tháng)
    { wch: 24 },  // Ngày công nhận chính thức
    { wch: 20 },  // Số QĐ / Thẻ Đảng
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
        'Ngày Cập Nhật': normalizeDateInput(step.ngayCapNhat) || '',
        'Giờ Cập Nhật': step.gioCapNhat || '',
        'Người Cập Nhật': step.nguoiCapNhat || '',
        'Ghi Chú': step.ghiChu || '',
      });
    });
  });

  const ws2 = XLSX.utils.json_to_sheet(processRows);
  ws2['!cols'] = [
    { wch: 25 }, { wch: 16 }, { wch: 36 },
    { wch: 10 }, { wch: 55 }, { wch: 20 }, { wch: 14 }, { wch: 14 }, { wch: 22 }, { wch: 30 },
  ];

  // --- Sheet 3: Mẫu nhập liệu ---
  const templateRows = [
    {
      STT: 1,
      'Họ và Tên': 'Nguyễn Văn A',
      'Số Căn cước': '079201001234',
      'Ngày Sinh': '15/05/1998',
      'Số Điện Thoại': '0901234567',
      Email: 'example@email.com',
      'Chi bộ / Đảng bộ': 'Chi bộ khu phố 2',
      'Thời gian học lớp nhận thức Đảng': '01/04/2026',
      'Thời gian hết hạn': '01/04/2031',
    },
  ];
  const ws3 = XLSX.utils.json_to_sheet(templateRows, { header: IMPORT_TEMPLATE_HEADERS });
  ws3['!cols'] = [
    { wch: 6 }, { wch: 25 }, { wch: 16 }, { wch: 14 }, { wch: 15 },
    { wch: 28 }, { wch: 36 }, { wch: 30 }, { wch: 18 },
  ];

  // --- Workbook ---
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws1, 'Danh Sách Quần Chúng');
  XLSX.utils.book_append_sheet(wb, ws2, 'Chi Tiết Quy Trình');
  XLSX.utils.book_append_sheet(wb, ws3, 'Mẫu Nhập Liệu');

  const today = getVNTodayISO();
  const suffix = label ? `_${label}` : '';
  XLSX.writeFile(wb, `DanhSachQuanChung${suffix}_${today}.xlsx`);
}

// =============================================
// EXPORT BÁO CÁO TỔNG HỢP THEO CHI BỘ
// =============================================
export async function exportUnitSummaryToXlsx(unitRows = [], totals = null) {
  const XLSX = await import('xlsx');
  const headers = [
    'STT',
    'Chi bộ / Đảng bộ',
    'Tổng hồ sơ',
    'Chờ xử lý',
    'Đang xử lý',
    'Hoàn thành',
    'Bị từ chối',
    'Tỷ lệ hoàn thành (%)',
    'Đã học nhận thức Đảng',
    'Sắp hết hạn / Hết hạn',
    'Chỉ tiêu năm',
    'Thực đạt năm',
    'Đạt chỉ tiêu (%)',
  ];

  const rows = unitRows.map((u, idx) => ({
    STT: idx + 1,
    'Chi bộ / Đảng bộ': u.ten,
    'Tổng hồ sơ': u.total,
    'Chờ xử lý': u.choXuLy,
    'Đang xử lý': u.dangXuLy,
    'Hoàn thành': u.daHoanThanh,
    'Bị từ chối': u.daHuy,
    'Tỷ lệ hoàn thành (%)': u.completionRate,
    'Đã học nhận thức Đảng': u.daHoc,
    'Sắp hết hạn / Hết hạn': u.expiryWarning,
    'Chỉ tiêu năm': u.quotaTarget ?? 0,
    'Thực đạt năm': u.quotaActual ?? 0,
    'Đạt chỉ tiêu (%)': u.quotaPct ?? 0,
  }));

  if (totals) {
    rows.push({
      STT: '',
      'Chi bộ / Đảng bộ': 'TỔNG CỘNG',
      'Tổng hồ sơ': totals.total,
      'Chờ xử lý': totals.choXuLy,
      'Đang xử lý': totals.dangXuLy,
      'Hoàn thành': totals.daHoanThanh,
      'Bị từ chối': totals.daHuy,
      'Tỷ lệ hoàn thành (%)': totals.completionRate,
      'Đã học nhận thức Đảng': totals.daHoc,
      'Sắp hết hạn / Hết hạn': totals.expiryWarning,
      'Chỉ tiêu năm': totals.quotaTarget ?? 0,
      'Thực đạt năm': totals.quotaActual ?? 0,
      'Đạt chỉ tiêu (%)': totals.quotaPct ?? 0,
    });
  }

  const ws = XLSX.utils.json_to_sheet(rows, { header: headers });
  ws['!cols'] = [
    { wch: 6 },
    { wch: 38 },
    { wch: 13 },
    { wch: 12 },
    { wch: 12 },
    { wch: 13 },
    { wch: 12 },
    { wch: 20 },
    { wch: 24 },
    { wch: 22 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Tổng Hợp Chi Bộ');
  const today = getVNTodayISO();
  XLSX.writeFile(wb, `BaoCaoTongHopChiBo_${today}.xlsx`);
}

// =============================================
// EXPORT TEMPLATE CHỈ (file mẫu trống)
// =============================================
export async function exportImportTemplate(chiBoDangBo = '', chiBoList = []) {
  const XLSX = await import('xlsx');
  const rows = [
    ['LƯU Ý: Điền từ hàng 3 trở đi. Họ và Tên, Chi bộ / Đảng bộ là bắt buộc (xem tên chuẩn ở sheet "Danh sách Chi bộ"; nếu nhập tên Chi bộ mới chưa có, hệ thống sẽ tự động thêm mới). Định dạng ngày dd/mm/yyyy (VD: 01/04/2026).'],
    IMPORT_TEMPLATE_HEADERS,
  ];
  if (chiBoDangBo) {
    rows.push([1, '', '', '', '', '', chiBoDangBo, '', '']);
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
    { wch: 18 }, // Thời gian hết hạn
  ];
  note['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 8 } }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, note, 'Mẫu Nhập Liệu');

  // Sheet 2: Danh sách Chi bộ / Đảng bộ hiện có để người dùng copy chính xác
  const chiBoHeaders = ['STT', 'Tên Chi bộ / Đảng bộ', 'Loại đơn vị', 'Bí thư', 'Số điện thoại', 'Email'];
  const chiBoRows = [
    ['HƯỚNG DẪN: Copy chính xác tên ở cột "Tên Chi bộ / Đảng bộ" dán vào cột G của sheet "Mẫu Nhập Liệu" để tránh sai lệch tên đơn vị.'],
    chiBoHeaders,
  ];
  const sortedChiBo = [...(chiBoList || [])].sort((a, b) =>
    String(a.ten || '').localeCompare(String(b.ten || ''), 'vi')
  );
  if (sortedChiBo.length > 0) {
    sortedChiBo.forEach((cb, idx) => {
      chiBoRows.push([
        idx + 1,
        cb.ten || '',
        String(cb.ten || '').startsWith('Đảng bộ') ? 'Đảng bộ' : 'Chi bộ',
        cb.biThu || '',
        cb.soDienThoai || '',
        cb.email || '',
      ]);
    });
  } else {
    chiBoRows.push(['', 'Chưa có danh sách chi bộ', '', '', '', '']);
  }
  const chiBoSheet = XLSX.utils.aoa_to_sheet(chiBoRows);
  chiBoSheet['!cols'] = [
    { wch: 6 },
    { wch: 42 },
    { wch: 14 },
    { wch: 24 },
    { wch: 16 },
    { wch: 28 },
  ];
  chiBoSheet['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } }];
  XLSX.utils.book_append_sheet(wb, chiBoSheet, 'Danh sách Chi bộ');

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
  ngaySinh: ['ngày sinh', 'ngày sinh (yyyy-mm-dd)', 'ngày sinh (dd/mm/yyyy)', 'ngay sinh', 'năm sinh'],
  soDienThoai: ['số điện thoại', 'so dien thoai', 'sđt', 'sdt', 'điện thoại'],
  email: ['email'],
  chiBoDangBo: ['chi bộ / đảng bộ', 'chi bộ/đảng bộ', 'chi bộ', 'chi bo / dang bo', 'chi bo'],
  thoiGianHocNhanThucDang: [
    'thời gian học lớp nhận thức đảng',
    'thoi gian hoc lop nhan thuc dang',
    'học lớp nhận thức đảng',
  ],
  thoiGianHetHanNhanThucDang: [
    'thời gian hết hạn',
    'thời gian hết hạn nhận thức đảng',
    'ngày hết hạn',
    'hết hạn',
    'thoi gian het han',
    'ngay het han',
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
    } else if (workbook.SheetNames.includes('Mẫu Nhập Liệu')) {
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
      const ngaySinh = normalizeDateInput(getVal('ngaySinh'));
      const soDienThoai = getVal('soDienThoai');
      const email = getVal('email');
      const chiBoDangBo = getVal('chiBoDangBo');
      const thoiGianHocNhanThucDang = normalizeDateInput(getVal('thoiGianHocNhanThucDang'));
      const rawHetHan = normalizeDateInput(getVal('thoiGianHetHanNhanThucDang'));
      const thoiGianHetHanNhanThucDang = rawHetHan || calculateExpiryDate(thoiGianHocNhanThucDang);

      // Bỏ qua dòng hoàn toàn trống
      const hasAnyData = [
        hoTen, cccd, ngaySinh, soDienThoai, email, chiBoDangBo,
        thoiGianHocNhanThucDang, thoiGianHetHanNhanThucDang,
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
        thoiGianHetHanNhanThucDang,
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

  const today = getVNTodayISO();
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
    'Ngày tạo': getVNDateString(u.ngayTao) || u.ngayTao || ''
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

  const today = getVNTodayISO();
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

// =============================================
// EXPORT SỔ THEO DÕI PHÁT TRIỂN ĐẢNG (4 SHEETS)
// =============================================
export async function exportPartyLedgerWorkbookToXlsx(applicants = [], unitRows = [], quotaData = null) {
  const XLSX = await import('xlsx');
  const today = getVNTodayISO();

  const approved = (applicants || []).filter((a) => a.trangThaiDuyet !== 'tu_choi');
  const officialList = [];
  const probationList = [];
  const prospectList = [];

  for (const a of approved) {
    const pm = getProbationMeta(a);
    if (a.ngayChuyenChinhThuc || pm.status === 'official') {
      officialList.push(a);
    } else if (a.ngayKetNapDuBi || pm.isProbationary) {
      probationList.push(a);
    } else {
      prospectList.push(a);
    }
  }

  const mapProspect = (a, idx) => ({
    STT: idx + 1,
    'Họ và Tên': a.hoTen || '',
    'CCCD': a.cccd || '',
    'Ngày sinh': normalizeDateInput(a.ngaySinh),
    'Số điện thoại': a.soDienThoai || '',
    'Chi bộ / Đảng bộ': a.chiBoDangBo || '',
    'Ngày học NTĐ': normalizeDateInput(a.thoiGianHocNhanThucDang),
    'Hạn NTĐ': getEffectiveExpiryDate(a),
    'Đảng viên giúp đỡ 1': a.nguoiHuongDan1 || '',
    'Đảng viên giúp đỡ 2': a.nguoiHuongDan2 || '',
    'Bước hiện tại': getCurrentStepLabel(a),
    'Tiến độ (%)': getProgress(a),
  });

  const mapProbation = (a, idx) => {
    const pm = getProbationMeta(a);
    return {
      STT: idx + 1,
      'Họ và Tên': a.hoTen || '',
      'CCCD': a.cccd || '',
      'Ngày sinh': normalizeDateInput(a.ngaySinh),
      'Chi bộ / Đảng bộ': a.chiBoDangBo || '',
      'Ngày kết nạp dự bị': normalizeDateInput(a.ngayKetNapDuBi),
      'Dự kiến đủ 12 tháng': getEffectiveProbationEndDate(a),
      'Số ngày còn lại': pm.daysRemaining ?? '',
      'Số QĐ / Thẻ Đảng': a.soTheDangQuyetDinh || '',
      'ĐV giúp đỡ 1': a.nguoiHuongDan1 || '',
      'ĐV giúp đỡ 2': a.nguoiHuongDan2 || '',
    };
  };

  const mapOfficial = (a, idx) => ({
    STT: idx + 1,
    'Họ và Tên': a.hoTen || '',
    'CCCD': a.cccd || '',
    'Ngày sinh': normalizeDateInput(a.ngaySinh),
    'Chi bộ / Đảng bộ': a.chiBoDangBo || '',
    'Ngày kết nạp dự bị': normalizeDateInput(a.ngayKetNapDuBi),
    'Ngày công nhận chính thức': normalizeDateInput(a.ngayChuyenChinhThuc),
    'Số QĐ / Thẻ Đảng': a.soTheDangQuyetDinh || '',
    'ĐV giúp đỡ 1': a.nguoiHuongDan1 || '',
    'ĐV giúp đỡ 2': a.nguoiHuongDan2 || '',
  });

  const quotaMap = new Map((quotaData?.rows || []).map((r) => [r.chiBoDangBo, r]));
  const mapUnit = (u, idx) => {
    const q = quotaMap.get(u.ten);
    const target = q?.targetCount ?? u.quotaTarget ?? 0;
    const actual = q?.actualCount ?? u.quotaActual ?? 0;
    const pct = target > 0 ? Math.round((actual / target) * 100) : 0;
    return {
      STT: idx + 1,
      'Chi bộ / Đảng bộ': u.ten,
      'Tổng hồ sơ': u.total,
      'Đang bồi dưỡng': u.dangXuLy + u.choXuLy,
      'Hoàn thành': u.daHoanThanh,
      'Chỉ tiêu năm': target,
      'Thực đạt năm': actual,
      'Đạt chỉ tiêu (%)': target > 0 ? `${pct}%` : 'Chưa giao',
    };
  };

  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.json_to_sheet(prospectList.map(mapProspect));
  const ws2 = XLSX.utils.json_to_sheet(probationList.map(mapProbation));
  const ws3 = XLSX.utils.json_to_sheet(officialList.map(mapOfficial));
  const ws4 = XLSX.utils.json_to_sheet((unitRows || []).map(mapUnit));

  XLSX.utils.book_append_sheet(wb, ws1, '1.Quần chúng ưu tú');
  XLSX.utils.book_append_sheet(wb, ws2, '2.Đảng viên dự bị');
  XLSX.utils.book_append_sheet(wb, ws3, '3.Chính thức');
  XLSX.utils.book_append_sheet(wb, ws4, '4.Chỉ tiêu Chi bộ');

  XLSX.writeFile(wb, `SoTheoDoiPhatTrienDang_4Sheet_${today}.xlsx`);
}
