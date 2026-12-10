import { describe, expect, it } from "vitest";

import { toFtsMatchQuery } from "./fts-query.js";

describe("toFtsMatchQuery", () => {
  it("keeps short queries as AND", () => {
    expect(toFtsMatchQuery("annual leave")).toBe('"annual" AND "leave"');
  });

  it("uses OR for long natural-language questions", () => {
    const fts = toFtsMatchQuery(
      "How quickly must a Severity 1 incident be acknowledged?",
    );
    expect(fts).toContain(" OR ");
    expect(fts).toContain('"severity"');
    expect(fts).toContain('"incident"');
    expect(fts).toContain('"acknowledge"');
    expect(fts).not.toContain('"how"');
  });
});