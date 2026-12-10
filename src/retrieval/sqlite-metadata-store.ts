import fs from "node:fs";
import path from "node:path";

import Database from "better-sqlite3";

import type { Env } from "../config/env.js";
import type { SectionChunk } from "../ingestion/types.js";
import type { DocTeam } from "../shared/types.js";
import { toFtsMatchQuery } from "./fts-query.js";
import type {
  LatestDocumentSourceRow,
  LexicalSearchHit,
  LexicalSearchOptions,
  MetadataStore,
  StoredChunkRecord,
} from "./metadata-store.js";

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS chunks (
  chunk_id TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL,
  title TEXT NOT NULL,
  team TEXT NOT NULL,
  version TEXT NOT NULL,
  date TEXT NOT NULL,
  is_latest INTEGER NOT NULL,
  section_id TEXT NOT NULL,
  section_heading TEXT NOT NULL,
  chapter_heading TEXT,
  source_path TEXT NOT NULL,
  source_line_start INTEGER NOT NULL,
  level INTEGER NOT NULL,
  content TEXT NOT NULL,
  body TEXT NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS chunk_lexical USING fts5(
  lexical_text,
  chunk_id UNINDEXED,
  team UNINDEXED,
  is_latest UNINDEXED
);
`;

function mapRow(row: Record<string, unknown>): StoredChunkRecord {
  return {
    chunkId: String(row.chunk_id),
    docId: String(row.doc_id),
    title: String(row.title),
    team: row.team as DocTeam,
    version: String(row.version),
    date: String(row.date),
    isLatest: Number(row.is_latest) === 1,
    sectionId: String(row.section_id),
    sectionHeading: String(row.section_heading),
    chapterHeading:
      row.chapter_heading === null ||
      row.chapter_heading === undefined ||
      typeof row.chapter_heading !== "string"
        ? null
        : row.chapter_heading,
    level: Number(row.level) === 3 ? 3 : 2,
    sourcePath: String(row.source_path),
    sourceLineStart: Number(row.source_line_start),
    content: String(row.content),
    body: String(row.body),
  };
}

function teamPlaceholders(count: number): string {
  return new Array(count).fill("?").join(", ");
}

export function createSqliteMetadataStoreFromEnv(env: Env): SqliteMetadataStore {
  return new SqliteMetadataStore(env.SQLITE_PATH);
}

export class SqliteMetadataStore implements MetadataStore {
  private readonly db: Database.Database;

  constructor(databasePath: string) {
    if (databasePath === ":memory:") {
      this.db = new Database(":memory:");
    } else {
      const absolutePath = path.resolve(databasePath);
      fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
      this.db = new Database(absolutePath);
    }
    this.db.pragma("journal_mode = WAL");
    this.db.exec(SCHEMA_SQL);
  }

  upsertChunks(chunks: readonly SectionChunk[]): Promise<void> {
    if (chunks.length === 0) {
      return Promise.resolve();
    }

    const upsert = this.db.prepare(`
      INSERT INTO chunks (
        chunk_id, doc_id, title, team, version, date, is_latest,
        section_id, section_heading, chapter_heading, source_path,
        source_line_start, level, content, body
      ) VALUES (
        @chunkId, @docId, @title, @team, @version, @date, @isLatest,
        @sectionId, @sectionHeading, @chapterHeading, @sourcePath,
        @sourceLineStart, @level, @content, @body
      )
      ON CONFLICT(chunk_id) DO UPDATE SET
        doc_id = excluded.doc_id,
        title = excluded.title,
        team = excluded.team,
        version = excluded.version,
        date = excluded.date,
        is_latest = excluded.is_latest,
        section_id = excluded.section_id,
        section_heading = excluded.section_heading,
        chapter_heading = excluded.chapter_heading,
        source_path = excluded.source_path,
        source_line_start = excluded.source_line_start,
        level = excluded.level,
        content = excluded.content,
        body = excluded.body
    `);

    const deleteLexical = this.db.prepare(
      `DELETE FROM chunk_lexical WHERE chunk_id = ?`,
    );
    const insertLexical = this.db.prepare(`
      INSERT INTO chunk_lexical (lexical_text, chunk_id, team, is_latest)
      VALUES (@lexicalText, @chunkId, @team, @isLatest)
    `);

    const write = this.db.transaction((batch: readonly SectionChunk[]) => {
      for (const chunk of batch) {
        const isLatest = chunk.isLatest ? 1 : 0;
        upsert.run({
          chunkId: chunk.chunkId,
          docId: chunk.docId,
          title: chunk.title,
          team: chunk.team,
          version: chunk.version,
          date: chunk.date,
          isLatest,
          sectionId: chunk.sectionId,
          sectionHeading: chunk.sectionHeading,
          chapterHeading: chunk.chapterHeading,
          sourcePath: chunk.sourcePath,
          sourceLineStart: chunk.sourceLineStart,
          level: chunk.level,
          content: chunk.content,
          body: chunk.body,
        });

        deleteLexical.run(chunk.chunkId);
        insertLexical.run({
          lexicalText: `${chunk.title}\n${chunk.sectionHeading}\n${chunk.content}`,
          chunkId: chunk.chunkId,
          team: chunk.team,
          isLatest,
        });
      }
    });

    write(chunks);
    return Promise.resolve();
  }

  pruneOrphans(retainedChunkIds: ReadonlySet<string>): Promise<number> {
    const existing = this.db
      .prepare(`SELECT chunk_id FROM chunks`)
      .all() as { chunk_id: string }[];

    const orphanIds = existing
      .map((row) => row.chunk_id)
      .filter((chunkId) => !retainedChunkIds.has(chunkId));

    if (orphanIds.length === 0) {
      return Promise.resolve(0);
    }

    const deleteChunk = this.db.prepare(`DELETE FROM chunks WHERE chunk_id = ?`);
    const deleteLexical = this.db.prepare(
      `DELETE FROM chunk_lexical WHERE chunk_id = ?`,
    );

    const prune = this.db.transaction((ids: readonly string[]) => {
      for (const chunkId of ids) {
        deleteChunk.run(chunkId);
        deleteLexical.run(chunkId);
      }
    });
    prune(orphanIds);
    return Promise.resolve(orphanIds.length);
  }

  searchLexical(
    query: string,
    options: LexicalSearchOptions,
  ): Promise<LexicalSearchHit[]> {
    const ftsQuery = toFtsMatchQuery(query);
    if (!ftsQuery || options.allowedDocTeams.length === 0) {
      return Promise.resolve([]);
    }

    const latestOnly = options.latestOnly ?? true;
    const teams = [...options.allowedDocTeams];

    const sql = `
      SELECT chunk_id, bm25(chunk_lexical) AS score
      FROM chunk_lexical
      WHERE lexical_text MATCH ?
        AND team IN (${teamPlaceholders(teams.length)})
        AND is_latest ${latestOnly ? "= 1" : "IN (0, 1)"}
      ORDER BY score ASC
      LIMIT ?
    `;

    const rows = this.db
      .prepare(sql)
      .all(ftsQuery, ...teams, options.limit) as {
      chunk_id: string;
      score: number;
    }[];

    return Promise.resolve(
      rows.map((row) => ({
        chunkId: row.chunk_id,
        score: row.score,
      })),
    );
  }

  getChunksByIds(
    chunkIds: readonly string[],
    options: {
      allowedDocTeams: readonly DocTeam[];
      latestOnly?: boolean;
    },
  ): Promise<StoredChunkRecord[]> {
    if (chunkIds.length === 0 || options.allowedDocTeams.length === 0) {
      return Promise.resolve([]);
    }

    const latestOnly = options.latestOnly ?? true;
    const teams = [...options.allowedDocTeams];

    const sql = `
      SELECT *
      FROM chunks
      WHERE chunk_id IN (${teamPlaceholders(chunkIds.length)})
        AND team IN (${teamPlaceholders(teams.length)})
        AND is_latest ${latestOnly ? "= 1" : "IN (0, 1)"}
    `;

    const rows = this.db
      .prepare(sql)
      .all(...chunkIds, ...teams) as Record<string, unknown>[];

    return Promise.resolve(rows.map(mapRow));
  }

  findLatestSection(
    docId: string,
    sectionId: string,
  ): Promise<StoredChunkRecord | null> {
    const row = this.db
      .prepare(
        `
      SELECT *
      FROM chunks
      WHERE doc_id = ?
        AND section_id = ?
        AND is_latest = 1
      LIMIT 1
    `,
      )
      .get(docId, sectionId) as Record<string, unknown> | undefined;

    return Promise.resolve(row ? mapRow(row) : null);
  }

  listLatestDocumentSources(): Promise<LatestDocumentSourceRow[]> {
    const rows = this.db
      .prepare(
        `
      SELECT doc_id, title, team, version, date
      FROM chunks
      WHERE is_latest = 1
      GROUP BY doc_id
      ORDER BY title COLLATE NOCASE ASC
    `,
      )
      .all() as {
      doc_id: string;
      title: string;
      team: string;
      version: string;
      date: string;
    }[];

    return Promise.resolve(
      rows.map((row) => ({
        docId: row.doc_id,
        title: row.title,
        team: row.team as DocTeam,
        version: row.version,
        date: row.date,
      })),
    );
  }

  close(): void {
    this.db.close();
  }
}