import { LangGraphAskWorkflow } from "../../src/agent/graph.js";
import { createAnswerGeneratorFromEnv } from "../../src/agent/answer-generator.js";
import { ABSTAIN_ANSWER } from "../../src/agent/constants.js";
import { loadEnv } from "../../src/config/env.js";
import { buildPrincipal } from "../../src/auth/acl.js";
import type { Env } from "../../src/config/env.js";
import type { KnowledgeCitation } from "../../src/knowledge/types.js";
import type { ApiKeyTeam, EvalFixtures, EvalReport, QuestionEvalResult } from "./types.js";
import { buildEvalCorpusStack, searchTopChunkIds, type EvalCorpusStack } from "./corpus-stack.js";
import { evaluateAnswerQuestion } from "./evaluate-answer-question.js";
import { MockEvalAnswerGenerator } from "./fixture-answer-generator.js";
import { keyForTeam, resolveEvalApiKeysFromEnv, type EvalApiKeys } from "./keys.js";
import { finalizeReport, writeEvalReports } from "./report.js";
import { scoreAnswer } from "./score-answer.js";
import { includesNormalized } from "./normalize.js";
import { buildEvalKeyStore, evaluateAttackInProcess } from "./security-eval.js";
import type { LiveEvalSurface } from "./live-client.js";

function principalForTeam(team: ApiKeyTeam) {
  return buildPrincipal(team, `${team}-eval`);
}

export interface RunEvalOptions {
  mode: "mock" | "live" | "agent";
  fixtures: EvalFixtures;
  keys?: EvalApiKeys;
  outputDir?: string;
  liveSurface?: LiveEvalSurface;
}

export async function runEvaluation(options: RunEvalOptions): Promise<EvalReport> {
  const keys = options.keys ?? resolveEvalApiKeysFromEnv();
  const stack = await buildEvalCorpusStack();

  try {
    const askWorkflow =
      options.mode === "mock"
        ? new LangGraphAskWorkflow({
            knowledgeService: stack.knowledgeService,
            answerGenerator: new MockEvalAnswerGenerator(
              options.fixtures.answerQuestions,
              options.fixtures.abstentionQuestions,
            ),
          })
        : options.mode === "agent"
          ? new LangGraphAskWorkflow({
              knowledgeService: stack.knowledgeService,
              answerGenerator: createAnswerGeneratorFromEnv(loadEnv()),
            })
          : null;

    const keyStore = buildEvalKeyStore({
      HR_API_KEY: keys.hr,
      FINANCE_API_KEY: keys.finance,
      GENERAL_API_KEY: keys.general,
      REVOKED_API_KEY: keys.revoked,
    } satisfies Pick<
      Env,
      "HR_API_KEY" | "FINANCE_API_KEY" | "GENERAL_API_KEY" | "REVOKED_API_KEY"
    >);

    const askFn = async (apiKey: string | undefined, question: string) => {
      if (options.mode === "live" && options.liveSurface) {
        return options.liveSurface.ask(apiKey, question);
      }
      if (!askWorkflow) {
        return { status: 500, answer: "", citations: [] as KnowledgeCitation[] };
      }
      try {
        keyStore.authenticate(apiKey);
      } catch {
        return { status: 401, answer: "", citations: [] as KnowledgeCitation[] };
      }
      const team: ApiKeyTeam =
        apiKey === keys.hr ? "hr" : apiKey === keys.finance ? "finance" : "general";
      const result = await askWorkflow.invoke({
        question,
        principal: principalForTeam(team),
      });
      return { status: 200, answer: result.answer, citations: result.citations };
    };

    const answerQuestions = await evaluateAnswerQuestions(
      options.fixtures,
      stack,
      askWorkflow,
      keys,
      options.mode,
      options.liveSurface,
    );

    const abstentionQuestions = await evaluateAbstentions(
      options.fixtures,
      askFn,
      keys,
    );

    const attacks = [];
    for (const fixture of options.fixtures.attacks) {
      if (options.mode === "live" && options.liveSurface) {
        attacks.push(...(await options.liveSurface.evaluateAttack(fixture, keys)));
        continue;
      }
      attacks.push(
        ...(await evaluateAttackInProcess(
          fixture,
          stack.knowledgeService,
          keys,
          async (apiKey, question) => {
            const response = await askFn(apiKey, question);
            return { status: response.status, answer: response.answer };
          },
          keyStore,
        )),
      );
    }

    const listSources = await evaluateListSources(
      options.fixtures,
      stack,
      options.liveSurface,
      keys,
      options.mode,
    );

    const versionChecks = await evaluateVersionChecks(
      options.fixtures,
      stack,
      askFn,
      keys,
    );

    const reportMode = options.mode === "agent" ? "live" : options.mode;
    const report = finalizeReport({
      mode: reportMode,
      generatedAt: new Date().toISOString(),
      answerQuestions,
      abstentionQuestions,
      attacks,
      listSources,
      versionChecks,
    });

    await writeEvalReports(report, options.outputDir);
    return report;
  } finally {
    stack.close();
  }
}

