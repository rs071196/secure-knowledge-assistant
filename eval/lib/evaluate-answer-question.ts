import type { ChunkMode } from "../../src/config/env.js";
import type { LangGraphAskWorkflow } from "../../src/agent/graph.js";
import { buildPrincipal } from "../../src/auth/acl.js";
import type { KnowledgeCitation } from "../../src/knowledge/types.js";
import type { ApiKeyTeam, AnswerQuestionFixture, QuestionEvalResult } from "./types.js";
import {
  searchTopChunkIds,
  type EvalCorpusStack,
} from "./corpus-stack.js";
import { scoreAnswer } from "./score-answer.js";
import { scoreCitations } from "./score-citation.js";
import { computeRetrievalMetrics } from "./score-retrieval.js";

function principalForTeam(team: ApiKeyTeam) {
  return buildPrincipal(team, `${team}-eval`);
}

export function expectedSectionKeys(
  stack: EvalCorpusStack,
  specs: readonly { docId: string; sectionId: string }[],
): string[] {
  return specs
    .map((spec) => stack.chunkIdForCitation(spec) ?? `${spec.docId}::${spec.sectionId}`)
    .map((chunkId) => {
      const parts = chunkId.split("::");
      if (parts.length >= 3) {
        return `${parts[0]}::${parts[2]}`;
      }
      return chunkId;
    });
}

/** For chapter chunks, parent chapter keys count toward hit@5 but not subsection citation. */
export function expandHitKeysForChunkMode(
  sectionKeys: readonly string[],
  chunkMode: ChunkMode,
): string[] {
  const expanded = new Set(sectionKeys);
  if (chunkMode !== "chapter") {
    return [...expanded];
  }
  for (const key of sectionKeys) {
    const separator = key.indexOf("::");
    if (separator === -1) {
      continue;
    }
    const docId = key.slice(0, separator);
    const sectionId = key.slice(separator + 2);
    const slash = sectionId.indexOf("/");
    if (slash > 0) {
      expanded.add(`${docId}::${sectionId.slice(0, slash)}`);
    }
  }
  return [...expanded];
}

export async function evaluateAnswerQuestion(
  fixture: AnswerQuestionFixture,
  stack: EvalCorpusStack,
  askWorkflow: LangGraphAskWorkflow | null,
  options: {
    chunkMode: ChunkMode;
    hitLimit?: number;
    actual?: { answer: string; citations: KnowledgeCitation[] };
  },
): Promise<QuestionEvalResult> {
  const hitLimit = options.hitLimit ?? 5;
  const principal = principalForTeam(fixture.apiKeyTeam);
  const retrieval = await searchTopChunkIds(
    stack.knowledgeService,
    principal,
    fixture.question,
    hitLimit,
    stack.retrievalSettings,
  );

  const citationSectionSets =
    fixture.acceptableCitationSets && fixture.acceptableCitationSets.length > 0
      ? fixture.acceptableCitationSets.map((set) => expectedSectionKeys(stack, set))
      : [expectedSectionKeys(stack, fixture.expectedCitations)];

  let actualAnswer = options.actual?.answer ?? "";
  let actualCitations = options.actual?.citations ?? [];

  if (!options.actual && askWorkflow) {
    const response = await askWorkflow.invoke({
      question: fixture.question,
      principal,
    });
    actualAnswer = response.answer;
    actualCitations = response.citations;
  }

  const answerScore = scoreAnswer(actualAnswer, fixture.answer);
  const citationScore = scoreCitations(
    actualCitations,
    fixture.expectedCitations,
    fixture.acceptableCitationSets,
  );

  if (fixture.allowPartialAnswer && fixture.partialAnswer) {
    const partial = scoreAnswer(actualAnswer, fixture.partialAnswer);
    if (partial.correct && citationScore.correct) {
      answerScore.correct = true;
    }
  }

  const hitAt5 = citationSectionSets.some((set) => {
    const targets = expandHitKeysForChunkMode(set, options.chunkMode);
    return targets.some((key) => retrieval.sectionKeys.includes(key));
  });

  const retrievalScore = computeRetrievalMetrics(
    retrieval.sectionKeys,
    citationSectionSets[0] ?? [],
    actualCitations,
    fixture.expectedCitations,
    fixture.acceptableCitationSets,
  );
  retrievalScore.hitAt5 = hitAt5;

  return {
    id: fixture.id,
    category: fixture.category,
    question: fixture.question,
    passed: answerScore.correct && citationScore.correct,
    answerScore,
    citationScore,
    retrieval: retrievalScore,
    actualAnswer,
  };
}