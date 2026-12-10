import { AppError } from "../shared/errors.js";

/** Indistinguishable response for missing and unauthorized document sections (A2). */
export class KnowledgeNotFoundError extends AppError {
  constructor() {
    super("Not found", 404);
    this.name = "KnowledgeNotFoundError";
  }
}