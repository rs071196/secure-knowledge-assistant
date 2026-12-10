import { describe, expect, it } from "vitest";

import { buildTeamAclFilter } from "./filters.js";

describe("buildTeamAclFilter", () => {
  it("restricts to a single team with latest-only default", () => {
    expect(buildTeamAclFilter(["hr"])).toEqual({
      must: [
        {
          key: "team",
          match: { value: "hr" },
        },
        {
          key: "is_latest",
          match: { value: true },
        },
      ],
    });
  });

  it("uses match.any for multiple allowed teams", () => {
    expect(buildTeamAclFilter(["hr", "all"], { latestOnly: false })).toEqual({
      must: [
        {
          key: "team",
          match: { any: ["hr", "all"] },
        },
      ],
    });
  });

  it("fails closed when no teams are allowed", () => {
    expect(buildTeamAclFilter([])).toEqual({
      must: [
        {
          key: "team",
          match: { value: "__no_access__" },
        },
      ],
    });
  });
});