import { Storage } from "@google-cloud/storage";
import type { SignedUploadPort } from "../application/storage-service.js";

export class GcsSignedUploadPort implements SignedUploadPort {
  constructor(private readonly bucketName: string, private readonly storage = new Storage()) {}

  async createSignedUpload(input: { objectPath: string; contentType: string; expiresAt: Date }): Promise<string> {
    const [url] = await this.storage.bucket(this.bucketName).file(input.objectPath).getSignedUrl({
      version: "v4",
      action: "write",
      expires: input.expiresAt,
      contentType: input.contentType,
    });
    return url;
  }
}
