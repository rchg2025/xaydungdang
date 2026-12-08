// =============================================
// Document Checklist Helper per ProcessTemplate Step
// =============================================
import { DOCUMENT_TYPE_LABELS } from './constants';

export const DEFAULT_REQUIRED_DOCS_BY_STEP = {
  1: ['don_xin_vao_dang'],
  2: ['ly_lich'],
  3: ['nhan_thuc_dang'],
  4: ['gioi_thieu', 'tham_tra'],
  5: ['nghi_quyet'],
  7: ['quyet_dinh'],
  9: ['tu_kiem_du_bi'],
  10: ['nghi_quyet', 'quyet_dinh'],
};

export function parseRequiredDocTypes(raw) {
  if (!raw) return [];
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  if (!Array.isArray(parsed)) return [];
  const unique = [];
  for (const item of parsed) {
    const k = String(item || '').trim();
    if (k && DOCUMENT_TYPE_LABELS[k] && !unique.includes(k)) {
      unique.push(k);
    }
  }
  return unique;
}

export function serializeRequiredDocTypes(list) {
  return JSON.stringify(parseRequiredDocTypes(list));
}

export function evaluateStepDocChecklist({ documents = [], requiredDocTypes = [] }) {
  const reqList = parseRequiredDocTypes(requiredDocTypes);
  if (reqList.length === 0) {
    return {
      total: 0,
      completed: 0,
      missingTypes: [],
      missingLabels: [],
      satisfiedTypes: [],
    };
  }

  const uploadedTypes = new Set(
    (documents || []).map((d) => String(d?.loaiTaiLieu || '').trim()).filter(Boolean)
  );
  const satisfiedTypes = reqList.filter((t) => uploadedTypes.has(t));
  const missingTypes = reqList.filter((t) => !uploadedTypes.has(t));

  return {
    total: reqList.length,
    completed: satisfiedTypes.length,
    missingTypes,
    missingLabels: missingTypes.map((t) => DOCUMENT_TYPE_LABELS[t] || t),
    satisfiedTypes,
  };
}

export function evaluateApplicantDocCompleteness(applicant, processTemplates = []) {
  const docs = applicant?.documents || [];
  const tplMap = new Map(
    (processTemplates || []).map((t) => [t.soThuTu, parseRequiredDocTypes(t.requiredDocTypes)])
  );

  const byStep = new Map();
  const missingDocs = [];
  let totalRequired = 0;
  let totalCompleted = 0;

  for (const [stepNum, reqList] of tplMap.entries()) {
    const res = evaluateStepDocChecklist({ documents: docs, requiredDocTypes: reqList });
    byStep.set(stepNum, res);
    totalRequired += res.total;
    totalCompleted += res.completed;
    res.missingTypes.forEach((type, idx) => {
      missingDocs.push({
        soThuTu: stepNum,
        type,
        label: res.missingLabels[idx] || DOCUMENT_TYPE_LABELS[type] || type,
      });
    });
  }
  missingDocs.sort((a, b) => a.soThuTu - b.soThuTu);

  return {
    totalRequired,
    totalCompleted,
    missingCount: Math.max(0, totalRequired - totalCompleted),
    byStep,
    missingDocs,
  };
}
