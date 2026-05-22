const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { listProjects } = require("./projects.cjs");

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
