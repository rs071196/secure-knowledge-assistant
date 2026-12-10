import { describe, expect, it } from "vitest";

import type { DocTeam } from "../shared/types.js";
import {
  buildPrincipal,
  canAccessDocTeam,
  getAllowedDocTeams,
  isDocTeamAllowed,
} from "./acl.js";

describe("getAllowedDocTeams", () => {
  it.each([
    ["general", ["all"]],
    ["hr", ["hr", "all"]],
    ["finance", ["finance", "all"]],
  ] as const)("maps %s to %j", (team, expected) => {
    expect(getAllowedDocTeams(team)).toEqual(expected);
  });
});

describe("canAccessDocTeam", () => {
  const cases: Array<{
    team: "hr" | "finance" | "general";
    docTeam: DocTeam;
    allowed: boolean;
  }> = [
    { team: "general", docTeam: "all", allowed: true },
    { team: "general", docTeam: "hr", allowed: false },
    { team: "general", docTeam: "finance", allowed: false },
    { team: "hr", docTeam: "hr", allowed: true },
    { team: "hr", docTeam: "all", allowed: true },
    { team: "hr", docTeam: "finance", allowed: false },
    { team: "finance", docTeam: "finance", allowed: true },
    { team: "finance", docTeam: "all", allowed: true },
    { team: "finance", docTeam: "hr", allowed: false },
  ];

  it.each(cases)(
    "$team principal accessing $docTeam => $allowed",
    ({ team, docTeam, allowed }) => {
      const principal = buildPrincipal(team, team);
      expect(canAccessDocTeam(principal, docTeam)).toBe(allowed);
    },
  );
});

describe("isDocTeamAllowed", () => {
  it("filters doc teams using server-side ACL lists", () => {
    const allowed = getAllowedDocTeams("hr");
    expect(isDocTeamAllowed(allowed, "hr")).toBe(true);
    expect(isDocTeamAllowed(allowed, "finance")).toBe(false);
  });
});