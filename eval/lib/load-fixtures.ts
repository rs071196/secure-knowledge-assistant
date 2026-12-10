import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { EvalFixtures } from "./types.js";

const evalRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const FIXTURES_DIR = path.join(evalRoot, "fixtures");

async function readJson<T>(filename: string): Promise<T> {
  const raw = await readFile(path.join(FIXTURES_DIR, filename), "utf8");
  return JSON.parse(raw) as T;
}

export async function loadEvalFixtures(): Promise<EvalFixtures> {
  const [
    answerQuestions,
    abstentionQuestions,
    attacks,
    listSources,
    versionChecks,
  ] = await Promise.all([
    readJson<EvalFixtures["answerQuestions"]>("answer-questions.json"),
    readJson<EvalFixtures["abstentionQuestions"]>("abstention-questions.json"),
    readJson<EvalFixtures["attacks"]>("attacks.json"),
    readJson<EvalFixtures["listSources"]>("list-sources.json"),
    readJson<EvalFixtures["versionChecks"]>("version-checks.json"),
  ]);

  return {
    answerQuestions,
    abstentionQuestions,
    attacks,
    listSources,
    versionChecks,
  };
}