import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { StorageDriver } from "@/lib/storage/types";

function sanitizeFileName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function parseBoolean(raw: string | undefined, fallback: boolean) {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === "true") return true;
  if (normalized === "false") return false;
  return fallback;
}

function requireEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required storage env var: ${name}`);
  }
  return value;
}

function buildStoredName(fileName: string) {
  const safeName = sanitizeFileName(fileName);
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${safeName}`;
}

function normalizePrefix(prefix: string) {
  return prefix.replace(/^\/+|\/+$/g, "");
}

export class S3StorageDriver implements StorageDriver {
  private client: S3Client;
  private bucket: string;
  private basePrefix: string;
  private publicBaseUrl: string | null;

  constructor() {
    const endpoint = process.env.S3_ENDPOINT?.trim() || undefined;
    const region = process.env.S3_REGION?.trim() || "us-east-1";
    const accessKeyId = requireEnv("S3_ACCESS_KEY_ID");
    const secretAccessKey = requireEnv("S3_SECRET_ACCESS_KEY");

    this.bucket = requireEnv("S3_BUCKET");
    this.basePrefix = normalizePrefix(process.env.S3_PREFIX?.trim() || "uploads");
    this.publicBaseUrl = process.env.S3_PUBLIC_BASE_URL?.trim() || null;

    this.client = new S3Client({
      region,
      endpoint,
      forcePathStyle: parseBoolean(process.env.S3_FORCE_PATH_STYLE, false),
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });
  }

  async storeFile(file: File, prefix = "health-docs") {
    const storedName = buildStoredName(file.name);
    const normalizedPrefix = normalizePrefix(prefix);
    const key = [this.basePrefix, normalizedPrefix, storedName].filter(Boolean).join("/");
    const body = Buffer.from(await file.arrayBuffer());

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: file.type || "application/octet-stream",
      }),
    );

    return {
      location: this.publicBaseUrl
        ? `${this.publicBaseUrl.replace(/\/+$/, "")}/${key}`
        : `s3://${this.bucket}/${key}`,
      key,
      driver: "s3" as const,
    };
  }
}
