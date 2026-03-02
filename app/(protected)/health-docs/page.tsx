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
      <Card title="Health Notes" subtitle="Upload reports or paste notes so training guidance can stay conservative and context-aware.">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <form action={uploadDocAction} className="space-y-3">
            <input name="title" placeholder="Document title" className="w-full px-3 py-3 text-sm" required />
            <textarea
              name="notes"
              rows={4}
              className="w-full px-3 py-3 text-sm leading-6"
              placeholder="Paste text or markdown notes here"
            />
            <input name="file" type="file" accept=".pdf,.txt,.md" className="w-full px-3 py-3 text-sm" />
            <button type="submit" className="btn-primary">
              Save note
            </button>
          </form>
          <div className="panel-soft p-4">
            <p className="section-kicker">Safety reminder</p>
            <p className="mt-2 text-sm leading-6 text-soft">
              This app does not diagnose medical conditions. If symptoms worsen or red flags appear, stop training and
              seek licensed medical care.
            </p>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)]">
        <Card title="Stored documents" subtitle="Recent uploads and notes used as context.">
          <div className="space-y-3">
            {docs.length > 0 ? (
              docs.map((doc) => (
                <div key={doc.id} className="surface-row p-3">
                  <p className="text-sm font-semibold text-main">{doc.title}</p>
                  <p className="mt-1 text-xs text-muted">
                    Source: {formatSourceType(doc.sourceType)} | Added {formatDate(doc.createdAt)}
                  </p>
                  <p className="mt-2 max-h-28 overflow-hidden text-sm leading-6 text-soft">{doc.extractedText.slice(0, 420)}</p>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted">No health docs uploaded yet.</p>
            )}
          </div>
        </Card>

        <Card title="Search your notes" subtitle="Ask for the most relevant snippets before a session or when symptoms show up.">
          <form action="/health-docs" method="get" className="flex flex-col gap-2 sm:flex-row">
            <input
              name="q"
              defaultValue={query}
              placeholder="Search notes, e.g. knee pain during squat"
              className="w-full px-3 py-3 text-sm"
            />
            <button type="submit" className="btn-primary whitespace-nowrap">
              Search
            </button>
          </form>
          {rag ? (
            <div className="mt-4 space-y-3">
              {rag.snippets.length > 0 ? (
                rag.snippets.map((snippet, index) => (
                  <blockquote key={index} className="callout-info text-sm leading-6">
                    {snippet}
                  </blockquote>
                ))
              ) : (
                <p className="text-sm text-muted">No relevant snippets found for this query.</p>
              )}
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted">Search to preview the most relevant document snippets.</p>
          )}
        </Card>
      </div>
    </main>
  );
}
