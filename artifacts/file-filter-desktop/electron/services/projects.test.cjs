const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { getProjectNamingStandardVersion, listProjects, markStatusConflicts } = require("./projects.cjs");

const STATUS_CONFLICT_REASON =
  "W folderze znajdują się dwa te same pliki o różnym statusie, np. S0 i S1";

async function createProject(rootPath, projectName, sourceFolders) {
  const designPath = path.join(rootPath, projectName, "4. Projektowanie");
  await fs.mkdir(designPath, { recursive: true });

  await Promise.all(
    sourceFolders.map((folderName) => fs.mkdir(path.join(designPath, folderName), { recursive: true })),
  );
}

test("lists only projects with EDT and PDF source folders", async () => {
  const rootPath = await fs.mkdtemp(path.join(os.tmpdir(), "znajdek-projects-"));

  try {
    await createProject(rootPath, "25145 Kompletny", ["2. EDT", "3. PDF"]);
    await createProject(rootPath, "25146 Bez PDF", ["2. EDT"]);
    await createProject(rootPath, "25147 Bez EDT", ["3. PDF"]);
    await fs.mkdir(path.join(rootPath, "25148 Bez projektowania"), { recursive: true });
    await fs.writeFile(path.join(rootPath, "README.txt"), "not a project");

    const projectNames = await listProjects(rootPath);

    assert.deepEqual(projectNames, ["25145 Kompletny"]);
  } finally {
    await fs.rm(rootPath, { recursive: true, force: true });
  }
});

test("accepts a selected folder that is already a single project", async () => {
  const rootPath = await fs.mkdtemp(path.join(os.tmpdir(), "znajdek-single-project-"));

  try {
    await fs.mkdir(path.join(rootPath, "4. Projektowanie", "2. EDT"), { recursive: true });
    await fs.mkdir(path.join(rootPath, "4. Projektowanie", "3. PDF"), { recursive: true });

    const projectNames = await listProjects(rootPath);

    assert.deepEqual(projectNames, [path.basename(rootPath)]);
  } finally {
    await fs.rm(rootPath, { recursive: true, force: true });
  }
});

test("uses v3 when project naming standard JSON is missing or invalid", async () => {
  const rootPath = await fs.mkdtemp(path.join(os.tmpdir(), "znajdek-project-standard-"));

  try {
    const projectPath = path.join(rootPath, "25145 Projekt", "4. Projektowanie");
    await fs.mkdir(projectPath, { recursive: true });

    assert.equal(await getProjectNamingStandardVersion(path.join(rootPath, "25145 Projekt")), 3);

    await fs.writeFile(path.join(projectPath, "nazewnictwo.json"), "{ invalid", "utf8");
    assert.equal(await getProjectNamingStandardVersion(path.join(rootPath, "25145 Projekt")), 3);
  } finally {
    await fs.rm(rootPath, { recursive: true, force: true });
  }
});

test("reads v4 from project naming standard JSON", async () => {
  const rootPath = await fs.mkdtemp(path.join(os.tmpdir(), "znajdek-project-standard-"));

  try {
    const projectPath = path.join(rootPath, "25145 Projekt", "4. Projektowanie");
    await fs.mkdir(projectPath, { recursive: true });
    await fs.writeFile(
      path.join(projectPath, "nazewnictwo.json"),
      JSON.stringify({ namingStandardVersion: 4 }),
      "utf8",
    );

    assert.equal(await getProjectNamingStandardVersion(path.join(rootPath, "25145 Projekt")), 4);
  } finally {
    await fs.rm(rootPath, { recursive: true, force: true });
  }
});

function buildFile(overrides) {
  const parsedSegments = {
    projectNumber: "25145",
    phase: "PW",
    disciplineCode: "AR",
    documentType: "PRO",
    buildingCode: undefined,
    level: "P0",
    drawingNumber: "A01",
    revision: "R00",
    status: "S0",
    ...overrides.parsedSegments,
  };

  const fileNameSegments = [
    parsedSegments.projectNumber,
    parsedSegments.phase,
    parsedSegments.disciplineCode,
    parsedSegments.documentType,
    ...(parsedSegments.buildingCode ? [parsedSegments.buildingCode] : []),
    parsedSegments.level,
    parsedSegments.drawingNumber,
    parsedSegments.revision,
    parsedSegments.status,
  ];
  const fileName = fileNameSegments.join("-") + (overrides.extension ?? ".pdf");

  return {
    id: overrides.id ?? fileName,
    fileName,
    folderPath: overrides.folderPath ?? "C:\\projects\\25145\\4. Projektowanie\\3. PDF\\1. Architektura",
    extension: overrides.extension ?? ".pdf",
    isValid: true,
    invalidReason: null,
    parsedSegments,
  };
}

test("marks files with identical names except status in the same folder as invalid", () => {
  const files = [
    buildFile({ id: "s0", parsedSegments: { status: "S0" } }),
    buildFile({ id: "s1", parsedSegments: { status: "S1" } }),
  ];

  markStatusConflicts(files);

  assert.equal(files[0].isValid, false);
  assert.equal(files[0].invalidReason, STATUS_CONFLICT_REASON);
  assert.equal(files[1].isValid, false);
  assert.equal(files[1].invalidReason, STATUS_CONFLICT_REASON);
});

test("keeps matching files with the same status valid", () => {
  const files = [
    buildFile({ id: "first", parsedSegments: { status: "S1" } }),
    buildFile({ id: "second", parsedSegments: { status: "S1" } }),
  ];

  markStatusConflicts(files);

  assert.equal(files[0].isValid, true);
  assert.equal(files[0].invalidReason, null);
  assert.equal(files[1].isValid, true);
  assert.equal(files[1].invalidReason, null);
});

test("keeps files with different extensions valid", () => {
  const files = [
    buildFile({ id: "pdf", extension: ".pdf", parsedSegments: { status: "S0" } }),
    buildFile({ id: "dwg", extension: ".dwg", parsedSegments: { status: "S1" } }),
  ];

  markStatusConflicts(files);

  assert.equal(files[0].isValid, true);
  assert.equal(files[0].invalidReason, null);
  assert.equal(files[1].isValid, true);
  assert.equal(files[1].invalidReason, null);
});

test("keeps files in different folders valid", () => {
  const files = [
    buildFile({
      id: "arch",
      folderPath: "C:\\projects\\25145\\4. Projektowanie\\3. PDF\\1. Architektura",
      parsedSegments: { status: "S0" },
    }),
    buildFile({
      id: "san",
      folderPath: "C:\\projects\\25145\\4. Projektowanie\\3. PDF\\2. Sanitarna",
      parsedSegments: { status: "S1" },
    }),
  ];

  markStatusConflicts(files);

  assert.equal(files[0].isValid, true);
  assert.equal(files[0].invalidReason, null);
  assert.equal(files[1].isValid, true);
  assert.equal(files[1].invalidReason, null);
});

test("keeps v4 files with different buildings valid", () => {
  const files = [
    buildFile({ id: "building-a", parsedSegments: { buildingCode: "A", status: "S0" } }),
    buildFile({ id: "building-b", parsedSegments: { buildingCode: "B", status: "S1" } }),
  ];

  markStatusConflicts(files);

  assert.equal(files[0].isValid, true);
  assert.equal(files[0].invalidReason, null);
  assert.equal(files[1].isValid, true);
  assert.equal(files[1].invalidReason, null);
});
