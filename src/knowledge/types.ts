export interface KnowledgeCitation {
  docId: string;
  title: string;
  version: string;
  date: string;
  sectionId: string;
  sectionHeading: string;
  chapterHeading: string | null;
  sourcePath: string;
  sourceLineStart: number;
  level: 2 | 3;
}

export interface SearchKnowledgeResultItem {
  citation: KnowledgeCitation;
  content: string;
  body: string;
  score: number;
}

export interface DocumentSectionResult {
  citation: KnowledgeCitation;
  body: string;
}

export interface ListedSource {
  title: string;
}