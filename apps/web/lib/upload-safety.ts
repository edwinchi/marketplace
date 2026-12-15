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

// The file's real type from its first bytes ("magic numbers"), whatever its name or the type the
// browser claims. An HTML or script file renamed photo.png has no image signature, so it is
// refused even though its declared type looks fine. Only the formats allowed above are recognised.
export function sniffType(head: Uint8Array): string | null {
  const at = (offset: number, ...bytes: number[]) => bytes.every((b, i) => head[offset + i] === b);
  const ascii = (offset: number, text: string) => at(offset, ...Array.from(text, (c) => c.charCodeAt(0)));
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (ascii(0, "GIF87a") || ascii(0, "GIF89a")) return "image/gif";
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) return "image/webp";
  if (ascii(0, "%PDF-")) return "application/pdf";
  if (ascii(4, "ftyp")) {
    const brand = String.fromCharCode(...head.slice(8, 12));
    if (brand === "avif" || brand === "avis") return "image/avif";
    if (["heic", "heix", "hevc", "hevx", "heim", "heis"].includes(brand)) return "image/heic";
    if (brand === "mif1" || brand === "msf1") return "image/heif";
  }
  return null;
}

async function headOf(file: Blob): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(0, 32).arrayBuffer());
}

// The full server-side check for an image upload: allowed type and size, and the bytes really are
// that kind of image. Returns the extension and content type to store it under (from the bytes).
export async function checkImage(file: File, maxBytes = MAX_IMAGE_BYTES): Promise<{ ext: string; type: string } | null> {
  if (!safeImageExt(file, maxBytes)) return null;
  const type = sniffType(await headOf(file));
  return type && IMAGE_TYPES[type] ? { ext: IMAGE_TYPES[type], type } : null;
}

// Same for a document already in storage (registration documents are uploaded from the browser).
export async function isRealDocument(blob: Blob): Promise<boolean> {
  const type = sniffType(await headOf(blob));
  return !!type && type in DOCUMENT_TYPES;
}