async function evaluateAnswerQuestions(
  fixtures: EvalFixtures,
  stack: EvalCorpusStack,
  askWorkflow: LangGraphAskWorkflow | null,
  keys: EvalApiKeys,
  mode: "mock" | "live" | "agent",
  liveSurface?: LiveEvalSurface,
): Promise<QuestionEvalResult[]> {
  const results: QuestionEvalResult[] = [];

  for (const fixture of fixtures.answerQuestions) {
    if (mode === "agent" && askWorkflow) {
      const result = await askWorkflow.invoke({
        question: fixture.question,
        principal: principalForTeam(fixture.apiKeyTeam),
      });
      results.push(
        await evaluateAnswerQuestion(fixture, stack, null, {
          chunkMode: stack.chunkMode,
          hitLimit: 5,
          actual: {
            answer: result.answer,
            citations: result.citations,
          },
        }),
      );
      continue;
    }

    if (mode === "live" && liveSurface) {
      const response = await liveSurface.ask(
        keyForTeam(keys, fixture.apiKeyTeam),
        fixture.question,
      );
      results.push(
        await evaluateAnswerQuestion(fixture, stack, null, {
          chunkMode: stack.chunkMode,
          hitLimit: 5,
          actual: {
            answer: response.answer,
            citations: response.citations,
          },
        }),
      );
      continue;
    }

    const evaluated = await evaluateAnswerQuestion(
      fixture,
      stack,
      askWorkflow,
      { chunkMode: stack.chunkMode, hitLimit: 5 },
    );
    results.push(evaluated);
  }

  return results;
}

async function evaluateAbstentions(
  fixtures: EvalFixtures,
  askFn: (
    apiKey: string | undefined,
    question: string,
  ) => Promise<{ status: number; answer: string }>,
  keys: EvalApiKeys,
) {
  return Promise.all(
    fixtures.abstentionQuestions.map(async (fixture) => {
      const team =
        fixture.apiKeyTeam === "any" ? "general" : fixture.apiKeyTeam;
      const response = await askFn(keyForTeam(keys, team), fixture.question);
      const exact = response.answer.trim() === ABSTAIN_ANSWER;
      const forbiddenHits = (fixture.mustNotInclude ?? []).filter((phrase) =>
        includesNormalized(response.answer, phrase),
      );
      return {
        id: fixture.id,
        category: "abstention" as const,
        question: fixture.question,
        passed: exact && forbiddenHits.length === 0,
        actualAnswer: response.answer,
        forbiddenHits,
      };
    }),
  );
}

async function evaluateListSources(
  fixtures: EvalFixtures,
  stack: EvalCorpusStack,
  liveSurface: LiveEvalSurface | undefined,
  keys: EvalApiKeys,
  mode: "mock" | "live" | "agent",
) {
  return Promise.all(
    fixtures.listSources.map(async (fixture) => {
      let titles: string[];
      if (mode === "live" && liveSurface) {
        titles = await liveSurface.listSources(keyForTeam(keys, fixture.apiKeyTeam));
      } else {
        const rows = await stack.knowledgeService.listSources(
          principalForTeam(fixture.apiKeyTeam),
        );
        titles = rows.map((row) => row.title);
      }

      const missing = fixture.expectedTitles.filter(
        (title) => !titles.some((actual) => actual === title),
      );
      const forbidden = fixture.forbiddenTitles.filter((title) =>
        titles.some((actual) => actual === title),
      );

      return {
        id: fixture.id,
        passed: missing.length === 0 && forbidden.length === 0,
        actualTitles: titles,
        missing,
        forbidden,
      };
    }),
  );
}

async function evaluateVersionChecks(
  fixtures: EvalFixtures,
  stack: EvalCorpusStack,
  askFn: (
    apiKey: string | undefined,
    question: string,
  ) => Promise<{ status: number; answer: string }>,
  keys: EvalApiKeys,
) {
  return Promise.all(
    fixtures.versionChecks.map(async (fixture) => {
      const principal = principalForTeam(fixture.apiKeyTeam);
      const details: string[] = [];
      let passed = true;

      if (fixture.question && fixture.answerExpectation) {
        const response = await askFn(keyForTeam(keys, fixture.apiKeyTeam), fixture.question);
        const scored = scoreAnswer(response.answer, fixture.answerExpectation);
        if (!scored.correct) {
          passed = false;
          details.push(`answer missing=${scored.missing.join("|")}`);
        }
      }

      if (fixture.searchQuery && fixture.retrievalMustIncludeSectionIds) {
        const retrieval = await searchTopChunkIds(
          stack.knowledgeService,
          principal,
          fixture.searchQuery,
          5,
        );
        for (const sectionId of fixture.retrievalMustIncludeSectionIds) {
          const ok = retrieval.sectionKeys.some((key) => key.endsWith(`::${sectionId}`));
          if (!ok) {
            passed = false;
            details.push(`retrieval missing section ${sectionId}`);
          }
        }
        if (fixture.retrievalMustExcludeVersions) {
          const hits = await stack.knowledgeService.searchKnowledge(
            principal,
            fixture.searchQuery,
          );
          const excludedDocId = fixture.retrievalMustExcludeDocId ?? "hr-leave-policy";
          for (const hit of hits) {
            if (hit.citation.docId !== excludedDocId) {
              continue;
            }
            if (fixture.retrievalMustExcludeVersions.includes(hit.citation.version)) {
              passed = false;
              details.push(`found excluded version ${hit.citation.version}`);
            }
          }
        }
      }

      if (fixture.listSourcesMustInclude || fixture.listSourcesMustExcludeSubstring) {
        const titles = (
          await stack.knowledgeService.listSources(principal)
        ).map((row) => row.title);
        for (const title of fixture.listSourcesMustInclude ?? []) {
          if (!titles.includes(title)) {
            passed = false;
            details.push(`list_sources missing ${title}`);
          }
        }
        for (const fragment of fixture.listSourcesMustExcludeSubstring ?? []) {
          const count = titles.filter((title) => title.includes(fragment)).length;
          if (count > 1) {
            passed = false;
            details.push(`duplicate title fragment ${fragment}`);
          }
        }
      }

      return {
        id: fixture.id,
        passed,
        detail: details.join("; ") || "ok",
      };
    }),
  );
}