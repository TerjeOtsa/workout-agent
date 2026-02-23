import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

function sanitizeFileName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
}

async function extractPdfText(buffer: Buffer) {
  const pdfParseModule = await import("pdf-parse");
  const data = await pdfParseModule.default(buffer);
  return data.text ?? "";
}

export async function extractTextFromUpload(file: File) {
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith(".pdf") || file.type === "application/pdf") {
    try {
      return await extractPdfText(buffer);
    } catch {
      return "";
    }
  }

  return buffer.toString("utf8");
}

export async function storeUploadedFile(file: File) {
  const uploadsDir = path.join(process.cwd(), "uploads");
  await mkdir(uploadsDir, { recursive: true });
  const storedName = `${Date.now()}-${sanitizeFileName(file.name)}`;
  const destination = path.join(uploadsDir, storedName);
  const data = Buffer.from(await file.arrayBuffer());
  await writeFile(destination, data);
  return destination;
}
