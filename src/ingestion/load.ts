import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { isExcludedCorpusPath } from "./exclusions.js";

async function walkMarkdownFiles(
  directory: string,
  rootDir: string,
): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    const relativePath = path.relative(rootDir, fullPath);

    if (isExcludedCorpusPath(relativePath)) {
      continue;
    }

    if (entry.isDirectory()) {
      const nested = await walkMarkdownFiles(fullPath, rootDir);
      files.push(...nested);
      continue;
    }

    if (entry.isFile() && entry.name.endsWith(".md")) {
      files.push(fullPath);
    }
  }

  return files.sort();
}

export async function listCorpusMarkdownFiles(corpusDir: string): Promise<string[]> {
  return walkMarkdownFiles(corpusDir, corpusDir);
}

export async function readCorpusFile(filePath: string): Promise<string> {
  return readFile(filePath, "utf8");
}