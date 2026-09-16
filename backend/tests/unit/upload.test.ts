import { describe, expect, it } from "vitest";
import { createStorageApplication } from "../../src/modules/storage/application/storage-service.js";
import { buildUploadObjectPath, validateUpload } from "../../src/modules/storage/domain/upload.js";

describe("signed upload policy", () => {
  it("allows bounded image uploads and generates server-owned paths", () => {
    expect(validateUpload({ contentType: "image/webp", sizeBytes: 1024 * 1024 })).toEqual({ contentType: "image/webp", sizeBytes: 1024 * 1024 });
    expect(buildUploadObjectPath({ ownerId: "competition-1", fileName: "poster.webp" })).toMatch(/^competitions\/competition-1\/[a-f0-9-]+-poster\.webp$/);
  });

  it("rejects executable, oversized, and unsafe attachment uploads", () => {
    expect(() => validateUpload({ contentType: "application/javascript", sizeBytes: 10 })).toThrow("type");
    expect(() => validateUpload({ contentType: "image/png", sizeBytes: 5 * 1024 * 1024 + 1 })).toThrow("size");
    expect(() => buildUploadObjectPath({ ownerId: "competition-1", fileName: "../../secret.pdf" })).toThrow("filename");
  });

  it("creates a signed competition attachment upload", async () => {
    const createSignedUpload = async () => "https://storage.example/upload";
    const storage = createStorageApplication({
      signer: {
        createSignedUpload,
      },
    });

    await expect(storage.createCompetitionUpload({ competitionId: "competition-1", fileName: "poster.png", contentType: "image/png", sizeBytes: 1024 })).resolves.toMatchObject({ uploadUrl: "https://storage.example/upload", objectPath: expect.stringMatching(/^competitions\/competition-1\//) });
  });
});
