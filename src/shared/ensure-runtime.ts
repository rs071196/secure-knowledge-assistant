const requiredMajor = 22;
const major = Number.parseInt(process.versions.node.split(".")[0] ?? "", 10);

if (!Number.isFinite(major) || major < requiredMajor) {
  console.error(
    `Node.js ${requiredMajor}+ is required (current: ${process.versions.node}).\n` +
      "Run: nvm use 22   (see .nvmrc in the project root)",
  );
  process.exit(1);
}

if (typeof globalThis.Response === "undefined") {
  console.error(
    "Global fetch/Response is not available. Upgrade Node.js (22+) and retry.",
  );
  process.exit(1);
}