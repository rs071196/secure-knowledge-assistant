import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROMPTS_DIR = path.dirname(fileURLToPath(import.meta.url));

export function loadPrompt(fileName: string): string {
  const filePath = path.join(PROMPTS_DIR, fileName);
  return fs.readFileSync(filePath, "utf8").trim();
}

export function renderPromptTemplate(
  template: string,
  variables: Readonly<Record<string, string>>,
): string {
  let rendered = template;
  for (const [key, value] of Object.entries(variables)) {
    rendered = rendered.replaceAll(`{{${key}}}`, value);
  }
  return rendered;
}