import { computeProfileCompleteness } from '../../shared/profileValidation.js';
import { isWithinApplicationWindow } from './cycleValidationService.js';

export function getRequiredDocumentsForCycle(cycleRules = {}, specialCategory = 'none') {
  const baseDocs = Array.isArray(cycleRules.required_documents)
    ? [...cycleRules.required_documents]
    : [];

  if (specialCategory === 'financial_hardship' && !baseDocs.includes('income_certificate')) {
    baseDocs.push('income_certificate');
  } else if (
    specialCategory &&
    specialCategory !== 'none' &&
    specialCategory !== 'financial_hardship' &&
    !baseDocs.includes('other')
  ) {
    baseDocs.push('other');
  }

  return baseDocs;
}

/**
 * Centralized automated eligibility evaluation (FR-APP-05).
 */
export function evaluateApplicationEligibility({
  cycle,
  studentProfile,
  profileDocuments = [],
  application,
  applicationDocuments = [],
  halls = [],
  hasActiveAllocation = false,
  now = new Date()
}) {
  const reasons = [];

  // 1. Cycle open & authoritative runtime window guard (FR-CYC-03)
  const windowCheck = isWithinApplicationWindow(cycle, now);
  if (!windowCheck.allowed) {
    reasons.push(windowCheck.reason);
  }

  // 2. Student status & active allocation
  if (!studentProfile) {
    reasons.push('Student profile record not found.');
  } else {
    if (studentProfile.status && studentProfile.status !== 'active') {
      reasons.push(`Student account status is '${studentProfile.status}' and cannot apply.`);
    }
    if (hasActiveAllocation) {
      reasons.push('You already have an active residential hall seat allocation.');
    }
  }

  // 3. 100% Profile completeness (FR-PROF-05)
  const completeness = computeProfileCompleteness(studentProfile || {}, profileDocuments);
  if (!completeness.isComplete) {
    reasons.push(
      `Student profile must be 100% complete before submission (currently ${completeness.percentage}%).`
    );
  }

  // 4. Cycle academic rules (min CGPA)
  const rules = cycle?.rules_config || {};
  const minCgpa = Number(rules.min_cgpa ?? 2.5);
  if (studentProfile?.cgpa != null && Number(studentProfile.cgpa) < minCgpa) {
    reasons.push(
      `Your CGPA (${Number(studentProfile.cgpa).toFixed(2)}) is below the cycle minimum of ${minCgpa.toFixed(2)}.`
    );
  }

  // 5. Preferences & gender-hall compatibility
  const hallPrefs = application?.hallPreferences || [];
  if (hallPrefs.length === 0 && !application?.preferredHallId) {
    reasons.push('At least one preferred residential hall must be selected.');
  } else if (studentProfile?.gender && halls.length > 0) {
    for (const pref of hallPrefs) {
      const hall = halls.find((h) => h.id === pref.hallId);
      if (hall && hall.gender_type && hall.gender_type !== studentProfile.gender) {
        reasons.push(`${hall.name} is designated for ${hall.gender_type} students only.`);
      }
    }
  }

  // 6. Mandatory cycle documents (FR-APP-03)
  const requiredDocs = getRequiredDocumentsForCycle(rules, application?.specialCategory);
  const uploadedTypes = new Set(applicationDocuments.map((d) => d.doc_type || d.docType));
  const missingDocuments = requiredDocs.filter((docType) => !uploadedTypes.has(docType));
  if (missingDocuments.length > 0) {
    reasons.push(`Missing mandatory cycle document(s): ${missingDocuments.join(', ')}.`);
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    completeness,
    missingDocuments
  };
}
