// =============================================
// Native .docx Generator — Compliant with Hướng dẫn số 05-HD/VPTW
// (Thể thức và kỹ thuật trình bày văn bản của Đảng)
// Lazy-loads the `docx` package only when exporting a document.
// =============================================

const FONT_NAME = 'Times New Roman';
const COLOR_BLACK = '000000';

function cleanLineText(line) {
  return String(line || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/, '')
    .trim();
}

/**
 * Parse editable plain-text report body into formatted OpenXML paragraphs
 * compliant with Hướng dẫn 05-HD/VPTW:
 * - Times New Roman, 14pt (28 half-points), black
 * - Line spacing: Exactly 20pt (400 twips, within 18pt–22pt range)
 * - Space between paragraphs >= 6pt (120 twips)
 * - First line indent: 10mm (567 twips)
 */
function buildBodyParagraphs(reportText, docxMod) {
  const { AlignmentType, LineRuleType, Paragraph, TextRun, convertMillimetersToTwip } = docxMod;
  const rawLines = String(reportText || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];

  for (const raw of rawLines) {
    const line = cleanLineText(raw);
    if (!line || line === '---') continue;

    const isRomanHeading = /^[IVX]+\.\s+/.test(line);
    const isNumberedItem = /^\d+\.\s+/.test(line);
    const isBullet = /^[-•]\s+/.test(line);

    if (isRomanHeading) {
      out.push(
        new Paragraph({
          alignment: AlignmentType.LEFT,
          keepNext: true,
          indent: { firstLine: convertMillimetersToTwip(10) },
          spacing: {
            before: 180,
            after: 120,
            line: 400,
            lineRule: LineRuleType.EXACT,
          },
          children: [
            new TextRun({
              text: line.toUpperCase(),
              font: FONT_NAME,
              size: 28,
              bold: true,
              color: COLOR_BLACK,
            }),
          ],
        })
      );
      continue;
    }

    if (isNumberedItem) {
      // Bold numbered subheading; if inline colon exists ("1. Tiêu đề: Nội dung"), bold only up to ':'
      const colonIdx = line.indexOf(':');
      const hasInlineDetail = colonIdx > 0 && colonIdx < 80 && colonIdx < line.length - 2;

      const children = hasInlineDetail
        ? [
            new TextRun({
              text: line.slice(0, colonIdx + 1),
              font: FONT_NAME,
              size: 28,
              bold: true,
              color: COLOR_BLACK,
            }),
            new TextRun({
              text: line.slice(colonIdx + 1),
              font: FONT_NAME,
              size: 28,
              color: COLOR_BLACK,
            }),
          ]
        : [
            new TextRun({
              text: line,
              font: FONT_NAME,
              size: 28,
              bold: true,
              color: COLOR_BLACK,
            }),
          ];

      out.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          keepNext: !hasInlineDetail,
          indent: { firstLine: convertMillimetersToTwip(10) },
          spacing: {
            before: 140,
            after: 100,
            line: 400,
            lineRule: LineRuleType.EXACT,
          },
          children,
        })
      );
      continue;
    }

    if (isBullet) {
      const normalized = `- ${line.replace(/^[-•]\s+/, '')}`;
      out.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          indent: {
            firstLine: convertMillimetersToTwip(10),
          },
          spacing: {
            before: 80,
            after: 100,
            line: 400,
            lineRule: LineRuleType.EXACT,
          },
          children: [
            new TextRun({
              text: normalized,
              font: FONT_NAME,
              size: 28,
              color: COLOR_BLACK,
            }),
          ],
        })
      );
      continue;
    }

    out.push(
      new Paragraph({
        alignment: AlignmentType.JUSTIFIED,
        indent: { firstLine: convertMillimetersToTwip(10) },
        spacing: {
          before: 100,
          after: 120,
          line: 400,
          lineRule: LineRuleType.EXACT,
        },
        children: [
          new TextRun({
            text: line,
            font: FONT_NAME,
            size: 28,
            color: COLOR_BLACK,
          }),
        ],
      })
    );
  }

  return out;
}

