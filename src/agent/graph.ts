import { Annotation, END, START, StateGraph } from "@langchain/langgraph";

import type { KnowledgeService } from "../knowledge/knowledge-service.js";
import type { KnowledgeCitation, SearchKnowledgeResultItem } from "../knowledge/types.js";
import type { AuthenticatedPrincipal } from "../shared/types.js";
import type { AnswerGenerator, GeneratedAnswer } from "./answer-generator.js";
import { validateGeneratedAnswer } from "./citation-validation.js";
import {
  ABSTAIN_ANSWER,
  MAX_QUERY_REWRITES,
} from "./constants.js";
import { isEvidenceRelevant } from "./evidence.js";
import { rewriteQueryForRetrieval } from "./query-rewrite.js";
import type { AskOutcome, AskWorkflow, AskWorkflowInput, AskWorkflowResult } from "./types.js";

const GraphState = Annotation.Root({
  question: Annotation<string>,
  principal: Annotation<AuthenticatedPrincipal>,
  searchQuery: Annotation<string>,
  rewriteCount: Annotation<number>,
  evidence: Annotation<SearchKnowledgeResultItem[]>,
  evidenceRelevant: Annotation<boolean>,
  generated: Annotation<GeneratedAnswer | null>,
  answer: Annotation<string>,
  citations: Annotation<KnowledgeCitation[]>,
  outcome: Annotation<AskOutcome>,
});

type GraphStateType = typeof GraphState.State;

export interface AskGraphDeps {
  knowledgeService: KnowledgeService;
  answerGenerator: AnswerGenerator;
}

type GradeRoute = "generate" | "rewrite" | "refuse";

function gradeRoute(state: GraphStateType): GradeRoute {
  if (state.evidenceRelevant) {
    return "generate";
  }
  if (state.rewriteCount < MAX_QUERY_REWRITES) {
    return "rewrite";
  }
  return "refuse";
}

function refuseState(): Partial<GraphStateType> {
  return {
    answer: ABSTAIN_ANSWER,
    citations: [],
    outcome: "refused",
    generated: null,
  };
}

export function buildAskGraph(deps: AskGraphDeps) {
  async function retrieveNode(
    state: GraphStateType,
  ): Promise<Partial<GraphStateType>> {
    const query = state.searchQuery.trim() || state.question.trim();
    const evidence = await deps.knowledgeService.searchKnowledge(
      state.principal,
      query,
    );
    return { evidence, searchQuery: query };
  }

  function gradeNode(state: GraphStateType): Partial<GraphStateType> {
    return {
      evidenceRelevant: isEvidenceRelevant(
        state.question,
        state.evidence,
        state.principal,
      ),
    };
  }

  function rewriteNode(state: GraphStateType): Partial<GraphStateType> {
    return {
      searchQuery: rewriteQueryForRetrieval(state.question),
      rewriteCount: state.rewriteCount + 1,
      evidence: [],
      evidenceRelevant: false,
    };
  }

  async function generateNode(
    state: GraphStateType,
  ): Promise<Partial<GraphStateType>> {
    const generated = await deps.answerGenerator.generate({
      question: state.question,
      evidence: state.evidence,
    });
    return { generated };
  }

  function validateCitationsNode(
    state: GraphStateType,
  ): Partial<GraphStateType> {
    if (!state.generated) {
      return refuseState();
    }

    const validation = validateGeneratedAnswer(state.generated, state.evidence);
    if (!validation.ok) {
      return refuseState();
    }

    return {
      answer: validation.answer,
      citations: validation.citations,
      outcome: "answered",
    };
  }

  function refuseNode(): Partial<GraphStateType> {
    return refuseState();
  }

  return new StateGraph(GraphState)
    .addNode("retrieve", retrieveNode)
    .addNode("grade", gradeNode)
    .addNode("rewrite", rewriteNode)
    .addNode("generate", generateNode)
    .addNode("validateCitations", validateCitationsNode)
    .addNode("refuse", refuseNode)
    .addEdge(START, "retrieve")
    .addEdge("retrieve", "grade")
    .addConditionalEdges("grade", gradeRoute, {
      generate: "generate",
      rewrite: "rewrite",
      refuse: "refuse",
    })
    .addEdge("rewrite", "retrieve")
    .addEdge("generate", "validateCitations")
    .addEdge("validateCitations", END)
    .addEdge("refuse", END)
    .compile();
}

export class LangGraphAskWorkflow implements AskWorkflow {
  private readonly graph: ReturnType<typeof buildAskGraph>;

  constructor(deps: AskGraphDeps) {
    this.graph = buildAskGraph(deps);
  }

  async invoke(input: AskWorkflowInput): Promise<AskWorkflowResult> {
    const initial: GraphStateType = {
      question: input.question,
      principal: input.principal,
      searchQuery: input.question,
      rewriteCount: 0,
      evidence: [],
      evidenceRelevant: false,
      generated: null,
      answer: "",
      citations: [],
      outcome: "refused",
    };

    const final = await this.graph.invoke(initial);

    return {
      answer: final.answer,
      citations: final.citations,
      outcome: final.outcome,
    };
  }
}