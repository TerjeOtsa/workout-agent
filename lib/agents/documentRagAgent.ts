import { BaseAgent } from "@/lib/agents/base";
import type { DocumentRagAgentInput, DocumentRagAgentOutput } from "@/lib/agents/contracts";

function scoreSnippet(snippet: string, queryTerms: string[]) {
  const lower = snippet.toLowerCase();
  return queryTerms.reduce((score, term) => (lower.includes(term) ? score + 1 : score), 0);
}

export function retrieveDocumentSnippets(input: DocumentRagAgentInput) {
  const queryTerms = input.query
    .toLowerCase()
    .split(/\W+/)
    .filter((term) => term.length > 2);

  const candidateSnippets = input.documents.flatMap((doc) =>
    doc.extractedText
      .split(/\n+/)
      .map((snippet) => snippet.trim())
      .filter((snippet) => snippet.length > 40)
      .slice(0, 30),
  );

  return candidateSnippets
    .map((snippet) => ({ snippet, score: scoreSnippet(snippet, queryTerms) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((item) => item.snippet);
}

export class DocumentRagAgent extends BaseAgent<DocumentRagAgentInput, DocumentRagAgentOutput> {
  constructor() {
    super("DocumentRagAgent");
  }

  async execute(_userId: string, input: DocumentRagAgentInput): Promise<DocumentRagAgentOutput> {
    return {
      snippets: retrieveDocumentSnippets(input),
    };
  }
}
