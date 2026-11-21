export const ACADEMIC_FIELDS = ['department', 'program', 'batch', 'semester', 'cgpa'];

export const DOCUMENT_RULES = Object.freeze({
  profile_photo: {
    label: 'Profile Photograph',
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
    maxBytes: 2 * 1024 * 1024
  }
});

export const MANDATORY_PROFILE_FIELDS = [
  // 1. Personal Information
  { key: 'name', label: 'Full Name', section: 'Personal Information' },
  { key: 'gender', label: 'Gender', section: 'Personal Information' },

  // 2. Academic Information
  { key: 'department', label: 'Department', section: 'Academic Information' },
  { key: 'program', label: 'Program', section: 'Academic Information' },
  { key: 'batch', label: 'Batch', section: 'Academic Information' },
  { key: 'semester', label: 'Semester', section: 'Academic Information' },
  { key: 'cgpa', label: 'CGPA', section: 'Academic Information' },

  // 3. Contact Information
  { key: 'phone', label: 'Mobile Phone', section: 'Contact Information' },
  { key: 'email', label: 'University Email', section: 'Contact Information' }
];

export const MANDATORY_DOCUMENT_TYPES = [];

export function validateProfileInput(data = {}) {
  const errors = [];

  if (data.cgpa !== undefined && data.cgpa !== null && data.cgpa !== '') {
    const cgpa = Number(data.cgpa);
    if (Number.isNaN(cgpa) || cgpa < 0 || cgpa > 4) {
      errors.push('CGPA must be a valid number between 0.00 and 4.00.');
    }
  }

  if (data.semester !== undefined && data.semester !== null && data.semester !== '') {
    const sem = Number(data.semester);
    if (!Number.isInteger(sem) || sem < 1 || sem > 16) {
      errors.push('Semester must be a whole number between 1 and 16.');
    }
  }

  if (data.batch !== undefined && data.batch !== null && String(data.batch).trim() !== '') {
    if (!/^[A-Za-z0-9\-\s]{1,20}$/.test(String(data.batch).trim())) {
      errors.push('Batch must be 1-20 alphanumeric characters.');
    }
  }

  if (data.gender !== undefined && data.gender !== null && data.gender !== '') {
    if (!['male', 'female', 'other'].includes(String(data.gender).toLowerCase())) {
      errors.push('Gender must be male, female, or other.');
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validateDocumentUpload({ docType, mimeType, sizeBytes }) {
  const rule = DOCUMENT_RULES[docType];
  if (!rule) {
    return { valid: false, error: `Unsupported document type '${docType}'.` };
  }
  if (!rule.allowedMimes.includes(mimeType)) {
    return {
      valid: false,
      error: `${rule.label} must be one of: ${rule.allowedMimes.join(', ')}.`
    };
  }
  if (!sizeBytes || sizeBytes <= 0 || sizeBytes > rule.maxBytes) {
    const maxMb = (rule.maxBytes / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `${rule.label} must be under ${maxMb} MB.`
    };
  }
  return { valid: true };
}

export function computeProfileCompleteness(profile = {}, documents = []) {
  const docTypesPresent = new Set(
    (documents || []).map((d) => d.docType || d.doc_type)
  );
  if (profile.avatar || profile.photoUrl) {
    docTypesPresent.add('profile_photo');
  }

  const missingFields = [];

  for (const field of MANDATORY_PROFILE_FIELDS) {
    const val = profile[field.key];
    const isMissing =
      val === undefined ||
      val === null ||
      (typeof val === 'string' && val.trim() === '');
    if (isMissing) {
      missingFields.push({
        key: field.key,
        label: field.label,
        section: field.section
      });
    }
  }

  for (const docType of MANDATORY_DOCUMENT_TYPES) {
    if (!docTypesPresent.has(docType)) {
      missingFields.push({
        key: docType,
        label: DOCUMENT_RULES[docType].label,
        section: 'Photo & Identity Documents'
      });
    }
  }

  const totalItems = MANDATORY_PROFILE_FIELDS.length + MANDATORY_DOCUMENT_TYPES.length;
  const completedItems = totalItems - missingFields.length;
  const percentage = Math.round((completedItems / totalItems) * 100);

  return {
    percentage,
    completedItems,
    totalItems,
    isComplete: missingFields.length === 0,
    missingFields
  };
}
