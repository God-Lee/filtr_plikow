const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { appendAnalyticsEvent, sanitizePaths } = require("./analytics.cjs");

async function createProject(rootPath, projectName) {
  await fs.mkdir(path.join(rootPath, projectName, "4. Projektowanie", "2. EDT"), { recursive: true });
  await fs.mkdir(path.join(rootPath, projectName, "4. Projektowanie", "3. PDF"), { recursive: true });
}

async function readJsonl(filePath) {
  const raw = await fs.readFile(filePath, "utf8");
  return raw.trim().split("\n").map((line) => JSON.parse(line));
}

test("writes search events to project analytics JSONL", async () => {
  const rootPath = await fs.mkdtemp(path.join(os.tmpdir(), "znajdek-analytics-projects-"));
  const userDataPath = await fs.mkdtemp(path.join(os.tmpdir(), "znajdek-analytics-user-"));

  try {
    await createProject(rootPath, "25145 Projekt");
    const filePath = path.join(
      rootPath,
      "25145 Projekt",
      "4. Projektowanie",
      "3. PDF",
      "1. Architektura",
      "25145-PW-AR-ROG-P0-A01-R00-S0.pdf",
    );

    const result = await appendAnalyticsEvent({
      projectsRoot: rootPath,
      userDataPath,
      event: {
        kind: "search",
        projectName: "25145 Projekt",
        query: "rzut parteru",
        file: {
          absolutePath: filePath,
        },
      },
    });

    const analyticsPath = path.join(
      rootPath,
      "25145 Projekt",
      "4. Projektowanie",
      ".znajdek",
      "search-events.jsonl",
    );
    const [event] = await readJsonl(analyticsPath);

    assert.deepEqual(result, { saved: true, storage: "project" });
    assert.equal(event.kind, "search");
    assert.equal(event.installationId.length > 0, true);
    assert.equal(event.file.absolutePath, "4. Projektowanie/3. PDF/1. Architektura/25145-PW-AR-ROG-P0-A01-R00-S0.pdf");
  } finally {
    await fs.rm(rootPath, { recursive: true, force: true });
    await fs.rm(userDataPath, { recursive: true, force: true });
  }
});

test("uses separate files for feedback and human label suggestions", async () => {
  const rootPath = await fs.mkdtemp(path.join(os.tmpdir(), "znajdek-analytics-projects-"));
  const userDataPath = await fs.mkdtemp(path.join(os.tmpdir(), "znajdek-analytics-user-"));

  try {
    await createProject(rootPath, "25145 Projekt");

    await appendAnalyticsEvent({
      projectsRoot: rootPath,
      userDataPath,
      event: { kind: "search-feedback", projectName: "25145 Projekt", query: "detal", rating: "down" },
    });
    await appendAnalyticsEvent({
      projectsRoot: rootPath,
      userDataPath,
      event: { kind: "human-label-suggestion", projectName: "25145 Projekt", labelKey: "AR|DET|XX" },
    });

    const analyticsFolder = path.join(rootPath, "25145 Projekt", "4. Projektowanie", ".znajdek");

    assert.equal((await readJsonl(path.join(analyticsFolder, "search-feedback.jsonl")))[0].kind, "search-feedback");
    assert.equal(
      (await readJsonl(path.join(analyticsFolder, "human-label-suggestions.jsonl")))[0].kind,
      "human-label-suggestion",
    );
  } finally {
    await fs.rm(rootPath, { recursive: true, force: true });
    await fs.rm(userDataPath, { recursive: true, force: true });
  }
});

test("falls back to local analytics folder when project cannot be resolved", async () => {
  const userDataPath = await fs.mkdtemp(path.join(os.tmpdir(), "znajdek-analytics-user-"));

  try {
    const result = await appendAnalyticsEvent({
      projectsRoot: "",
      userDataPath,
      event: { kind: "search", projectName: "Brak", query: "test" },
    });

    const events = await readJsonl(path.join(userDataPath, ".znajdek", "search-events.jsonl"));

    assert.deepEqual(result, { saved: true, storage: "local" });
    assert.equal(events[0].query, "test");
  } finally {
    await fs.rm(userDataPath, { recursive: true, force: true });
  }
});

test("sanitizes absolute project paths inside nested payloads", () => {
  const projectPath = path.join("C:", "projekty", "25145 Projekt");
  const payload = sanitizePaths(
    {
      files: [
        {
          absolutePath: path.join(projectPath, "4. Projektowanie", "3. PDF", "plik.pdf"),
        },
      ],
    },
    projectPath,
  );

  assert.equal(payload.files[0].absolutePath, "4. Projektowanie/3. PDF/plik.pdf");
});
