import { revalidatePath } from "next/cache";
import { Card } from "@/components/Card";
import { agentOrchestrator } from "@/lib/agents/orchestrator";
import { requireUser } from "@/lib/auth";
import { extractTextFromUpload, storeUploadedFile } from "@/lib/docs/extract";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";

function formatSourceType(value: string) {
  if (value === "pdf") return "PDF";
  if (value === "text") return "Text";
  if (value === "file") return "File upload";
  return "Other";
}

async function uploadDocAction(formData: FormData) {
  "use server";
  const user = await requireUser();
  const title = String(formData.get("title") || "").trim();
  const notes = String(formData.get("notes") || "").trim();
  const file = formData.get("file");

  let filePath: string | null = null;
  let extractedText = notes;
  let sourceType = notes ? "text" : "unknown";

  if (file instanceof File && file.size > 0) {
    filePath = await storeUploadedFile(file);
    const extractedFromFile = await extractTextFromUpload(file);
    extractedText = `${notes}\n${extractedFromFile}`.trim();
    sourceType = file.name.toLowerCase().endsWith(".pdf") ? "pdf" : "file";
  }

  if (!title || !extractedText) {
    return;
  }

  await prisma.healthDocument.create({
    data: {
      userId: user.id,
      title,
      sourceType,
      filePath,
      extractedText,
    },
  });
  revalidatePath("/health-docs");
}

export default async function HealthDocsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q : "";

  const docs = await prisma.healthDocument.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
  });

  const rag = query ? await agentOrchestrator.runRag(user.id, query) : null;

  return (
    <main className="space-y-4">
      <Card
        title="Health Documents"
        subtitle="Upload reports or paste notes. Your training recommendations will use this context for safer adjustments."
      >
        <form action={uploadDocAction} className="space-y-2">
          <input
            name="title"
            placeholder="Document title"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            required
          />
          <textarea
            name="notes"
            rows={3}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            placeholder="Paste text or markdown notes here"
          />
          <input
            name="file"
            type="file"
            accept=".pdf,.txt,.md"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          />
          <button type="submit" className="rounded-md bg-slate-900 px-3 py-2 text-sm text-white">
            Save
          </button>
        </form>
        <p className="mt-2 text-xs text-slate-600">
          This app does not diagnose medical conditions. If symptoms worsen or red flags appear, seek licensed medical
          care.
        </p>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Stored Documents">
          <div className="space-y-2">
            {docs.length > 0 ? (
              docs.map((doc) => (
                <div key={doc.id} className="rounded-md border border-slate-200 p-3 text-sm">
                  <p className="font-medium">{doc.title}</p>
                  <p className="text-xs text-slate-600">
                    Source: {formatSourceType(doc.sourceType)} | Added {formatDate(doc.createdAt)}
                  </p>
                  <p className="mt-1 max-h-24 overflow-hidden text-xs text-slate-700">{doc.extractedText.slice(0, 420)}</p>
                </div>
              ))
            ) : (
              <p className="text-sm text-slate-600">No health docs uploaded yet.</p>
            )}
          </div>
        </Card>

        <Card title="Search Your Notes">
          <form action="/health-docs" method="get" className="mb-3 flex gap-2">
            <input
              name="q"
              defaultValue={query}
              placeholder="Search notes, e.g. knee pain during squat"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
            <button type="submit" className="rounded-md bg-teal-700 px-3 py-2 text-sm text-white">
              Search
            </button>
          </form>
          {rag ? (
            <div className="space-y-2">
              {rag.snippets.length > 0 ? (
                rag.snippets.map((snippet, index) => (
                  <blockquote key={index} className="rounded-md border-l-4 border-teal-700 bg-teal-50 p-2 text-xs text-slate-900">
                    {snippet}
                  </blockquote>
                ))
              ) : (
                <p className="text-sm text-slate-600">No relevant snippets found for this query.</p>
              )}
            </div>
          ) : (
            <p className="text-sm text-slate-600">Search to preview the most relevant document snippets.</p>
          )}
        </Card>
      </div>
    </main>
  );
}
