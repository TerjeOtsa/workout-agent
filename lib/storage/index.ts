import { LocalStorageDriver } from "@/lib/storage/local";
import { S3StorageDriver } from "@/lib/storage/s3";
import type { StorageDriver } from "@/lib/storage/types";

let cachedDriver: StorageDriver | null = null;

export function resetStorageDriverCache() {
  cachedDriver = null;
}

export function getStorageDriver() {
  if (cachedDriver) {
    return cachedDriver;
  }

  const configuredDriver = (process.env.FILE_STORAGE_DRIVER ?? "local").trim().toLowerCase();
  if (configuredDriver === "s3") {
    cachedDriver = new S3StorageDriver();
    return cachedDriver;
  }

  cachedDriver = new LocalStorageDriver();
  return cachedDriver;
}