export async function generatePartyReportDocxBlob({ reportText, docMeta = {}, periodLabel = '', buildExtraChildren = null }) {
  const docxMod = await import('docx');
  const {
    AlignmentType,
    BorderStyle,
    Document,
    Header,
    LineRuleType,
    Packer,
    PageNumber,
    Paragraph,
    Table,
    TableCell,
    TableLayoutType,
    TableRow,
    TextRun,
    WidthType,
    convertMillimetersToTwip,
  } = docxMod;

  const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: 'auto' };
  const NO_CELL_BORDERS = {
    top: NO_BORDER,
    bottom: NO_BORDER,
    left: NO_BORDER,
    right: NO_BORDER,
  };
  const NO_TABLE_BORDERS = {
    top: NO_BORDER,
    bottom: NO_BORDER,
    left: NO_BORDER,
    right: NO_BORDER,
    insideHorizontal: NO_BORDER,
    insideVertical: NO_BORDER,
  };

  const meta = {
    parentOrg: docMeta.parentOrg || 'ĐẢNG ỦY PHƯỜNG CHÁNH HƯNG',
    issuingOrg: docMeta.issuingOrg || 'BAN XÂY DỰNG ĐẢNG',
    docNumber: docMeta.docNumber || 'Số     -BC/BXDĐ',
    placeAndDate: docMeta.placeAndDate || 'Phường Chánh Hưng, ngày ... tháng ... năm ...',
    docType: docMeta.docType || 'BÁO CÁO',
    trichYeu:
      docMeta.trichYeu ||
      `tình hình công tác phát triển Đảng ${periodLabel ? periodLabel.toLowerCase() : ''}`.trim(),
    noiNhan: Array.isArray(docMeta.noiNhan) && docMeta.noiNhan.length > 0
      ? docMeta.noiNhan
      : [
          'Thường trực Đảng ủy phường (để báo cáo),',
          'Các Chi bộ trực thuộc (để phối hợp thực hiện),',
          'Lưu Văn phòng.',
        ],
    signerHeader: docMeta.signerHeader || 'T/L BAN THƯỜNG VỤ',
    signerRole: docMeta.signerRole || 'TRƯỞNG BAN XÂY DỰNG ĐẢNG',
    signerName: docMeta.signerName || '',
  };

  // Printable width on A4 (210mm) with left 30mm + right 15mm = 165mm
  const leftColW = convertMillimetersToTwip(76);
  const rightColW = convertMillimetersToTwip(89);

  // Header Table (Left: Issuing Org + * + Number | Right: ĐẢNG CỘNG SẢN VIỆT NAM + rule + Place/Date)
  const headerTable = new Table({
    width: { size: convertMillimetersToTwip(165), type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: leftColW, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 20, line: 320, lineRule: LineRuleType.EXACT },
                children: [
                  new TextRun({
                    text: meta.parentOrg.toUpperCase(),
                    font: FONT_NAME,
                    size: 24, // 12pt
                    color: COLOR_BLACK,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 20, line: 320, lineRule: LineRuleType.EXACT },
                children: [
                  new TextRun({
                    text: meta.issuingOrg.toUpperCase(),
                    font: FONT_NAME,
                    size: 26, // 13pt bold
                    bold: true,
                    color: COLOR_BLACK,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 40, line: 260, lineRule: LineRuleType.EXACT },
                children: [
                  new TextRun({
                    text: '*',
                    font: FONT_NAME,
                    size: 26,
                    color: COLOR_BLACK,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 60, line: 320, lineRule: LineRuleType.EXACT },
                children: [
                  new TextRun({
                    text: meta.docNumber,
                    font: FONT_NAME,
                    size: 26, // 13pt
                    color: COLOR_BLACK,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: rightColW, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                // Horizontal line matching exact width of "ĐẢNG CỘNG SẢN VIỆT NAM" (~70mm inside 89mm cell)
                indent: {
                  left: convertMillimetersToTwip(9.5),
                  right: convertMillimetersToTwip(9.5),
                },
                border: {
                  bottom: {
                    style: BorderStyle.SINGLE,
                    size: 6,
                    color: COLOR_BLACK,
                    space: 3,
                  },
                },
                spacing: { after: 100, line: 340, lineRule: LineRuleType.EXACT },
                children: [
                  new TextRun({
                    text: 'ĐẢNG CỘNG SẢN VIỆT NAM',
                    font: FONT_NAME,
                    size: 28, // 14pt bold per 05-HD/VPTW
                    bold: true,
                    color: COLOR_BLACK,
                  }),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 60, after: 60, line: 320, lineRule: LineRuleType.EXACT },
                children: [
                  new TextRun({
                    text: meta.placeAndDate,
                    font: FONT_NAME,
                    size: 28, // 14pt italic per 05-HD/VPTW
                    italics: true,
                    color: COLOR_BLACK,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  // Document Type ("BÁO CÁO") + Abstract ("Trích yếu") + centered rule
  const titleParagraphs = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 280, after: 40, line: 360, lineRule: LineRuleType.EXACT },
      children: [
        new TextRun({
          text: meta.docType.toUpperCase(),
          font: FONT_NAME,
          size: 28, // 14pt bold
          bold: true,
          color: COLOR_BLACK,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      indent: {
        left: convertMillimetersToTwip(18),
        right: convertMillimetersToTwip(18),
      },
      spacing: { after: 80, line: 360, lineRule: LineRuleType.EXACT },
      children: [
        new TextRun({
          text: meta.trichYeu,
          font: FONT_NAME,
          size: 28, // 14pt bold
          bold: true,
          color: COLOR_BLACK,
        }),
      ],
    }),
    // Short centered horizontal divider under abstract
    new Paragraph({
      alignment: AlignmentType.CENTER,
      indent: {
        left: convertMillimetersToTwip(60),
        right: convertMillimetersToTwip(60),
      },
      border: {
        bottom: {
          style: BorderStyle.SINGLE,
          size: 6,
          color: COLOR_BLACK,
          space: 2,
        },
      },
      spacing: { before: 0, after: 220, line: 120, lineRule: LineRuleType.EXACT },
      children: [new TextRun({ text: '', size: 16 })],
    }),
  ];

  // Footer Signature + Nơi nhận Table (2 columns)
  const footerLeftW = convertMillimetersToTwip(82);
  const footerRightW = convertMillimetersToTwip(83);

  const noiNhanParagraphs = [
    new Paragraph({
      spacing: { after: 60, line: 300, lineRule: LineRuleType.EXACT },
      children: [
        new TextRun({
          text: 'Nơi nhận:',
          font: FONT_NAME,
          size: 24, // 12pt bold italic
          bold: true,
          italics: true,
          color: COLOR_BLACK,
        }),
      ],
    }),
    ...meta.noiNhan.map((item, idx) => {
      const cleaned = cleanLineText(item).replace(/^[-•]\s+/, '');
      const isLast = idx === meta.noiNhan.length - 1;
      const punctuated = isLast
        ? cleaned.replace(/[,;.]?$/, '.')
        : cleaned.replace(/[,;.]?$/, ',');
      return new Paragraph({
        spacing: { after: 40, line: 280, lineRule: LineRuleType.EXACT },
        children: [
          new TextRun({
            text: `- ${punctuated}`,
            font: FONT_NAME,
            size: 22, // 11pt per 05-HD/VPTW
            color: COLOR_BLACK,
          }),
        ],
      });
    }),
  ];

  const signatureParagraphs = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40, line: 340, lineRule: LineRuleType.EXACT },
      children: [
        new TextRun({
          text: meta.signerHeader.toUpperCase(),
          font: FONT_NAME,
          size: 26, // 13pt bold
          bold: true,
          color: COLOR_BLACK,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 80, line: 340, lineRule: LineRuleType.EXACT },
      children: [
        new TextRun({
          text: meta.signerRole.toUpperCase(),
          font: FONT_NAME,
          size: 26, // 13pt bold
          bold: true,
          color: COLOR_BLACK,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 900, after: 40, line: 320, lineRule: LineRuleType.EXACT },
      children: [
        new TextRun({
          text: meta.signerName || '(Ký, ghi rõ họ tên)',
          font: FONT_NAME,
          size: meta.signerName ? 28 : 24,
          bold: Boolean(meta.signerName),
          italics: !meta.signerName,
          color: COLOR_BLACK,
        }),
      ],
    }),
  ];

  const signatureTable = new Table({
    width: { size: convertMillimetersToTwip(165), type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    borders: NO_TABLE_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: footerLeftW, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            children: noiNhanParagraphs,
          }),
          new TableCell({
            width: { size: footerRightW, type: WidthType.DXA },
            borders: NO_CELL_BORDERS,
            children: signatureParagraphs,
          }),
        ],
      }),
    ],
  });

  const bodyParagraphs = buildBodyParagraphs(reportText, docxMod);
  const extraChildren = typeof buildExtraChildren === 'function' ? buildExtraChildren(docxMod) || [] : [];

  const doc = new Document({
    creator: 'Hệ thống Xây dựng Đảng — Phường Chánh Hưng',
    title: `${meta.docType} ${meta.trichYeu}`,
    styles: {
      default: {
        document: {
          run: {
            font: FONT_NAME,
            size: 28,
            color: COLOR_BLACK,
          },
        },
      },
    },
    sections: [
      {
        properties: {
          titlePage: true,
          page: {
            size: {
              width: convertMillimetersToTwip(210),
              height: convertMillimetersToTwip(297),
            },
            margin: {
              top: convertMillimetersToTwip(20),
              bottom: convertMillimetersToTwip(20),
              left: convertMillimetersToTwip(30),
              right: convertMillimetersToTwip(15),
              header: convertMillimetersToTwip(10),
              footer: convertMillimetersToTwip(10),
            },
          },
        },
        headers: {
          first: new Header({ children: [] }),
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    font: FONT_NAME,
                    size: 24, // 12pt
                    color: COLOR_BLACK,
                  }),
                ],
              }),
            ],
          }),
        },
        children: [
          headerTable,
          ...titleParagraphs,
          ...bodyParagraphs,
          ...extraChildren,
          new Paragraph({ spacing: { before: 240, after: 0 }, children: [] }),
          signatureTable,
        ],
      },
    ],
  });

  return Packer.toBlob(doc);
}

