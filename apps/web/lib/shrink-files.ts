import { compressImageFile } from "@/lib/image";

// The hosting platform (Vercel) refuses any request body over ~4.5 MB before our code runs, and
// a form that hits it fails with no message. Every photo picker therefore shrinks its photos in the
// browser first (as listing photos do), and refuses up front if the form would still be too big.
export const MAX_SEND_BYTES = 4 * 1024 * 1024;

// Shrinks every image in a file input in place. The form's Save buttons stay disabled while it
// runs, so the full-size originals can't be sent. Returns false (and clears the input) when the
// files together are still over `budget` -- e.g. a format the browser can't decode.
export async function shrinkFileInput(input: HTMLInputElement, budget = MAX_SEND_BYTES): Promise<boolean> {
  const files = Array.from(input.files ?? []);
  if (files.length === 0) return true;
  const submits = input.form ? Array.from(input.form.querySelectorAll<HTMLButtonElement>('button[type="submit"]')) : [];
  submits.forEach((b) => (b.disabled = true));
  try {
    const shrunk = await Promise.all(files.map((f) => (f.type.startsWith("image/") ? compressImageFile(f) : f)));
    if (shrunk.reduce((n, f) => n + f.size, 0) > budget) {
      input.value = "";
      return false;
    }
    if (shrunk.some((f, i) => f !== files[i])) {
      const dt = new DataTransfer();
      shrunk.forEach((f) => dt.items.add(f));
      input.files = dt.files;
    }
    return true;
  } finally {
    submits.forEach((b) => (b.disabled = false));
  }
}

// Same for a single photo that is sent on its own (not through a form), e.g. in messages.
export async function shrinkFile(file: File, budget = MAX_SEND_BYTES): Promise<File | null> {
  const f = file.type.startsWith("image/") ? await compressImageFile(file) : file;
  return f.size > budget ? null : f;
}
