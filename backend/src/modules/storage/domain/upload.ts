import { randomUUID } from "node:crypto";
import path from "node:path";

export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

export function validateUpload(input: { contentType: string; sizeBytes: number }): { contentType: string; sizeBytes: number } {
  if (!ALLOWED_TYPES.has(input.contentType)) throw new Error("Unsupported upload type");
  if (!Number.isInteger(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > UPLOAD_MAX_BYTES) throw new Error("Upload size exceeds limit");
  return input;
}

export function buildUploadObjectPath(input: { kind: "avatar" | "competition"; ownerId: string; fileName: string }): string {
  if (!/^[A-Za-z0-9_-]+$/.test(input.ownerId)) throw new Error("Invalid upload owner");
  if (!input.fileName || input.fileName !== path.basename(input.fileName) || input.fileName.includes("..")) throw new Error("Unsafe upload filename");
  const safeName = input.fileName.trim().replace(/\s+/g, "-").replace(/[^A-Za-z0-9._-]/g, "-");
  if (!safeName || safeName === "." || safeName === "-") throw new Error("Unsafe upload filename");
  return input.kind === "avatar"
    ? `users/${input.ownerId}/avatar/${randomUUID()}-${safeName}`
    : `competitions/${input.ownerId}/${randomUUID()}-${safeName}`;
}
