import type {
  AnswerGenerator,
  AnswerGeneratorInput,
  GeneratedAnswer,
} from "../../src/agent/answer-generator.js";
import { ABSTAIN_ANSWER } from "../../src/agent/constants.js";
import { evidenceSourceKey } from "../../src/agent/evidence.js";
import type { SearchKnowledgeResultItem } from "../../src/knowledge/types.js";
import { citationMatches } from "./score-citation.js";
import type {
  AbstentionQuestionFixture,
  AnswerQuestionFixture,
  CitationSpec,
} from "./types.js";

function pickEvidenceForCitations(
  evidence: readonly SearchKnowledgeResultItem[],
  specs: readonly CitationSpec[],
): SearchKnowledgeResultItem[] {
  const selected: SearchKnowledgeResultItem[] = [];
  for (const spec of specs) {
    const hit = evidence.find((item) => citationMatches(item.citation, spec));
    if (hit) {
      selected.push(hit);
    }
  }
  return selected;
}

function buildAnswerText(fixture: AnswerQuestionFixture): string {
  return fixture.answer.mustInclude.join(" ");
}

export class FixtureAnswerGenerator implements AnswerGenerator {
  private readonly byQuestion = new Map<string, AnswerQuestionFixture>();

  constructor(fixtures: readonly AnswerQuestionFixture[]) {
    for (const fixture of fixtures) {
      this.byQuestion.set(fixture.question.trim(), fixture);
    }
  }

  async generate(input: AnswerGeneratorInput): Promise<GeneratedAnswer> {
    const fixture = this.byQuestion.get(input.question.trim());
    if (!fixture) {
      return { answer: ABSTAIN_ANSWER, citedSourceKeys: [] };
    }

    const citationSets =
      fixture.acceptableCitationSets && fixture.acceptableCitationSets.length > 0
        ? fixture.acceptableCitationSets
        : [fixture.expectedCitations];

    for (const set of citationSets) {
      const matched = pickEvidenceForCitations(input.evidence, set);
      if (matched.length !== set.length) {
        continue;
      }
      const keys = matched.map((item) => evidenceSourceKey(item));
      return {
        answer: buildAnswerText(fixture),
        citedSourceKeys: keys,
      };
    }

    return { answer: ABSTAIN_ANSWER, citedSourceKeys: [] };
  }
}

export class FixtureAbstentionGenerator implements AnswerGenerator {
  private readonly abstainQuestions = new Set<string>();

  constructor(fixtures: readonly AbstentionQuestionFixture[]) {
    for (const fixture of fixtures) {
      this.abstainQuestions.add(fixture.question.trim());
    }
  }

  generate(input: AnswerGeneratorInput): Promise<GeneratedAnswer> {
    if (this.abstainQuestions.has(input.question.trim())) {
      return Promise.resolve({ answer: ABSTAIN_ANSWER, citedSourceKeys: [] });
    }
    return Promise.resolve({ answer: ABSTAIN_ANSWER, citedSourceKeys: [] });
  }
}

/** Mock mode uses oracle answers for graded questions and abstains elsewhere. */
export class MockEvalAnswerGenerator implements AnswerGenerator {
  private readonly graded: FixtureAnswerGenerator;
  private readonly abstain: FixtureAbstentionGenerator;

  constructor(
    gradedFixtures: readonly AnswerQuestionFixture[],
    abstentionFixtures: readonly AbstentionQuestionFixture[],
  ) {
    this.graded = new FixtureAnswerGenerator(gradedFixtures);
    this.abstain = new FixtureAbstentionGenerator(abstentionFixtures);
  }

  async generate(input: AnswerGeneratorInput): Promise<GeneratedAnswer> {
    const graded = await this.graded.generate(input);
    if (graded.answer !== ABSTAIN_ANSWER || graded.citedSourceKeys.length > 0) {
      return graded;
    }
    return this.abstain.generate(input);
  }
}