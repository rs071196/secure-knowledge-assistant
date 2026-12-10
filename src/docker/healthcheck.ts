/**
 * Container health probe: REST GET /health (liveness).
 * Usage: node dist/docker/healthcheck.js
 */
const port = process.env.PORT ?? "8000";
const url = `http://127.0.0.1:${port}/health`;

try {
  const response = await fetch(url);
  if (!response.ok) {
    console.error(`health check failed: HTTP ${String(response.status)}`);
    process.exit(1);
  }

  const body = (await response.json()) as { status?: string };
  if (body.status !== "ok") {
    console.error("health check failed: unexpected body");
    process.exit(1);
  }

  process.exit(0);
} catch {
  console.error("health check failed: could not reach /health");
  process.exit(1);
}