import { Injectable, Logger } from '@nestjs/common';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import axios from 'axios';
import sharp from 'sharp';

export interface StoredObjectInfo {
  key: string;
  size: number;
  etag: string | null;
  lastModified: Date | null;
}

// Browsers keep an image for a day. Most keys are unique per upload; the few
// that are overwritten (a venue's instagram-profile.webp) can be a day stale.
const OBJECT_CACHE_CONTROL = 'public, max-age=86400';

@Injectable()
export class R2Service {
  private readonly logger = new Logger(R2Service.name);
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicUrl: string;
  // Earlier public base URLs that stored rows may still hold, such as the
  // r2.dev address before the move to a custom domain.
  private readonly legacyPublicUrls: string[];

  constructor() {
    this.bucket = process.env.R2_BUCKET_NAME ?? '';
    this.publicUrl = (process.env.R2_PUBLIC_URL ?? '').replace(/\/$/, '');
    this.legacyPublicUrls = (process.env.R2_LEGACY_PUBLIC_URLS ?? '')
      .split(',')
      .map((url) => url.trim().replace(/\/$/, ''))
      .filter(Boolean);

    this.client = new S3Client({
      region: 'auto',
      endpoint: process.env.R2_ENDPOINT,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID ?? '',
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? '',
      },
    });
  }

  /** Where stored objects are served from, e.g. https://img.tulum-app.com. */
  get publicBaseUrl(): string {
    return this.publicUrl;
  }

  /** Whether objects can be stored: a bucket and its public address are set. */
  isConfigured(): boolean {
    return Boolean(this.bucket && this.publicUrl);
  }

  async uploadBuffer(
    key: string,
    buffer: Buffer,
    contentType: string,
  ): Promise<string> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
        CacheControl: OBJECT_CACHE_CONTROL,
      }),
    );
    return `${this.publicUrl}/${key}`;
  }

  extractKeyFromUrl(url: string): string | null {
    for (const baseUrl of [this.publicUrl, ...this.legacyPublicUrls]) {
      if (!baseUrl) continue;
      const prefix = baseUrl + '/';
      if (url.startsWith(prefix)) return url.slice(prefix.length);
    }
    return null;
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }

  /**
   * Deletes every object under a folder, e.g. `guests/<userId>/`, and returns
   * how many there were. The prefix must end in '/', so that `guests/user_1/`
   * can't also match `guests/user_12/`.
   */
  async deleteFolder(prefix: string): Promise<number> {
    if (!prefix.endsWith('/') || prefix === '/') {
      throw new Error(`Not a folder prefix: "${prefix}"`);
    }
    if (!this.bucket) throw new Error('R2_BUCKET_NAME is not set');

    let deleted = 0;
    let continuationToken: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }),
      );
      for (const { Key } of page.Contents ?? []) {
        if (!Key) continue;
        await this.deleteObject(Key);
        deleted += 1;
      }
      continuationToken = page.IsTruncated
        ? page.NextContinuationToken
        : undefined;
    } while (continuationToken);
    return deleted;
  }

  /** Every object under prefix, with its size, ETag and last change. */
  async listObjects(prefix: string): Promise<StoredObjectInfo[]> {
    if (!this.bucket) throw new Error('R2_BUCKET_NAME is not set');
    const objects: StoredObjectInfo[] = [];
    let continuationToken: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }),
      );
      for (const object of page.Contents ?? []) {
        if (!object.Key) continue;
        objects.push({
          key: object.Key,
          size: object.Size ?? 0,
          etag: object.ETag?.replace(/"/g, '') ?? null,
          lastModified: object.LastModified ?? null,
        });
      }
      continuationToken = page.IsTruncated
        ? page.NextContinuationToken
        : undefined;
    } while (continuationToken);
    return objects;
  }

  /** An object's bytes, read through the S3 API (not the cached CDN); null when there is none. */
  async getObject(key: string): Promise<Buffer | null> {
    try {
      const object = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
      if (!object.Body) return null;
      return Buffer.from(await object.Body.transformToByteArray());
    } catch (error) {
      if ((error as { name?: string }).name === 'NoSuchKey') return null;
      throw error;
    }
  }

  async uploadAndProcessImage(
    buffer: Buffer,
    key: string,
    width: number,
    height: number,
  ): Promise<string> {
    const processed = await sharp(Buffer.from(buffer))
      .resize(width, height, { fit: 'cover', position: 'centre' })
      .webp({ quality: 80 })
      .toBuffer();
    return this.uploadBuffer(key, processed, 'image/webp');
  }

  async downloadAndUpload(
    sourceUrl: string,
    key: string,
    options?: { width?: number; height?: number; maxSize?: number },
  ): Promise<string | null> {
    const width = options?.width ?? 200;
    const height = options?.height ?? 200;
    const maxSize = options?.maxSize ?? null;

    try {
      const response = await axios.get<Buffer>(sourceUrl, {
        responseType: 'arraybuffer',
        timeout: 15000,
        headers: { 'User-Agent': 'tulum-api/1.0 (image mirror)' },
      });

      if (maxSize !== null && response.data.byteLength > maxSize) {
        this.logger.warn(
          `Skipping image from ${sourceUrl.substring(0, 80)}: size ${response.data.byteLength} exceeds limit ${maxSize}`,
        );
        return null;
      }

      const resized = await sharp(Buffer.from(response.data))
        .resize(width, height, { fit: 'cover', position: 'centre' })
        .webp({ quality: 80 })
        .toBuffer();

      return await this.uploadBuffer(key, resized, 'image/webp');
    } catch (err) {
      this.logger.error(
        `Failed to mirror image from ${sourceUrl.substring(0, 80)}:`,
        err,
      );
      return null;
    }
  }
}
