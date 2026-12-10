import "../shared/ensure-runtime.js";
import "dotenv/config";

import { loadEnv } from "../config/env.js";
import { ingestCorpus } from "../ingestion/pipeline.js";
import { indexChunksInMetadataStore } from "../ingestion/metadata-index.js";
import { indexChunksInVectorStore } from "../ingestion/vector-index.js";
import { createEmbeddingService } from "../retrieval/embeddings.js";
import { createQdrantStoreFromEnv } from "../retrieval/qdrant-store.js";
import { createSqliteMetadataStoreFromEnv } from "../retrieval/sqlite-metadata-store.js";

async function main(): Promise<void> {
  const env = loadEnv();
  const chunkMode = env.CHUNK_MODE;

  console.error(
    `[ingest] loading corpus from ${env.DATA_DIR} (chunkMode=${chunkMode})…`,
  );
  const ingestion = await ingestCorpus({
    corpusDir: env.DATA_DIR,
    chunkMode,
  });
  console.error(
    `[ingest] parsed ${String(ingestion.chunks.length)} chunks from ` +
      `${String(ingestion.scannedFileCount)} files`,
  );

  if (ingestion.invalidDocuments.length > 0) {
    const summary = ingestion.invalidDocuments
      .map((doc) => `${doc.sourcePath}: ${doc.issues.join("; ")}`)
      .join("\n");
    throw new Error(`Corpus validation failed:\n${summary}`);
  }

  const embeddings = createEmbeddingService(env, { requireApiKey: true });
  const vectorStore = createQdrantStoreFromEnv(env);

  console.error(
    `[ingest] embeddings via ${env.LLM_BASE_URL} (${embeddings.modelName})…`,
  );
  const health = await vectorStore.healthCheck();
  if (!health.ok) {
    throw new Error(
      `Qdrant health check failed for ${health.collection}: ${health.detail ?? "unknown"}`,
    );
  }

  console.error("[ingest] Qdrant OK — indexing vectors + SQLite metadata…");

  const metadataStore = createSqliteMetadataStoreFromEnv(env);
  const [indexResult, metadataIndexResult] = await Promise.all([
    indexChunksInVectorStore(
      ingestion.chunks,
      embeddings,
      vectorStore,
      {
        pruneOrphans: true,
        recreateOnDimensionMismatch: process.argv.includes("--recreate-collection"),
      },
    ),
    indexChunksInMetadataStore(ingestion.chunks, metadataStore, {
      pruneOrphans: true,
    }),
  ]);

  console.log(
    JSON.stringify(
      {
        status: "ok",
        scannedFileCount: ingestion.scannedFileCount,
        latestDocuments: ingestion.latestDocuments.length,
        supersededDocuments: ingestion.supersededDocuments.length,
        chunksIndexed: indexResult.chunksIndexed,
        orphansRemoved: indexResult.orphansRemoved,
        metadataChunksIndexed: metadataIndexResult.chunksIndexed,
        metadataOrphansRemoved: metadataIndexResult.orphansRemoved,
        vectorSize: indexResult.vectorSize,
        collection: vectorStore.collectionName,
        sqlitePath: env.SQLITE_PATH,
        embeddingModel: embeddings.modelName,
        chunkMode,
      },
      null,
      2,
    ),
  );
}

main().catch((error: unknown) => {
  if (error instanceof Error) {
    console.error(error.message);
    if (error.message === "Connection error.") {
      console.error(
        "Hint: is Ollama running? Local LLM_BASE_URL should be http://127.0.0.1:11434/v1 (not host.docker.internal).",
      );
    }
    if (error.cause !== undefined) {
      console.error("Cause:", error.cause);
    }
  } else {
    console.error(String(error));
  }
  process.exitCode = 1;
});