// =============================================
// Per-Applicant 05-HD/VPTW Official Document Templates
// =============================================
export const APPLICANT_DOCX_TEMPLATES = [
  {
    value: 'tham_tra_ly_lich',
    label: '📄 Công văn đề nghị thẩm tra, xác minh lý lịch',
    docType: 'CÔNG VĂN',
    defaultDocNumber: 'Số     -CV/BXDĐ',
    defaultSignerHeader: 'T/L BAN THƯỜNG VỤ',
    defaultSignerRole: 'TRƯỞNG BAN XÂY DỰNG ĐẢNG',
  },
  {
    value: 'phan_cong_giup_do',
    label: '🤝 Quyết định phân công Đảng viên giúp đỡ người vào Đảng',
    docType: 'QUYẾT ĐỊNH',
    defaultDocNumber: 'Số     -QĐ/CB',
    defaultSignerHeader: 'T/M CHI BỘ',
    defaultSignerRole: 'BÍ THƯ CHI BỘ',
  },
  {
    value: 'nghi_quyet_ket_nap',
    label: '📜 Nghị quyết Chi bộ đề nghị kết nạp Đảng viên mới',
    docType: 'NGHỊ QUYẾT',
    defaultDocNumber: 'Số     -NQ/CB',
    defaultSignerHeader: 'T/M CHI BỘ',
    defaultSignerRole: 'BÍ THƯ CHI BỘ',
  },
  {
    value: 'nghi_quyet_chinh_thuc',
    label: '⭐ Nghị quyết Chi bộ đề nghị công nhận Đảng viên chính thức',
    docType: 'NGHỊ QUYẾT',
    defaultDocNumber: 'Số     -NQ/CB',
    defaultSignerHeader: 'T/M CHI BỘ',
    defaultSignerRole: 'BÍ THƯ CHI BỘ',
  },
  {
    value: 'giay_gioi_thieu_shd',
    label: '🔄 Giấy giới thiệu / Trao đổi chuyển sinh hoạt Đảng',
    docType: 'GIẤY GIỚI THIỆU',
    defaultDocNumber: 'Số     -GGT/ĐU',
    defaultSignerHeader: 'T/M BAN THƯỜNG VỤ',
    defaultSignerRole: 'PHÓ BÍ THƯ THƯỜNG TRỰC',
  },
  {
    value: 'don_doc_chi_bo',
    label: '⏰ Công văn đôn đốc Chi bộ hoàn thiện hồ sơ',
    docType: 'CÔNG VĂN',
    defaultDocNumber: 'Số     -CV/BXDĐ',
    defaultSignerHeader: 'T/L BAN THƯỜNG VỤ',
    defaultSignerRole: 'TRƯỞNG BAN XÂY DỰNG ĐẢNG',
  },
  {
    value: 'to_trinh_ket_nap',
    label: '🎖️ Tờ trình đề nghị kết nạp / chuyển chính thức',
    docType: 'TỜ TRÌNH',
    defaultDocNumber: 'Số     -TTr/CB',
    defaultSignerHeader: 'T/M CHI ỦY',
    defaultSignerRole: 'BÍ THƯ CHI BỘ',
  },
];

