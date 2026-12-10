import fs from "node:fs";
import path from "node:path";

import pino, { type Logger } from "pino";

import type { Env } from "../config/env.js";
import { createCorrelationId } from "./correlation.js";
import { serializeAuditRecord } from "./serialize.js";
import { sanitizeAuditQuery } from "./sanitize.js";
import type { AuditEventInput, AuditRecord } from "./types.js";

export interface AuditSink {
  write(record: AuditRecord): Promise<void>;
}

export class JsonlFileAuditSink implements AuditSink {
  constructor(private readonly filePath: string) {}

  async write(record: AuditRecord): Promise<void> {
    await fs.promises.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.promises.appendFile(
      this.filePath,
      `${serializeAuditRecord(record)}\n`,
      "utf8",
    );
  }
}

export class InMemoryAuditSink implements AuditSink {
  readonly records: AuditRecord[] = [];

  write(record: AuditRecord): Promise<void> {
    this.records.push(Object.freeze({ ...record }));
    return Promise.resolve();
  }
}

export interface AuditServiceOptions {
  sinks: AuditSink[];
  logger?: Logger;
}

export class AuditService {
  private readonly sinks: AuditSink[];
  private readonly logger: Logger;

  constructor(options: AuditServiceOptions) {
    this.sinks = options.sinks;
    this.logger =
      options.logger ??
      pino({
        level: process.env.LOG_LEVEL ?? "info",
        base: { component: "audit" },
      });
  }

  static fromEnv(
    env: Pick<Env, "AUDIT_LOG_PATH" | "LOG_LEVEL">,
    options?: { logger?: Logger; extraSinks?: AuditSink[] },
  ): AuditService {
    const sinks: AuditSink[] = [
      new JsonlFileAuditSink(env.AUDIT_LOG_PATH),
      ...(options?.extraSinks ?? []),
    ];
    const logger =
      options?.logger ??
      pino({
        level: env.LOG_LEVEL,
        base: { component: "audit" },
      });
    return new AuditService({ sinks, logger });
  }

  async record(input: AuditEventInput): Promise<void> {
    const record: AuditRecord = {
      timestamp: new Date().toISOString(),
      team: input.team,
      endpoint: input.endpoint,
      query: sanitizeAuditQuery(input.query),
      outcome: input.outcome,
      correlationId: input.correlationId,
    };

    this.logger.info(
      {
        audit: true,
        ...record,
      },
      "audit_event",
    );

    for (const sink of this.sinks) {
      await sink.write(record);
    }
  }

  /** @deprecated Prefer record() */
  async append(input: AuditEventInput): Promise<void> {
    await this.record(input);
  }
}

export function createInMemoryAuditService(): AuditService & {
  readonly records: readonly AuditRecord[];
} {
  const memorySink = new InMemoryAuditSink();
  const service = new AuditService({
    sinks: [memorySink],
    logger: pino({ level: "silent" }),
  });
  return Object.assign(service, {
    get records(): readonly AuditRecord[] {
      return memorySink.records;
    },
  });
}

export function createAuditEventInput(
  partial: Omit<AuditEventInput, "correlationId"> & {
    correlationId?: string;
  },
): AuditEventInput {
  return {
    ...partial,
    correlationId: partial.correlationId ?? createCorrelationId(),
  };
}