export function extractApiKeyFromHeaders(
  headers: Record<string, string | string[] | undefined>,
): string | undefined {
  const apiKeyHeader = headers["x-api-key"];
  if (typeof apiKeyHeader === "string") {
    const trimmed = apiKeyHeader.trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }

  const authorization = headers.authorization;
  if (typeof authorization === "string") {
    const match = /^Bearer\s+(.+)$/i.exec(authorization);
    if (match?.[1]) {
      const trimmed = match[1].trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }

  return undefined;
}