function getVNDateFieldsNow() {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date());
    const [d, m, y] = parts.split('/');
    return `Phường Chánh Hưng, ngày ${d} tháng ${m} năm ${y}`;
  } catch {
    return 'Phường Chánh Hưng, ngày ... tháng ... năm ...';
  }
}

export function buildApplicantDocxDefaultContent(templateType, applicant = {}, chiBoInfo = null) {
  const tpl = APPLICANT_DOCX_TEMPLATES.find((t) => t.value === templateType) || APPLICANT_DOCX_TEMPLATES[0];
  const placeAndDate = getVNDateFieldsNow();
  const hoTen = applicant.hoTen || '................................';
  const ngaySinh = applicant.ngaySinh || '.../.../......';
  const cccd = applicant.cccd || '....................';
  const chiBoName = applicant.chiBoDangBo || chiBoInfo?.ten || 'Chi bộ trực thuộc';
  const biThu = chiBoInfo?.biThu || '';
  const mentors = [applicant.nguoiHuongDan1, applicant.nguoiHuongDan2].filter(Boolean).join(' và ') || '................................';
  const hocNtd = applicant.thoiGianHocNhanThucDang || '............';
  const hetHanNtd = applicant.thoiGianHetHanNhanThucDang || '............';

  const quyTrinh = [...(applicant.quyTrinh || [])].sort((a, b) => (a.soThuTu || 0) - (b.soThuTu || 0));
  const activeStep = quyTrinh.find((s) => s.trangThai !== 'da_nhan_phan_hoi');
  const stepLabel = activeStep ? `Bước ${activeStep.soThuTu}/${quyTrinh.length}: ${activeStep.tenQuyTrinh}` : 'Hoàn thành quy trình';

  if (templateType === 'don_doc_chi_bo') {
    return {
      docMeta: {
        parentOrg: 'ĐẢNG ỦY PHƯỜNG CHÁNH HƯNG',
        issuingOrg: 'BAN XÂY DỰNG ĐẢNG',
        docNumber: tpl.defaultDocNumber,
        placeAndDate,
        docType: tpl.docType,
        trichYeu: `về việc đôn đốc hoàn thiện hồ sơ phát triển Đảng đối với quần chúng ${hoTen}`,
        noiNhan: [
          `Cấp ủy ${chiBoName} (để thực hiện),`,
          'Thường trực Đảng ủy phường (để báo cáo),',
          'Lưu Văn phòng.',
        ],
        signerHeader: tpl.defaultSignerHeader,
        signerRole: tpl.defaultSignerRole,
        signerName: '',
      },
      bodyText: [
        `Kính gửi: Cấp ủy ${chiBoName}${biThu ? ` (Đồng chí Bí thư ${biThu})` : ''}.`,
        '',
        `Qua rà soát tiến độ thực hiện quy trình bồi dưỡng, kết nạp Đảng viên trên hệ thống theo dõi của Đảng ủy phường Chánh Hưng, Ban Xây dựng Đảng thông tin đến Chi bộ tình trạng hồ sơ của quần chúng ưu tú như sau:`,
        `1. Thông tin hồ sơ cần đôn đốc:`,
        `- Họ và tên: ${hoTen} (Sinh ngày: ${ngaySinh}; CCCD: ${cccd}).`,
        `- Đơn vị sinh hoạt/công tác: ${chiBoName}.`,
        `- Giấy chứng nhận bồi dưỡng Nhận thức về Đảng: Ngày cấp ${hocNtd}, thời hạn đến ${hetHanNtd}.`,
        `- Tiến độ hiện tại: Đang dừng tại ${stepLabel}.`,
        `2. Đề nghị Cấp ủy Chi bộ phối hợp thực hiện:`,
        `- Khẩn trương kiểm tra, bổ sung đầy đủ các thành phần hồ sơ còn thiếu theo quy định Điều lệ Đảng và Hướng dẫn thi hành Điều lệ Đảng.`,
        `- Phân công cấp ủy viên và Đảng viên chính thức giúp đỡ (${mentors}) đôn đốc hoàn thiện biểu mẫu, biên bản họp xét đúng thời hạn để không ảnh hưởng đến hiệu lực Giấy chứng nhận Nhận thức về Đảng.`,
        `- Kết quả gửi về Ban Xây dựng Đảng phường qua hệ thống trực tuyến hoặc trực tiếp tại Văn phòng Đảng ủy phường để tổng hợp, trình Ban Thường vụ xem xét theo quy định.`,
      ].join('\n'),
    };
  }

  if (templateType === 'to_trinh_ket_nap') {
    const isProbationReady = Boolean(applicant.ngayKetNapDuBi);
    const titleSuffix = isProbationReady
      ? `về việc đề nghị công nhận Đảng viên chính thức cho đồng chí ${hoTen}`
      : `về việc đề nghị xem xét kết nạp quần chúng ${hoTen} vào Đảng Cộng sản Việt Nam`;

    return {
      docMeta: {
        parentOrg: 'ĐẢNG ỦY PHƯỜNG CHÁNH HƯNG',
        issuingOrg: chiBoName.toUpperCase(),
        docNumber: tpl.defaultDocNumber,
        placeAndDate,
        docType: tpl.docType,
        trichYeu: titleSuffix,
        noiNhan: [
          'Ban Thường vụ Đảng ủy phường Chánh Hưng,',
          'Ban Xây dựng Đảng phường (để thẩm định),',
          'Lưu Chi bộ.',
        ],
        signerHeader: tpl.defaultSignerHeader,
        signerRole: tpl.defaultSignerRole,
        signerName: biThu,
      },
      bodyText: [
        `Kính gửi: Ban Thường vụ Đảng ủy phường Chánh Hưng.`,
        '',
        `Căn cứ Điều lệ Đảng Cộng sản Việt Nam và các quy định, hướng dẫn của Trung ương về công tác phát triển Đảng viên; căn cứ Nghị quyết cuộc họp Chi bộ ${chiBoName}, Chi bộ kính trình Ban Thường vụ Đảng ủy phường xem xét:`,
        `1. Thông tin nhân sự đề nghị:`,
        `- Họ và tên: ${hoTen} — Sinh ngày: ${ngaySinh} — Số CCCD: ${cccd}.`,
        `- Ngày học lớp Bồi dưỡng Nhận thức về Đảng: ${hocNtd} (Giá trị đến ${hetHanNtd}).`,
        `- Đảng viên chính thức theo dõi, giúp đỡ: ${mentors}.`,
        isProbationReady
          ? `- Ngày Lễ kết nạp vào Đảng (Dự bị): ${applicant.ngayKetNapDuBi}; Dự kiến đủ 12 tháng thử thách: ${applicant.ngayChuyenChinhThucDuKien || '............'}${applicant.soTheDangQuyetDinh ? `; Số Quyết định/Thẻ Đảng: ${applicant.soTheDangQuyetDinh}` : ''}.`
          : `- Tình trạng hồ sơ: Đã hoàn tất thẩm tra lý lịch, lấy ý kiến nhận xét nơi cư trú, đoàn thể và biểu quyết tán thành của Chi bộ.`,
        `2. Kiến nghị của Chi bộ:`,
        isProbationReady
          ? `- Kính đề nghị Ban Thường vụ Đảng ủy phường xem xét, ra quyết định công nhận Đảng viên chính thức đối với đồng chí ${hoTen} theo đúng thời hạn quy định.`
          : `- Kính đề nghị Ban Thường vụ Đảng ủy phường xem xét, thẩm định và ra Quyết định kết nạp quần chúng ưu tú ${hoTen} vào Đảng Cộng sản Việt Nam.`,
      ].join('\n'),
    };
  }

  if (templateType === 'phan_cong_giup_do') {
    const m1 = applicant.nguoiHuongDan1 || '................................';
    const m2 = applicant.nguoiHuongDan2 || '................................';
    return {
      docMeta: {
        parentOrg: 'ĐẢNG ỦY PHƯỜNG CHÁNH HƯNG',
        issuingOrg: chiBoName.toUpperCase(),
        docNumber: tpl.defaultDocNumber,
        placeAndDate,
        docType: tpl.docType,
        trichYeu: `về việc phân công Đảng viên chính thức giúp đỡ người xin vào Đảng đối với quần chúng ${hoTen}`,
        noiNhan: [
          'Ban Xây dựng Đảng Đảng ủy phường (để báo cáo),',
          `Các đồng chí ${m1}, ${m2} (để thực hiện),`,
          `Quần chúng ${hoTen},`,
          'Lưu Chi bộ.',
        ],
        signerHeader: tpl.defaultSignerHeader,
        signerRole: tpl.defaultSignerRole,
        signerName: biThu,
      },
      bodyText: [
        `Căn cứ Điều lệ Đảng Cộng sản Việt Nam và Quy định thi hành Điều lệ Đảng; căn cứ Nghị quyết cuộc họp Chi bộ ${chiBoName} về việc bồi dưỡng, tạo nguồn kết nạp Đảng viên mới:`,
        `CHI BỘ ${chiBoName.toUpperCase()} QUYẾT ĐỊNH:`,
        `1. Phân công Đảng viên chính thức theo dõi, giúp đỡ quần chúng ưu tú:`,
        `- Họ và tên quần chúng được giúp đỡ: ${hoTen} (Sinh ngày: ${ngaySinh}; CCCD: ${cccd}).`,
        `- Giấy chứng nhận bồi dưỡng Nhận thức về Đảng ngày: ${hocNtd} (Giá trị đến ${hetHanNtd}).`,
        `- Phân công đồng chí 1: ${m1} — Đảng viên chính thức.`,
        `- Phân công đồng chí 2: ${m2} — Đảng viên chính thức.`,
        `2. Trách nhiệm của Đảng viên được phân công:`,
        `- Thường xuyên giáo dục, giúp đỡ quần chúng ${hoTen} về lập trường tư tưởng, rèn luyện phẩm chất đạo đức, lối sống và hoàn thành tốt nhiệm vụ được giao.`,
        `- Báo cáo định kỳ tại các kỳ sinh hoạt Chi bộ và viết Giấy giới thiệu người vào Đảng đúng quy định khi quần chúng đủ điều kiện kết nạp.`,
      ].join('\n'),
    };
  }

  if (templateType === 'nghi_quyet_ket_nap') {
    return {
      docMeta: {
        parentOrg: 'ĐẢNG ỦY PHƯỜNG CHÁNH HƯNG',
        issuingOrg: chiBoName.toUpperCase(),
        docNumber: tpl.defaultDocNumber,
        placeAndDate,
        docType: tpl.docType,
        trichYeu: `đề nghị kết nạp quần chúng ${hoTen} vào Đảng Cộng sản Việt Nam`,
        noiNhan: [
          'Ban Thường vụ Đảng ủy phường Chánh Hưng (để xem xét, quyết định),',
          'Ban Xây dựng Đảng phường (để thẩm định),',
          'Lưu Chi bộ.',
        ],
        signerHeader: tpl.defaultSignerHeader,
        signerRole: tpl.defaultSignerRole,
        signerName: biThu,
      },
      bodyText: [
        `Hôm nay, tại buổi sinh hoạt Chi bộ ${chiBoName}, với tổng số ........ Đảng viên chính thức được triệu tập, có mặt ........ đồng chí (vắng mặt ........ đồng chí có lý do).`,
        `Sau khi nghe đồng chí Bí thư Chi bộ trình bày hồ sơ, báo cáo kết quả thẩm tra lý lịch và lời giới thiệu của 02 Đảng viên chính thức (${mentors}), Chi bộ tiến hành thảo luận và biểu quyết về việc đề nghị kết nạp vào Đảng đối với:`,
        `1. Thông tin người xin vào Đảng:`,
        `- Họ và tên: ${hoTen} — Sinh ngày: ${ngaySinh} — Số CCCD: ${cccd}.`,
        `- Học lớp Nhận thức về Đảng ngày: ${hocNtd} (Hạn đến ${hetHanNtd}).`,
        `2. Kết quả biểu quyết của Chi bộ:`,
        `- Số Đảng viên chính thức tán thành: ......../........ đồng chí (đạt tỷ lệ ........%).`,
        `- Số Đảng viên chính thức không tán thành: ........ đồng chí (lý do nếu có: ....................).`,
        `3. Quyết nghị:`,
        `- Chi bộ ${chiBoName} thống nhất đề nghị Đảng ủy phường Chánh Hưng và Ban Thường vụ Đảng ủy xem xét, ra Quyết định kết nạp quần chúng ${hoTen} vào Đảng Cộng sản Việt Nam theo quy định của Điều lệ Đảng./.`,
      ].join('\n'),
    };
  }

  if (templateType === 'nghi_quyet_chinh_thuc') {
    return {
      docMeta: {
        parentOrg: 'ĐẢNG ỦY PHƯỜNG CHÁNH HƯNG',
        issuingOrg: chiBoName.toUpperCase(),
        docNumber: tpl.defaultDocNumber,
        placeAndDate,
        docType: tpl.docType,
        trichYeu: `đề nghị công nhận Đảng viên chính thức cho đồng chí ${hoTen}`,
        noiNhan: [
          'Ban Thường vụ Đảng ủy phường Chánh Hưng (để xem xét, quyết định),',
          'Ban Xây dựng Đảng phường (để thẩm định),',
          'Lưu Chi bộ.',
        ],
        signerHeader: tpl.defaultSignerHeader,
        signerRole: tpl.defaultSignerRole,
        signerName: biThu,
      },
      bodyText: [
        `Hôm nay, tại cuộc họp Chi bộ ${chiBoName}, với sự có mặt của ......../........ Đảng viên chính thức; sau khi nghe đồng chí ${hoTen} đọc Bản tự kiểm điểm Đảng viên dự bị (12 tháng), nghe nhận xét của các Đảng viên chính thức được phân công giúp đỡ (${mentors}) và ý kiến nhận xét của tổ chức đoàn thể, nơi cư trú:`,
        `1. Thông tin Đảng viên dự bị đề nghị chuyển chính thức:`,
        `- Họ và tên: ${hoTen} — Sinh ngày: ${ngaySinh} — Số CCCD: ${cccd}.`,
        `- Ngày kết nạp vào Đảng (Dự bị): ${applicant.ngayKetNapDuBi || '............'}; Dự kiến đủ 12 tháng: ${applicant.ngayChuyenChinhThucDuKien || '............'}${applicant.soTheDangQuyetDinh ? `; Số QĐ kết nạp: ${applicant.soTheDangQuyetDinh}` : ''}.`,
        `2. Nhận xét qua 12 tháng thử thách:`,
        `- Đồng chí ${hoTen} giữ vững bản lĩnh chính trị, chấp hành nghiêm Điều lệ Đảng, chủ trương đường lối của Đảng, chính sách pháp luật của Nhà nước và hoàn thành tốt nhiệm vụ được phân công.`,
        `3. Kết quả biểu quyết & Kiến nghị:`,
        `- Tổng số Đảng viên chính thức tán thành công nhận Đảng viên chính thức: ......../........ đồng chí (đạt ........%).`,
        `- Chi bộ kính đề nghị Ban Thường vụ Đảng ủy phường Chánh Hưng xem xét, ra Quyết định công nhận Đảng viên chính thức cho đồng chí ${hoTen} đúng thời hạn quy định./.`,
      ].join('\n'),
    };
  }

  if (templateType === 'giay_gioi_thieu_shd') {
    return {
      docMeta: {
        parentOrg: 'ĐẢNG ỦY PHƯỜNG CHÁNH HƯNG',
        issuingOrg: 'BAN THƯỜNG VỤ ĐẢNG ỦY',
        docNumber: tpl.defaultDocNumber,
        placeAndDate,
        docType: tpl.docType,
        trichYeu: `về việc chuyển sinh hoạt / điều chuyển hồ sơ phát triển Đảng đối với ${hoTen}`,
        noiNhan: [
          'Chi bộ / Đảng bộ tiếp nhận (để phối hợp tiếp nhận),',
          `Cấp ủy ${chiBoName} (để biết),`,
          'Lưu Văn phòng Đảng ủy.',
        ],
        signerHeader: tpl.defaultSignerHeader,
        signerRole: tpl.defaultSignerRole,
        signerName: '',
      },
      bodyText: [
        `Kính gửi: Cấp ủy / Ban Tổ chức Đảng ủy tiếp nhận ........................................................`,
        '',
        `Ban Thường vụ Đảng ủy phường Chánh Hưng trân trọng giới thiệu và chuyển hồ sơ phát triển Đảng / sinh hoạt Đảng đối với nhân sự sau đây:`,
        `1. Thông tin nhân sự:`,
        `- Họ và tên: ${hoTen} — Sinh ngày: ${ngaySinh} — Số CCCD: ${cccd}.`,
        `- Đơn vị sinh hoạt/quản lý trước khi chuyển: ${chiBoName}.`,
        `- Tình trạng hồ sơ hiện tại: ${stepLabel}${applicant.ngayKetNapDuBi ? ` (Đã kết nạp dự bị ngày ${applicant.ngayKetNapDuBi})` : ''}.`,
        `- Giấy chứng nhận Nhận thức Đảng: Ngày ${hocNtd} (Giá trị đến ${hetHanNtd}).`,
        `2. Đề nghị tiếp nhận & theo dõi nối tiếp:`,
        `- Đề nghị quý Cấp ủy tiếp nhận và tiếp tục theo dõi, giúp đỡ nhân sự hoàn thành các bước quy trình còn lại theo đúng Quy định thi hành Điều lệ Đảng./.`,
      ].join('\n'),
    };
  }

  // Default: tham_tra_ly_lich
  return {
    docMeta: {
      parentOrg: 'ĐẢNG ỦY PHƯỜNG CHÁNH HƯNG',
      issuingOrg: 'BAN XÂY DỰNG ĐẢNG',
      docNumber: tpl.defaultDocNumber,
      placeAndDate,
      docType: tpl.docType,
      trichYeu: `về việc đề nghị phối hợp thẩm tra, xác minh lý lịch của người xin vào Đảng`,
      noiNhan: [
        'Như Kính gửi (để phối hợp xác minh),',
        `Cấp ủy ${chiBoName} (để theo dõi),`,
        'Lưu Văn phòng.',
      ],
      signerHeader: tpl.defaultSignerHeader,
      signerRole: tpl.defaultSignerRole,
      signerName: '',
    },
    bodyText: [
      `Kính gửi: Cấp ủy / Cơ quan nơi xác minh lý lịch ........................................................`,
      '',
      `Thực hiện quy trình xét kết nạp Đảng viên theo Quy định thi hành Điều lệ Đảng, ${chiBoName} thuộc Đảng bộ phường Chánh Hưng đang làm thủ tục đề nghị xem xét kết nạp vào Đảng đối với quần chúng:`,
      `1. Thông tin người xin vào Đảng:`,
      `- Họ và tên: ${hoTen}`,
      `- Ngày, tháng, năm sinh: ${ngaySinh}`,
      `- Số Căn cước công dân: ${cccd}`,
      `- Đơn vị sinh hoạt/công tác hiện nay: ${chiBoName}`,
      `- Đảng viên chính thức được phân công giúp đỡ: ${mentors}`,
      `2. Nội dung đề nghị xác minh:`,
      `- Đề nghị quý cơ quan, cấp ủy địa phương phối hợp kiểm tra, xác minh và xác nhận tính trung thực, đầy đủ về lịch sử chính trị của bản thân và gia đình quần chúng ${hoTen} theo nội dung Phiếu thẩm tra lý lịch gửi kèm.`,
      `- Văn bản trả lời xin niêm phong theo chế độ văn bản Đảng và gửi về Ban Xây dựng Đảng — Đảng ủy phường Chánh Hưng trong thời hạn quy định để tiếp tục hoàn thiện hồ sơ.`,
    ].join('\n'),
  };
}

