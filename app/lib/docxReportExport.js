// =============================================
// Native .docx Generator — Compliant with Hướng dẫn số 05-HD/VPTW
// (Thể thức và kỹ thuật trình bày văn bản của Đảng)
// =============================================

import {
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
} from 'docx';

const FONT_NAME = 'Times New Roman';
const COLOR_BLACK = '000000';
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
function buildBodyParagraphs(reportText) {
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

export async function generatePartyReportDocxBlob({ reportText, docMeta = {}, periodLabel = '' }) {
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

  const bodyParagraphs = buildBodyParagraphs(reportText);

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
          new Paragraph({ spacing: { before: 240, after: 0 }, children: [] }),
          signatureTable,
        ],
      },
    ],
  });

  return Packer.toBlob(doc);
}
