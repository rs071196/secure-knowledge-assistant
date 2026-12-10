import type { AuthenticatedPrincipal, DocTeam, Team } from "../shared/types.js";

const TEAM_DOC_ACCESS: Record<Team, readonly DocTeam[]> = {
  general: ["all"],
  hr: ["hr", "all"],
  finance: ["finance", "all"],
};

export function getAllowedDocTeams(team: Team): readonly DocTeam[] {
  return TEAM_DOC_ACCESS[team];
}

export function buildPrincipal(team: Team, keyId: string): AuthenticatedPrincipal {
  return {
    team,
    keyId,
    allowedDocTeams: getAllowedDocTeams(team),
  };
}

export function canAccessDocTeam(
  principal: AuthenticatedPrincipal,
  docTeam: DocTeam,
): boolean {
  return principal.allowedDocTeams.includes(docTeam);
}

/** Returns whether a document team should be included in server-side filters. */
export function isDocTeamAllowed(
  allowedDocTeams: readonly DocTeam[],
  docTeam: DocTeam,
): boolean {
  return allowedDocTeams.includes(docTeam);
}