import { AppError } from "../../../lib/errors.js";
import { buildUploadObjectPath, validateUpload } from "../domain/upload.js";

export interface SignedUpload {
  objectPath: string;
  uploadUrl: string;
  expiresAt: Date;
}

export interface SignedUploadPort {
  createSignedUpload(input: { objectPath: string; contentType: string; expiresAt: Date }): Promise<string>;
}

export interface StorageApplication {
  createAvatarUpload(input: { userId: string; fileName: string; contentType: string; sizeBytes: number }): Promise<SignedUpload>;
  createCompetitionUpload(input: { competitionId: string; fileName: string; contentType: string; sizeBytes: number }): Promise<SignedUpload>;
}

export function createStorageApplication(input: { signer: SignedUploadPort; now?: () => Date }): StorageApplication {
  const now = input.now ?? (() => new Date());
  const create = async (kind: "avatar" | "competition", ownerId: string, fileName: string, contentType: string, sizeBytes: number): Promise<SignedUpload> => {
    try { validateUpload({ contentType, sizeBytes }); } catch (error) {
      throw new AppError({ statusCode: 400, code: "UPLOAD_INVALID", message: error instanceof Error ? error.message : "上傳檔案不符合限制。" });
    }
    const expiresAt = new Date(now().getTime() + 10 * 60 * 1000);
    const objectPath = buildUploadObjectPath({ kind, ownerId, fileName });
    const uploadUrl = await input.signer.createSignedUpload({ objectPath, contentType, expiresAt });
    return { objectPath, uploadUrl, expiresAt };
  };

  return {
    createAvatarUpload: (value) => create("avatar", value.userId, value.fileName, value.contentType, value.sizeBytes),
    createCompetitionUpload: (value) => create("competition", value.competitionId, value.fileName, value.contentType, value.sizeBytes),
  };
}
