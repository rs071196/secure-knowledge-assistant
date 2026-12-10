export interface HealthResponse {
  status: "ok";
  timestamp: string;
}

/** Application team resolved from API key only. */
export type Team = "hr" | "finance" | "general";

/** Document access label stored on corpus metadata. */
export type DocTeam = "hr" | "finance" | "all";

export interface AuthenticatedPrincipal {
  /** Resolved team; never sourced from user input. */
  team: Team;
  /** Server-derived ACL; use for datastore filters. */
  allowedDocTeams: readonly DocTeam[];
  /** Opaque credential label for audit (e.g. hr, finance, general). */
  keyId: string;
}