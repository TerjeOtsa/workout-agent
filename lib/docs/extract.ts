import { getStorageDriver } from "@/lib/storage";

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
  const result = await getStorageDriver().storeFile(file, "health-docs");
  return result.location;
}
