import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { existsSync } from 'fs';
import * as path from 'path';

const KEY_PATTERN = /^[a-f0-9]{24}\/[\w-]+\.(webp|jpe?g|png)$/;
const EXT_BY_TYPE: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

export const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');

export type SignResult =
  | { mode: 'r2'; key: string; uploadUrl: string; publicUrl: string }
  | { mode: 'local' };

@Injectable()
export class StorageService {
  get r2Configured(): boolean {
    return !!(
      process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_BUCKET
    );
  }

  private s3(): S3Client {
    return new S3Client({
      region: 'auto',
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID!,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
      },
    });
  }

  newKey(userId: string, contentType: string): string {
    const ext = EXT_BY_TYPE[contentType];
    if (!ext) {
      throw new BadRequestException('Only webp, jpeg or png images are allowed');
    }
    return `${userId}/${randomUUID()}.${ext}`;
  }

  /** R2 mode: presigned PUT so the browser uploads directly to Cloudflare. */
  async signUpload(userId: string, contentType: string): Promise<SignResult> {
    if (!this.r2Configured) {
      return { mode: 'local' };
    }
    const key = this.newKey(userId, contentType);
    const uploadUrl = await getSignedUrl(
      this.s3(),
      new PutObjectCommand({
        Bucket: process.env.R2_BUCKET,
        Key: key,
        ContentType: contentType,
      }),
      { expiresIn: 300 },
    );
    return { mode: 'r2', key, uploadUrl, publicUrl: this.publicUrl(key) };
  }

  /** Local fallback so image features work before R2 credentials exist. */
  async saveLocal(userId: string, contentType: string, data: Buffer): Promise<string> {
    const key = this.newKey(userId, contentType);
    const filePath = this.resolveSafe(key);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, data);
    return key;
  }

  publicUrl(key: string): string {
    const base = process.env.R2_PUBLIC_BASE_URL;
    if (this.r2Configured && base) {
      return `${base.replace(/\/$/, '')}/${key}`;
    }
    return `/api/files?key=${encodeURIComponent(key)}`;
  }

  /** For GET /api/files — local path or a redirect URL to R2. */
  async resolveFile(key: string): Promise<{ kind: 'path'; path: string } | { kind: 'redirect'; url: string }> {
    if (!KEY_PATTERN.test(key)) {
      throw new BadRequestException('Invalid file key');
    }
    if (this.r2Configured) {
      const url = await getSignedUrl(
        this.s3(),
        new GetObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key }),
        { expiresIn: 300 },
      );
      return { kind: 'redirect', url };
    }
    const filePath = this.resolveSafe(key);
    if (!existsSync(filePath)) {
      throw new NotFoundException('File not found');
    }
    return { kind: 'path', path: filePath };
  }

  private resolveSafe(key: string): string {
    if (!KEY_PATTERN.test(key)) {
      throw new BadRequestException('Invalid file key');
    }
    const filePath = path.resolve(UPLOADS_ROOT, key);
    if (!filePath.startsWith(UPLOADS_ROOT + path.sep)) {
      throw new BadRequestException('Invalid file key');
    }
    return filePath;
  }
}
