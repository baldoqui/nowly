import 'dotenv/config';
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

// Where the site's images are stored: a Cloudflare R2 bucket served from a
// public address. Files are named by the hash of their source, so a name never
// changes content and can be cached for good.
export interface ImageStore {
  has(name: string): Promise<boolean>;
  put(name: string, bytes: Buffer, contentType: string): Promise<void>;
  url(name: string): string;
}

export function r2FromEnv(): ImageStore | null {
  const { R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL } = process.env;
  if (!R2_ENDPOINT || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET || !R2_PUBLIC_URL) return null;

  const client = new S3Client({
    region: 'auto',
    endpoint: R2_ENDPOINT,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    // R2 does not take the checksum headers the SDK adds by default.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  const publicUrl = R2_PUBLIC_URL.replace(/\/$/, '');

  return {
    async has(name) {
      try {
        await client.send(new HeadObjectCommand({ Bucket: R2_BUCKET, Key: name }));
        return true;
      } catch {
        return false;
      }
    },
    async put(name, bytes, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: R2_BUCKET,
          Key: name,
          Body: bytes,
          ContentType: contentType,
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );
    },
    url: (name) => `${publicUrl}/${name}`,
  };
}
