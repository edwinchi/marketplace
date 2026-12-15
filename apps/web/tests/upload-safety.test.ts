import { describe, expect, it } from "vitest";
import { safeDocumentExt, safeImageExt } from "@/lib/upload-safety";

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
