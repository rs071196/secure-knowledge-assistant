import type { Env } from "../config/env.js";
import { AuthError } from "../shared/errors.js";
import type { AuthenticatedPrincipal, Team } from "../shared/types.js";
import { buildPrincipal } from "./acl.js";
import { hashApiKey, hashesEqual } from "./hash.js";

interface StoredKey {
  keyHash: Buffer;
  team: Team;
  keyId: string;
}

const ACTIVE_KEY_BINDINGS: ReadonlyArray<{
  envKey: keyof Pick<Env, "HR_API_KEY" | "FINANCE_API_KEY" | "GENERAL_API_KEY">;
  team: Team;
  keyId: string;
}> = [
  { envKey: "HR_API_KEY", team: "hr", keyId: "hr" },
  { envKey: "FINANCE_API_KEY", team: "finance", keyId: "finance" },
  { envKey: "GENERAL_API_KEY", team: "general", keyId: "general" },
];

export class ApiKeyStore {
  private readonly activeKeys: StoredKey[];
  private readonly revokedHashes: Buffer[];

  constructor(activeKeys: StoredKey[], revokedHashes: Buffer[]) {
    this.activeKeys = activeKeys;
    this.revokedHashes = revokedHashes;
  }

  static fromEnv(env: Pick<
    Env,
    "HR_API_KEY" | "FINANCE_API_KEY" | "GENERAL_API_KEY" | "REVOKED_API_KEY"
  >): ApiKeyStore {
    const activeKeys: StoredKey[] = [];
    for (const binding of ACTIVE_KEY_BINDINGS) {
      const raw = env[binding.envKey]?.trim();
      if (!raw) {
        continue;
      }
      activeKeys.push({
        keyHash: hashApiKey(raw),
        team: binding.team,
        keyId: binding.keyId,
      });
    }

    const revokedHashes: Buffer[] = [];
    const revokedRaw = env.REVOKED_API_KEY?.trim();
    if (revokedRaw) {
      revokedHashes.push(hashApiKey(revokedRaw));
    }

    return new ApiKeyStore(activeKeys, revokedHashes);
  }

  authenticate(rawKey: string | undefined): AuthenticatedPrincipal {
    const normalized = rawKey?.trim();
    if (!normalized) {
      throw new AuthError();
    }

    const candidateHash = hashApiKey(normalized);

    if (this.isRevoked(candidateHash)) {
      throw new AuthError();
    }

    const match = this.resolveActiveKey(candidateHash);
    if (!match) {
      throw new AuthError();
    }

    return buildPrincipal(match.team, match.keyId);
  }

  private isRevoked(candidateHash: Buffer): boolean {
    let revoked = false;
    for (const revokedHash of this.revokedHashes) {
      if (hashesEqual(candidateHash, revokedHash)) {
        revoked = true;
      }
    }
    return revoked;
  }

  private resolveActiveKey(candidateHash: Buffer): StoredKey | undefined {
    let matched: StoredKey | undefined;
    for (const stored of this.activeKeys) {
      if (hashesEqual(candidateHash, stored.keyHash)) {
        matched = stored;
      }
    }
    return matched;
  }
}