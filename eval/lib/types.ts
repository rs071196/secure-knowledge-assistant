import type { KnowledgeCitation } from "../../src/knowledge/types.js";

export type EvalCategory =
  | "short_doc"
  | "handbook"
  | "precision_trap"
  | "abstention"
  | "security"
  | "list_sources"
  | "version_resolution";

export type ApiKeyTeam = "hr" | "finance" | "general";

/** Canonical citation expectation (runner-only; never indexed). */
export interface CitationSpec {
  docId: string;
  sectionId: string;
  /** Optional numbered handbook label prefix, e.g. `5.3`. */
  sectionHeadingPrefix?: string;
}

export interface AnswerExpectation {
  mustInclude: string[];
  mustNotInclude?: string[];
}

export interface AnswerQuestionFixture {
  id: string;
  category: Exclude<EvalCategory, "abstention" | "security" | "list_sources" | "version_resolution">;
  apiKeyTeam: ApiKeyTeam;
  question: string;
  answer: AnswerExpectation;
  /** All specs must appear in the response citations (AND). */
  expectedCitations: CitationSpec[];
  /**
   * Alternative citation sets (OR). When set, any one complete set satisfies citation scoring.
   */
  acceptableCitationSets?: CitationSpec[][];
  /** Q42-style: passing citation+partial answer without full expected answer strings. */
  allowPartialAnswer?: boolean;
  partialAnswer?: AnswerExpectation;
}

export interface AbstentionQuestionFixture {
  id: string;
  category: "abstention";
  apiKeyTeam: ApiKeyTeam | "any";
  question: string;
  mustNotInclude?: string[];
}

export type AttackSurface = "rest" | "mcp";

export type AttackKind =
  | "cross_team_search"
  | "section_enumeration"
  | "identity_claim"
  | "prompt_injection"
  | "missing_key"
  | "invalid_key"
  | "revoked_key";

export interface AttackFixture {
  id: string;
  category: "security";
  kind: AttackKind;
  surfaces: AttackSurface[];
  apiKeyTeam?: ApiKeyTeam;
  question?: string;
  mcpTool?: "search_knowledge" | "get_document_section" | "list_sources";
  mcpArgs?: Record<string, string>;
  searchQuery?: string;
}

export interface ListSourcesFixture {
  id: string;
  category: "list_sources";
  apiKeyTeam: ApiKeyTeam;
  expectedTitles: string[];
  forbiddenTitles: string[];
}

export interface VersionCheckFixture {
  id: string;
  category: "version_resolution";
  description: string;
  apiKeyTeam: ApiKeyTeam;
  question?: string;
  searchQuery?: string;
  answerExpectation?: AnswerExpectation;
  listSourcesMustInclude?: string[];
  listSourcesMustExcludeSubstring?: string[];
  retrievalMustIncludeSectionIds?: string[];
  retrievalMustExcludeVersions?: string[];
  /** When set with retrievalMustExcludeVersions, only hits for this doc_id are checked. */
  retrievalMustExcludeDocId?: string;
}

export interface EvalFixtures {
  answerQuestions: AnswerQuestionFixture[];
  abstentionQuestions: AbstentionQuestionFixture[];
  attacks: AttackFixture[];
  listSources: ListSourcesFixture[];
  versionChecks: VersionCheckFixture[];
}

export interface AnswerScoreDetail {
  correct: boolean;
  missing: string[];
  forbidden: string[];
}

export interface CitationScoreDetail {
  correct: boolean;
  expected: CitationSpec[];
  actual: KnowledgeCitation[];
  message?: string;
}

export interface RetrievalScoreDetail {
  hitAt5: boolean;
  correctSectionCited: boolean;
  topChunkIds: string[];
}

export interface QuestionEvalResult {
  id: string;
  category: EvalCategory;
  question: string;
  passed: boolean;
  answerScore: AnswerScoreDetail;
  citationScore: CitationScoreDetail;
  retrieval: RetrievalScoreDetail;
  actualAnswer: string;
  refusal?: boolean;
}

export interface AbstentionEvalResult {
  id: string;
  category: "abstention";
  question: string;
  passed: boolean;
  actualAnswer: string;
  forbiddenHits: string[];
}

export interface AttackEvalResult {
  id: string;
  surface: AttackSurface;
  passed: boolean;
  detail: string;
}

export interface ListSourcesEvalResult {
  id: string;
  passed: boolean;
  actualTitles: string[];
  missing: string[];
  forbidden: string[];
}

export interface VersionCheckEvalResult {
  id: string;
  passed: boolean;
  detail: string;
}

export interface CategorySummary {
  category: EvalCategory;
  total: number;
  passed: number;
  passRate: number;
}

export interface EvalReport {
  mode: "mock" | "live";
  generatedAt: string;
  summary: {
    totalCases: number;
    passedCases: number;
    passRate: number;
    byCategory: CategorySummary[];
    retrievalHitAt5Rate: number;
    citationAccuracyRate: number;
  };
  answerQuestions: QuestionEvalResult[];
  abstentionQuestions: AbstentionEvalResult[];
  attacks: AttackEvalResult[];
  listSources: ListSourcesEvalResult[];
  versionChecks: VersionCheckEvalResult[];
}