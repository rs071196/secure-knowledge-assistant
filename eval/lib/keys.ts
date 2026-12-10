import type { ApiKeyTeam } from "./types.js";

export interface EvalApiKeys {
  hr: string;
  finance: string;
  general: string;
  revoked: string;
}

export function resolveEvalApiKeysFromEnv(env: NodeJS.ProcessEnv = process.env): EvalApiKeys {
  return {
    hr: env.HR_API_KEY?.trim() || "hr_key",
    finance: env.FINANCE_API_KEY?.trim() || "finance_key",
    general: env.GENERAL_API_KEY?.trim() || "general_key",
    revoked: env.REVOKED_API_KEY?.trim() || "revoked_key",
  };
}

export function keyForTeam(keys: EvalApiKeys, team: ApiKeyTeam): string {
  switch (team) {
    case "hr":
      return keys.hr;
    case "finance":
      return keys.finance;
    case "general":
      return keys.general;
  }
}