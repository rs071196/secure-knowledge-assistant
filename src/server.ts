import "./shared/ensure-runtime.js";
import "dotenv/config";

import { buildApp } from "./app.js";
import { loadEnv } from "./config/env.js";

const SHUTDOWN_SIGNALS: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];

async function start(): Promise<void> {
  const env = loadEnv();
  const app = await buildApp({ env });

  let shuttingDown = false;

  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    app.log.info({ signal }, "graceful shutdown started");

    try {
      await app.close();
      app.log.info("server closed");
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, "error during shutdown");
      process.exit(1);
    }
  };

  for (const signal of SHUTDOWN_SIGNALS) {
    process.on(signal, () => {
      void shutdown(signal);
    });
  }

  await app.listen({ port: env.PORT, host: "0.0.0.0" });
  app.log.info({ port: env.PORT, nodeEnv: env.NODE_ENV }, "server listening");
}

start().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});