import { describe, expect, it } from "vitest";
import { checkImage, isRealDocument, safeDocumentExt, safeImageExt, sniffType } from "@/lib/upload-safety";

const file = (name: string, type: string, size = 1000) => new File([new Uint8Array(size)], name, { type });

describe("safeImageExt", () => {
  it("accepts real image types and takes the extension from the type", () => {
    expect(safeImageExt(file("photo.JPG", "image/jpeg"))).toBe("jpg");
    expect(safeImageExt(file("x.png/../../evil", "image/png"))).toBe("png");
  });
  it("rejects SVG, HTML, empty and oversized files", () => {
    expect(safeImageExt(file("a.svg", "image/svg+xml"))).toBeNull();
    expect(safeImageExt(file("a.html", "text/html"))).toBeNull();
    expect(safeImageExt(file("a.jpg", "image/jpeg", 0))).toBeNull();
    expect(safeImageExt(file("a.jpg", "image/jpeg", 2000), 1000)).toBeNull();
  });
});

describe("safeDocumentExt", () => {
  it("accepts PDF and images, nothing else", () => {
    expect(safeDocumentExt(file("cac.pdf", "application/pdf"))).toBe("pdf");
    expect(safeDocumentExt(file("cac.jpg", "image/jpeg"))).toBe("jpg");
    expect(safeDocumentExt(file("cac.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"))).toBeNull();
  });
});

describe("sniffType / checkImage (the file's real bytes)", () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(32).fill(0)]);
  const ascii = (s: string, pad = 32) => new Uint8Array([...Array.from(s, (c) => c.charCodeAt(0)), ...new Array(pad).fill(0)]);
  it("recognises the allowed formats", () => {
    expect(sniffType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffType(ascii("GIF89a"))).toBe("image/gif");
    expect(sniffType(ascii("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffType(ascii("\0\0\0\x18ftypheic"))).toBe("image/heic");
    expect(sniffType(ascii("\0\0\0\x1cftypavif"))).toBe("image/avif");
    expect(sniffType(ascii("%PDF-1.7"))).toBe("application/pdf");
  });
  it("does not recognise HTML, SVG or text", () => {
    expect(sniffType(ascii("<html><script>alert(1)</script>"))).toBeNull();
    expect(sniffType(ascii("<svg xmlns="))).toBeNull();
    expect(sniffType(ascii("hello"))).toBeNull();
  });
  it("refuses an HTML file that claims to be a PNG, and stores real images under their real type", async () => {
    const fake = new File(["<html><script>alert(1)</script></html>"], "photo.png", { type: "image/png" });
    expect(await checkImage(fake)).toBeNull();
    const png = new File([bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)], "photo.jpg", { type: "image/jpeg" });
    expect(await checkImage(png)).toEqual({ ext: "png", type: "image/png" });
  });
  it("checks documents by their bytes too", async () => {
    expect(await isRealDocument(new Blob([ascii("%PDF-1.4")]))).toBe(true);
    expect(await isRealDocument(new Blob([ascii("<html>")]))).toBe(false);
  });
});