export async function generateApplicantPartyDocxBlob({ docMeta = {}, bodyText = '' }) {
  return generatePartyReportDocxBlob({
    reportText: bodyText,
    docMeta,
    periodLabel: '',
  });
}

export async function generateBatchReviewDocxBlob({
  sessionType = 'admission',
  periodLabel = '',
  unitName = '',
  eligibleApplicants = [],
  signerName = '',
}) {
  const isOfficial = sessionType === 'official';
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const placeAndDate = `Phường Chánh Hưng, ngày ${dd} tháng ${mm} năm ${yyyy}`;

  const docMeta = {
    parentOrg: 'ĐẢNG ỦY PHƯỜNG CHÁNH HƯNG',
    issuingOrg: 'BAN XÂY DỰNG ĐẢNG',
    docNumber: isOfficial ? 'Số     -TTr/BXDĐ' : 'Số     -TTr/BXDĐ',
    placeAndDate,
    docType: 'TỜ TRÌNH',
    trichYeu: isOfficial
      ? `về việc đề nghị công nhận Đảng viên chính thức (${periodLabel || `Tháng ${mm}/${yyyy}`})`
      : `về việc đề nghị xét kết nạp Đảng viên mới (${periodLabel || `Tháng ${mm}/${yyyy}`})`,
    noiNhan: [
      'Ban Thường vụ Đảng ủy phường (để xem xét, quyết định),',
      'Các Chi bộ trực thuộc có nhân sự đề nghị,',
      'Lưu Văn phòng Đảng ủy.',
    ],
    signerHeader: 'T/M BAN XÂY DỰNG ĐẢNG',
    signerRole: 'TRƯỞNG BAN',
    signerName,
  };

  const reportLines = [
    'Kính gửi: Ban Thường vụ Đảng ủy phường Chánh Hưng.',
    '',
    `Căn cứ Điều lệ Đảng Cộng sản Việt Nam và Quy định thi hành Điều lệ Đảng; qua thẩm định hồ sơ từ các Chi bộ trực thuộc${unitName ? ` (${unitName})` : ''}, Ban Xây dựng Đảng kính trình Ban Thường vụ Đảng ủy xem xét thông qua tại Phiên họp xét duyệt ${periodLabel || `Tháng ${mm}/${yyyy}`}:`,
    isOfficial
      ? `1. Danh sách đề nghị công nhận Đảng viên chính thức (${eligibleApplicants.length} đồng chí):`
      : `1. Danh sách đề nghị xét kết nạp vào Đảng Cộng sản Việt Nam (${eligibleApplicants.length} quần chúng ưu tú):`,
    '- Tất cả nhân sự dưới đây đã được Chi bộ thẩm định điều kiện tiêu chuẩn, lý lịch và hoàn thành các bước theo quy trình.',
  ].join('\n');

  return generatePartyReportDocxBlob({
    reportText: reportLines,
    docMeta,
    periodLabel,
    buildExtraChildren: (docxMod) => {
      const {
        AlignmentType,
        BorderStyle,
        LineRuleType,
        Paragraph,
        Table,
        TableCell,
        TableLayoutType,
        TableRow,
        TextRun,
        WidthType,
        convertMillimetersToTwip,
      } = docxMod;

      const BORDER_LINE = { style: BorderStyle.SINGLE, size: 4, color: COLOR_BLACK };
      const CELL_BORDERS = {
        top: BORDER_LINE,
        bottom: BORDER_LINE,
        left: BORDER_LINE,
        right: BORDER_LINE,
      };
      const colWidths = [12, 38, 22, 35, 28, 30].map((w) => convertMillimetersToTwip(w));

      const makeCell = (text, width, { bold = false, align = AlignmentType.LEFT } = {}) =>
        new TableCell({
          width: { size: width, type: WidthType.DXA },
          borders: CELL_BORDERS,
          margins: { top: 80, bottom: 80, left: 90, right: 90 },
          children: [
            new Paragraph({
              alignment: align,
              spacing: { before: 0, after: 0, line: 280, lineRule: LineRuleType.EXACT },
              children: [
                new TextRun({
                  text: String(text || '—'),
                  font: FONT_NAME,
                  size: 22, // 11pt table
                  bold,
                  color: COLOR_BLACK,
                }),
              ],
            }),
          ],
        });

      const headerRow = new TableRow({
        tableHeader: true,
        children: [
          makeCell('STT', colWidths[0], { bold: true, align: AlignmentType.CENTER }),
          makeCell('Họ và tên', colWidths[1], { bold: true, align: AlignmentType.CENTER }),
          makeCell('Ngày sinh', colWidths[2], { bold: true, align: AlignmentType.CENTER }),
          makeCell('Chi bộ / Đảng bộ', colWidths[3], { bold: true, align: AlignmentType.CENTER }),
          makeCell(isOfficial ? 'Kết nạp / Đủ 12th' : 'Hạn NTĐ / Hướng dẫn', colWidths[4], { bold: true, align: AlignmentType.CENTER }),
          makeCell('Ghi chú / Điều kiện', colWidths[5], { bold: true, align: AlignmentType.CENTER }),
        ],
      });

      const bodyRows = eligibleApplicants.map((item, idx) => {
        const a = item.applicant || item;
        const mentors = [a.nguoiHuongDan1, a.nguoiHuongDan2].filter(Boolean).join('; ');
        const col5Text = isOfficial
          ? `KN: ${a.ngayKetNapDuBi || '—'}\nĐK: ${a.ngayChuyenChinhThucDuKien || '—'}`
          : `NTĐ đến: ${item.expiryDate || a.thoiGianHetHanNhanThucDang || '—'}\nHD: ${mentors || '—'}`;
        const col6Text = item.conditionSummary || 'Đủ điều kiện trình xét duyệt';
        return new TableRow({
          cantSplit: true,
          children: [
            makeCell(idx + 1, colWidths[0], { align: AlignmentType.CENTER }),
            makeCell(`${a.hoTen || ''}${a.cccd ? `\nCCCD: ${a.cccd}` : ''}`, colWidths[1], { bold: true }),
            makeCell(a.ngaySinh || '—', colWidths[2], { align: AlignmentType.CENTER }),
            makeCell(a.chiBoDangBo || '—', colWidths[3]),
            makeCell(col5Text, colWidths[4]),
            makeCell(col6Text, colWidths[5]),
          ],
        });
      });

      return [
        new Paragraph({ spacing: { before: 120, after: 80 }, children: [] }),
        new Table({
          width: { size: convertMillimetersToTwip(165), type: WidthType.DXA },
          layout: TableLayoutType.FIXED,
          rows: [headerRow, ...bodyRows],
        }),
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          indent: { firstLine: convertMillimetersToTwip(10) },
          spacing: { before: 180, after: 120, line: 400, lineRule: LineRuleType.EXACT },
          children: [
            new TextRun({
              text: '2. Ban Xây dựng Đảng kính trình Ban Thường vụ Đảng ủy phường Chánh Hưng xem xét, biểu quyết thông qua danh sách trên theo thẩm quyền./.',
              font: FONT_NAME,
              size: 28,
              color: COLOR_BLACK,
            }),
          ],
        }),
      ];
    },
  });
}
