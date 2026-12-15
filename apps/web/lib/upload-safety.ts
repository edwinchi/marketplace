// One rule for every user upload (listing photos, message photos, store photos, profile photos,
// registration documents). The buckets for listing/store/profile photos are public, so a file
// that isn't really an image (HTML, SVG with script, an executable renamed .jpg) must never get
// in. SVG is deliberately not allowed: it can carry script. The file extension in the storage key
// comes from the checked MIME type, never from the user's filename (which could contain "/" and
// "..", or a misleading extension). The buckets enforce the same types and sizes server-side
// (supabase/migrations/20260101010800_security_hardening.sql), so this is the friendly first
// check, not the only one.

export const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/heic": "heic",
  "image/heif": "heif",
};

export const DOCUMENT_TYPES: Record<string, string> = { ...IMAGE_TYPES, "application/pdf": "pdf" };

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export function isUploadFile(value: unknown): value is File {
  return value instanceof File && value.size > 0;
}

// The extension to store the file under, or null when the file isn't allowed.
export function safeImageExt(file: File, maxBytes = MAX_IMAGE_BYTES): string | null {
  if (!isUploadFile(file) || file.size > maxBytes) return null;
  return IMAGE_TYPES[file.type.toLowerCase()] ?? null;
}

export function safeDocumentExt(file: File, maxBytes = MAX_DOCUMENT_BYTES): string | null {
  if (!isUploadFile(file) || file.size > maxBytes) return null;
  return DOCUMENT_TYPES[file.type.toLowerCase()] ?? null;
}
