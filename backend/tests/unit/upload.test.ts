import { describe, expect, it } from "vitest";
import { buildUploadObjectPath, validateUpload } from "../../src/modules/storage/domain/upload.js";

describe("signed upload policy", () => {
  it("allows bounded image uploads and generates server-owned paths", () => {
    expect(validateUpload({ contentType: "image/webp", sizeBytes: 1024 * 1024 })).toEqual({ contentType: "image/webp", sizeBytes: 1024 * 1024 });
    expect(buildUploadObjectPath({ kind: "avatar", ownerId: "user-1", fileName: "profile photo.webp" })).toMatch(/^users\/user-1\/avatar\/[a-f0-9-]+-profile-photo\.webp$/);
  });

  it("rejects executable, oversized, and unsafe attachment uploads", () => {
    expect(() => validateUpload({ contentType: "application/javascript", sizeBytes: 10 })).toThrow("type");
    expect(() => validateUpload({ contentType: "image/png", sizeBytes: 5 * 1024 * 1024 + 1 })).toThrow("size");
    expect(() => buildUploadObjectPath({ kind: "competition", ownerId: "competition-1", fileName: "../../secret.pdf" })).toThrow("filename");
  });
});
