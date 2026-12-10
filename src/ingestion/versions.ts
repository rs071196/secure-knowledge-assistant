import type {
  DocumentMetadata,
  ParsedMarkdownDocument,
  SupersededDocumentReport,
} from "./types.js";

function parseVersionParts(version: string): number[] {
  return version
    .split(".")
    .map((part) => Number.parseInt(part, 10))
    .map((value) => (Number.isFinite(value) ? value : 0));
}

/** Compares semantic-ish dotted versions (e.g. 2.0 > 1.0). */
export function compareVersions(left: string, right: string): number {
  const leftParts = parseVersionParts(left);
  const rightParts = parseVersionParts(right);
  const length = Math.max(leftParts.length, rightParts.length);

  for (let index = 0; index < length; index += 1) {
    const l = leftParts[index] ?? 0;
    const r = rightParts[index] ?? 0;
    if (l > r) {
      return 1;
    }
    if (l < r) {
      return -1;
    }
  }
  return 0;
}

function isExplicitlySuperseded(metadata: DocumentMetadata): boolean {
  const status = metadata.status?.toLowerCase() ?? "";
  return status.includes("superseded");
}

function isExplicitlyCurrent(metadata: DocumentMetadata): boolean {
  const status = metadata.status?.toLowerCase() ?? "";
  return status === "current" || status.startsWith("current ");
}

/**
 * Picks the more recent/applicable document within a doc_id family.
 * Explicit superseded status loses to non-superseded; then version; then
 * explicit current; then calendar date.
 */
export function compareDocumentsForRecency(
  left: ParsedMarkdownDocument,
  right: ParsedMarkdownDocument,
): number {
  const leftSuperseded = isExplicitlySuperseded(left.metadata);
  const rightSuperseded = isExplicitlySuperseded(right.metadata);
  if (leftSuperseded !== rightSuperseded) {
    return leftSuperseded ? -1 : 1;
  }

  const byVersion = compareVersions(
    left.metadata.version,
    right.metadata.version,
  );
  if (byVersion !== 0) {
    return byVersion;
  }

  const leftCurrent = isExplicitlyCurrent(left.metadata);
  const rightCurrent = isExplicitlyCurrent(right.metadata);
  if (leftCurrent !== rightCurrent) {
    return leftCurrent ? 1 : -1;
  }

  return left.metadata.date.localeCompare(right.metadata.date);
}

export interface VersionResolutionResult {
  /** doc_id → winning document */
  latestByDocId: Map<string, ParsedMarkdownDocument>;
  supersededDocuments: SupersededDocumentReport[];
}

/**
 * Groups documents by doc_id and keeps the highest version as latest.
 * Older files are reported as superseded and excluded from chunk output.
 */
export function resolveDocumentVersions(
  documents: readonly ParsedMarkdownDocument[],
): VersionResolutionResult {
  const grouped = new Map<string, ParsedMarkdownDocument[]>();

  for (const document of documents) {
    const list = grouped.get(document.metadata.docId) ?? [];
    list.push(document);
    grouped.set(document.metadata.docId, list);
  }

  const latestByDocId = new Map<string, ParsedMarkdownDocument>();
  const supersededDocuments: SupersededDocumentReport[] = [];

  for (const [docId, versions] of grouped) {
    const sorted = [...versions].sort((a, b) =>
      compareDocumentsForRecency(b, a),
    );
    const winner = sorted[0];
    if (!winner) {
      continue;
    }
    latestByDocId.set(docId, winner);

    for (const doc of sorted.slice(1)) {
      supersededDocuments.push({
        sourcePath: doc.sourcePath,
        docId,
        version: doc.metadata.version,
        supersededBy: {
          sourcePath: winner.sourcePath,
          version: winner.metadata.version,
        },
      });
    }
  }

  return { latestByDocId, supersededDocuments };
}

export function isLatestDocument(
  document: ParsedMarkdownDocument,
  latestByDocId: ReadonlyMap<string, ParsedMarkdownDocument>,
): boolean {
  const latest = latestByDocId.get(document.metadata.docId);
  return latest?.sourcePath === document.sourcePath;
}