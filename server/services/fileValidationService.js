const ALLOWED_FORMATS = {
  'application/pdf': {
    extensions: ['.pdf'],
    magic: (buf) => buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === '%PDF'
  },
  'image/jpeg': {
    extensions: ['.jpg', '.jpeg'],
    magic: (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff
  },
  'image/png': {
    extensions: ['.png'],
    magic: (buf) =>
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
  }
};

export const MAX_APPLICATION_DOC_BYTES = 3 * 1024 * 1024; // 3 MB

export function validateApplicationDocumentFile({ fileName = '', mimeType = '', buffer }) {
  const rule = ALLOWED_FORMATS[mimeType];
  if (!rule) {
    return {
      valid: false,
      error: 'Unsupported file type. Only PDF, JPG, and PNG files are allowed.'
    };
  }

  const lowerName = String(fileName).toLowerCase();
  const hasValidExt = rule.extensions.some((ext) => lowerName.endsWith(ext));
  if (lowerName && !hasValidExt) {
    return {
      valid: false,
      error: `File extension does not match MIME type (${mimeType}).`
    };
  }

  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'Uploaded file is empty.' };
  }

  if (buffer.length > MAX_APPLICATION_DOC_BYTES) {
    return { valid: false, error: 'File size exceeds the 3 MB maximum limit.' };
  }

  if (!rule.magic(buffer)) {
    return {
      valid: false,
      error: 'File content does not match its declared PDF/JPG/PNG format (invalid magic bytes).'
    };
  }

  return { valid: true };
}
