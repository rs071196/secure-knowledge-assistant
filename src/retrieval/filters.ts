import type { Schemas } from "@qdrant/js-client-rest";

import type { DocTeam } from "../shared/types.js";

/** Qdrant filter fragment used in search and scroll operations. */
export type QdrantPayloadFilter = Schemas["Filter"];

export interface AclFilterOptions {
  latestOnly?: boolean;
}

/**
 * Builds a Qdrant filter that restricts results to authorized document teams.
 * Fails closed when no teams are allowed.
 */
export function buildTeamAclFilter(
  allowedDocTeams: readonly DocTeam[],
  options: AclFilterOptions = {},
): QdrantPayloadFilter {
  const latestOnly = options.latestOnly ?? true;

  if (allowedDocTeams.length === 0) {
    return {
      must: [
        {
          key: "team",
          match: {
            value: "__no_access__",
          },
        },
      ],
    };
  }

  const teamClause =
    allowedDocTeams.length === 1
      ? {
          key: "team",
          match: {
            value: allowedDocTeams[0],
          },
        }
      : {
          key: "team",
          match: {
            any: [...allowedDocTeams],
          },
        };

  const latestClause = {
    key: "is_latest",
    match: {
      value: true,
    },
  };

  return {
    must: latestOnly ? [teamClause, latestClause] : [teamClause],
  } satisfies QdrantPayloadFilter;
}