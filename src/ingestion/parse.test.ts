import { describe, expect, it } from "vitest";

import {
  parseMarkdownDocument,
  splitFrontmatter,
  validateDocumentMetadata,
} from "./parse.js";

describe("splitFrontmatter", () => {
  it("splits YAML front matter from the body", () => {
    const source = `---
title: Example
doc_id: example-doc
team: all
date: 2026-01-01
version: 1.0
---

# Title

Body text.
`;
    const split = splitFrontmatter(source);
    expect(split).not.toBeNull();
    expect(split?.body).toContain("Body text.");
    expect(split?.frontmatterRaw).toContain("doc_id: example-doc");
  });
});

describe("validateDocumentMetadata", () => {
  it("rejects invalid team and date", () => {
    const result = validateDocumentMetadata({
      title: "X",
      doc_id: "bad id",
      team: "sales",
      date: "01-01-2026",
      version: "1",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.length).toBeGreaterThan(0);
    }
  });
});

describe("parseMarkdownDocument", () => {
  it("returns invalid report when front matter is missing", () => {
    const parsed = parseMarkdownDocument("# No front matter\n", "/tmp/x.md");
    expect(parsed.ok).toBe(false);
  });
});