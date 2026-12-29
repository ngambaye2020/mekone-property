import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export interface FileStore {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  read(key: string): Promise<Uint8Array>;
  exists(key: string): Promise<boolean>;
  /** The browser sends the file straight to storage. Type and exact size are part of the signature. */
  uploadUrl(key: string, contentType: string, size: number): Promise<string>;
  downloadUrl(key: string): Promise<string>;
}

export class S3Files implements FileStore {
  // Without WHEN_REQUIRED the SDK signs a checksum of an empty body and browser uploads fail.
  private readonly s3 = new S3Client({ requestChecksumCalculation: 'WHEN_REQUIRED' });
  private readonly bucket: string;
  constructor(bucket: string) {
    this.bucket = bucket;
  }
  async put(Key: string, Body: Uint8Array, ContentType: string) {
    await this.s3.send(new PutObjectCommand({ Bucket: this.bucket, Key, Body, ContentType }));
  }
  async read(Key: string) {
    const out = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key }));
    if (!out.Body) throw new Error('The stored file is empty');
    return out.Body.transformToByteArray();
  }
  async exists(Key: string) {
    try {
      await this.s3.send(new HeadObjectCommand({ Bucket: this.bucket, Key }));
      return true;
    } catch (error) {
      if (error instanceof Error && ['NotFound', 'NoSuchKey'].includes(error.name)) return false;
      throw error;
    }
  }
  uploadUrl(Key: string, ContentType: string, ContentLength: number) {
    return getSignedUrl(this.s3, new PutObjectCommand({ Bucket: this.bucket, Key, ContentType, ContentLength }), {
      expiresIn: 300,
      signableHeaders: new Set(['content-type', 'content-length', 'host']),
    });
  }
  downloadUrl(Key: string) {
    return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: this.bucket, Key }), { expiresIn: 900 });
  }
}

export class MemoryFiles implements FileStore {
  readonly files = new Map<string, { body: Uint8Array; contentType: string }>();
  async put(key: string, body: Uint8Array, contentType: string) {
    this.files.set(key, { body, contentType });
  }
  async read(key: string) {
    const file = this.files.get(key);
    if (!file) throw new Error(`No file at ${key}`);
    return file.body;
  }
  async exists(key: string) {
    return this.files.has(key);
  }
  async uploadUrl(key: string) {
    return `/local-files/${key}`;
  }
  async downloadUrl(key: string) {
    return `/local-files/${key}`;
  }
}
