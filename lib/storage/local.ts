import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { StorageDriver } from "@/lib/storage/types";

function sanitizeFileName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function buildStoredName(fileName: string) {
  return `${Date.now()}-${sanitizeFileName(fileName)}`;
}

export class LocalStorageDriver implements StorageDriver {
  async storeFile(file: File, prefix = "uploads") {
    const storageRoot = path.join(process.cwd(), prefix);
    await mkdir(storageRoot, { recursive: true });

    const storedName = buildStoredName(file.name);
    const destination = path.join(storageRoot, storedName);
    const data = Buffer.from(await file.arrayBuffer());

    await writeFile(destination, data);

    return {
      location: destination,
      key: storedName,
      driver: "local" as const,
    };
  }
}
