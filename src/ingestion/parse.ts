import { z } from "zod";

import type { DocTeam } from "../shared/types.js";
import type {
  DocumentMetadata,
  InvalidDocumentReport,
  ParsedMarkdownDocument,
} from "./types.js";

const docTeamSchema = z.enum(["hr", "finance", "all"]);

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD");

const docIdSchema = z
  .string()
  .min(1)
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "doc_id must be lowercase kebab-case",
  );

const frontmatterSchema = z
  .object({
    title: z.string().min(1),
    doc_id: docIdSchema,
    team: docTeamSchema,
    date: isoDateSchema,
    version: z.union([z.string().min(1), z.number()]),
    status: z.string().optional(),
    confidentiality: z.string().optional(),
  })
  .strict();

export interface SplitFrontmatterResult {
  frontmatterRaw: string;
  body: string;
}

/** Splits YAML front matter delimited by leading `---` lines from the Markdown body. */
export function splitFrontmatter(source: string): SplitFrontmatterResult | null {
  const normalized = source.replace(/^\uFEFF/, "");
  if (!normalized.startsWith("---")) {
    return null;
  }

  const endIndex = normalized.indexOf("\n---", 3);
  if (endIndex === -1) {
    return null;
  }

  const frontmatterRaw = normalized.slice(4, endIndex).trim();
  const body = normalized.slice(endIndex + 4).replace(/^\r?\n/, "");
  return { frontmatterRaw, body };
}

function parseSimpleYaml(raw: string): Record<string, unknown> {
  const parsed: Record<string, unknown> = {};
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) {
      continue;
    }
    const colonIndex = trimmed.indexOf(":");
    if (colonIndex === -1) {
      continue;
    }
    const key = trimmed.slice(0, colonIndex).trim();
    const value = trimmed.slice(colonIndex + 1).trim();
    parsed[key] = value;
  }
  return parsed;
}

function formatZodIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join(".") : "frontmatter";
    return `${path}: ${issue.message}`;
  });
}

function toMetadata(
  data: z.infer<typeof frontmatterSchema>,
): DocumentMetadata {
  const version =
    typeof data.version === "number" ? String(data.version) : data.version;

  return {
    title: data.title,
    docId: data.doc_id,
    team: data.team as DocTeam,
    date: data.date,
    version,
    ...(data.status !== undefined ? { status: data.status } : {}),
    ...(data.confidentiality !== undefined
      ? { confidentiality: data.confidentiality }
      : {}),
  };
}

export function validateDocumentMetadata(
  frontmatter: Record<string, unknown>,
): { ok: true; metadata: DocumentMetadata } | { ok: false; issues: string[] } {
  const parsed = frontmatterSchema.safeParse(frontmatter);
  if (!parsed.success) {
    return { ok: false, issues: formatZodIssues(parsed.error) };
  }
  return { ok: true, metadata: toMetadata(parsed.data) };
}

export function parseMarkdownDocument(
  source: string,
  sourcePath: string,
):
  | { ok: true; document: ParsedMarkdownDocument }
  | { ok: false; report: InvalidDocumentReport } {
  const split = splitFrontmatter(source);
  if (!split) {
    return {
      ok: false,
      report: {
        sourcePath,
        issues: ["frontmatter: document must start with YAML front matter"],
      },
    };
  }

  const frontmatter = parseSimpleYaml(split.frontmatterRaw);
  const validated = validateDocumentMetadata(frontmatter);
  if (!validated.ok) {
    return {
      ok: false,
      report: { sourcePath, issues: validated.issues },
    };
  }

  return {
    ok: true,
    document: {
      metadata: validated.metadata,
      body: split.body.trim(),
      sourcePath,
    },
  };
}