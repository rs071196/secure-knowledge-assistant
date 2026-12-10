import { canAccessDocTeam } from "../auth/acl.js";
import type { AuthenticatedPrincipal } from "../shared/types.js";
import { toChunkCitation, type ChunkCitation } from "../retrieval/citations.js";
import type { KnowledgeRetrievalOptions } from "../retrieval/knowledge-retrieval.js";
import type { KnowledgeRetriever } from "../retrieval/knowledge-retrieval.js";
import type { MetadataStore, StoredChunkRecord } from "../retrieval/metadata-store.js";
import { KnowledgeNotFoundError } from "./errors.js";
import { padElapsed } from "./timing.js";
import type {
  DocumentSectionResult,
  KnowledgeCitation,
  ListedSource,
  SearchKnowledgeResultItem,
} from "./types.js";

export interface KnowledgeServiceOptions {
  /** Minimum latency for indistinguishable not-found section lookups (A2). */
  sectionLookupMinMs?: number;
}

export interface KnowledgeService {
  searchKnowledge(
    principal: AuthenticatedPrincipal,
    query: string,
    options?: KnowledgeRetrievalOptions,
  ): Promise<SearchKnowledgeResultItem[]>;

  getDocumentSection(
    principal: AuthenticatedPrincipal,
    docId: string,
    sectionId: string,
  ): Promise<DocumentSectionResult>;

  listSources(principal: AuthenticatedPrincipal): Promise<ListedSource[]>;
}

export interface KnowledgeServiceDeps {
  retriever: KnowledgeRetriever;
  metadataStore: MetadataStore;
  options?: KnowledgeServiceOptions;
}

function toPublicCitation(chunk: StoredChunkRecord): KnowledgeCitation {
  return fromChunkCitation(toChunkCitation(chunk));
}

function fromChunkCitation(citation: ChunkCitation): KnowledgeCitation {
  return {
    docId: citation.docId,
    title: citation.title,
    version: citation.version,
    date: citation.date,
    sectionId: citation.sectionId,
    sectionHeading: citation.sectionHeading,
    chapterHeading: citation.chapterHeading,
    sourcePath: citation.sourcePath,
    sourceLineStart: citation.sourceLineStart,
    level: citation.level,
  };
}

export class DefaultKnowledgeService implements KnowledgeService {
  private readonly retriever: KnowledgeRetriever;
  private readonly metadataStore: MetadataStore;
  private readonly sectionLookupMinMs: number;

  constructor(deps: KnowledgeServiceDeps) {
    this.retriever = deps.retriever;
    this.metadataStore = deps.metadataStore;
    this.sectionLookupMinMs = deps.options?.sectionLookupMinMs ?? 0;
  }

  async searchKnowledge(
    principal: AuthenticatedPrincipal,
    query: string,
    options?: KnowledgeRetrievalOptions,
  ): Promise<SearchKnowledgeResultItem[]> {
    const hits = await this.retriever.search(
      {
        query,
        allowedDocTeams: principal.allowedDocTeams,
      },
      options,
    );

    return hits.map((hit) => ({
      citation: fromChunkCitation(hit.citation),
      content: hit.content,
      body: hit.body,
      score: hit.score,
    }));
  }

  async getDocumentSection(
    principal: AuthenticatedPrincipal,
    docId: string,
    sectionId: string,
  ): Promise<DocumentSectionResult> {
    const startedAt = Date.now();

    const section = await this.metadataStore.findLatestSection(docId, sectionId);
    const decoy = await this.metadataStore.findLatestSection(
      "__decoy_not_found__",
      "__decoy_not_found__",
    );
    void decoy;

    if (
      !section ||
      !section.isLatest ||
      !canAccessDocTeam(principal, section.team)
    ) {
      await padElapsed(startedAt, this.sectionLookupMinMs);
      throw new KnowledgeNotFoundError();
    }

    return {
      citation: toPublicCitation(section),
      body: section.body,
    };
  }

  async listSources(principal: AuthenticatedPrincipal): Promise<ListedSource[]> {
    const rows = await this.metadataStore.listLatestDocumentSources();

    const titles = rows
      .filter((row) => canAccessDocTeam(principal, row.team))
      .map((row) => row.title);

    return [...new Set(titles)]
      .sort((left, right) => left.localeCompare(right, undefined, { sensitivity: "base" }))
      .map((title) => ({ title }));
  }
}