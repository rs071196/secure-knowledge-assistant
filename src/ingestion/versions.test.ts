import { describe, expect, it } from "vitest";

import type { DocumentMetadata, ParsedMarkdownDocument } from "./types.js";
import {
  compareDocumentsForRecency,
  compareVersions,
  resolveDocumentVersions,
} from "./versions.js";

function doc(
  docId: string,
  version: string,
  sourcePath: string,
  overrides: Partial<DocumentMetadata> = {},
): ParsedMarkdownDocument {
  return {
    metadata: {
      title: "Leave Policy",
      docId,
      team: "hr",
      date: "2026-01-01",
      version,
      ...overrides,
    },
    body: "## Section\n\nContent",
    sourcePath,
  };
}

describe("compareVersions", () => {
  it("orders dotted numeric versions", () => {
    expect(compareVersions("2.0", "1.0")).toBeGreaterThan(0);
    expect(compareVersions("2.2", "2.1")).toBeGreaterThan(0);
    expect(compareVersions("1.0", "2.0")).toBeLessThan(0);
  });
});

describe("compareDocumentsForRecency", () => {
  it("prefers non-superseded status over a higher version number", () => {
    const v1 = doc("hr-leave-policy", "1.0", "/v1.md", { status: "current" });
    const v2 = doc("hr-leave-policy", "3.0", "/v2.md", {
      status: "superseded by version 4.0",
    });

    expect(compareDocumentsForRecency(v1, v2)).toBeGreaterThan(0);
    expect(compareDocumentsForRecency(v2, v1)).toBeLessThan(0);
  });

  it("breaks equal versions with explicit current status then date", () => {
    const older = doc("dup-doc", "2.0", "/old.md", {
      status: "draft",
      date: "2025-01-01",
    });
    const newer = doc("dup-doc", "2.0", "/new.md", {
      status: "current",
      date: "2026-01-01",
    });

    expect(compareDocumentsForRecency(newer, older)).toBeGreaterThan(0);
  });
});

describe("resolveDocumentVersions", () => {
  it("marks lower versions as superseded", () => {
    const v1 = doc("hr-leave-policy", "1.0", "/data/hr_leave_policy_v1.md", {
      status: "superseded by version 2.0",
    });
    const v2 = doc("hr-leave-policy", "2.0", "/data/hr_leave_policy_v2.md", {
      status: "current",
    });

    const { latestByDocId, supersededDocuments } = resolveDocumentVersions([
      v1,
      v2,
    ]);

    expect(latestByDocId.get("hr-leave-policy")?.sourcePath).toBe(
      v2.sourcePath,
    );
    expect(supersededDocuments).toHaveLength(1);
    expect(supersededDocuments[0]?.version).toBe("1.0");
    expect(supersededDocuments[0]?.supersededBy.version).toBe("2.0");
  });

  it("returns one latest document per duplicate doc_id", () => {
    const sharedId = "shared-policy";
    const documents = [
      doc(sharedId, "1.0", "/a.md"),
      doc(sharedId, "2.0", "/b.md"),
      doc(sharedId, "1.5", "/c.md"),
      doc("other-doc", "1.0", "/d.md"),
    ];

    const { latestByDocId, supersededDocuments } =
      resolveDocumentVersions(documents);

    expect(latestByDocId.size).toBe(2);
    expect(latestByDocId.get(sharedId)?.metadata.version).toBe("2.0");
    expect(supersededDocuments).toHaveLength(2);
    expect(
      supersededDocuments.every((report) => report.docId === sharedId),
    ).toBe(true);
  });
});