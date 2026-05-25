const { dialog } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { isPathInside } = require("./fs-utils.cjs");
const { getProjectNamingStandardVersion } = require("./projects.cjs");
const { loadNamingStandard } = require("./standard-config.cjs");

function stripCodePrefix(label) {
  return String(label ?? "").replace(/^[A-Z0-9]+\s*-\s*/, "").trim();
}

function toOptionList(values) {
  return Object.entries(values ?? {}).map(([code, label]) => ({
    code,
    label: stripCodePrefix(label) || code,
  }));
}

function getProjectNumber(projectName) {
  const match = /^(\d{5})/.exec(String(projectName ?? ""));
  return match ? match[1] : "";
}

function getProjectDisplayName(projectName, projectNumber) {
  const [, labelFromUnderscore] = String(projectName ?? "").split("_");
  return (
    labelFromUnderscore?.trim() ||
    String(projectName ?? "")
      .replace(projectNumber, "")
      .replace(/^[_\s-]+/, "")
      .trim() ||
    projectNumber
  );
}

function buildDefaultValues(namingStandardVersion) {
  return {
    phase: "",
    discipline: "",
    documentType: "",
    building: namingStandardVersion === 4 ? "A" : "",
    level: "",
    revision: "R00",
    status: "",
  };
}

function normalizeBuildingOptions(options) {
  const buildingMode = options?.buildingMode === "multi" ? "multi" : "single";
  const parsedBuildingCount = Number(options?.buildingCount);
  const buildingCount = Number.isInteger(parsedBuildingCount)
    ? Math.min(9, Math.max(2, parsedBuildingCount))
    : 2;

  return {
    buildingMode,
    buildingCount,
  };
}

function buildBuildings(namingStandardVersion, options) {
  if (namingStandardVersion !== 4) {
    return [];
  }

  const { buildingMode, buildingCount } = normalizeBuildingOptions(options);
  const buildingCodes = buildingMode === "multi" ? Array.from("ABCDEFGHI").slice(0, buildingCount) : ["A"];

  return [
    ...buildingCodes.map((code) => ({
      code,
      label: `Budynek ${code}`,
    })),
    {
      code: "X",
      label: "Wiele budynków",
    },
  ];
}

async function getSafeProjectPath(projectsRoot, projectName) {
  if (!projectsRoot) {
    throw new Error("Najpierw wybierz folder ESP - Realizacje.");
  }

  if (typeof projectName !== "string" || projectName.trim().length === 0) {
    throw new Error("Wybierz projekt do eksportu profilu.");
  }

  const projectsRootRealPath = await fs.realpath(projectsRoot);
  const projectPath = path.join(projectsRoot, projectName);
  const projectRealPath = await fs.realpath(projectPath);
  if (!isPathInside(projectsRootRealPath, projectRealPath)) {
    throw new Error("Projekt musi znajdować się w wybranym folderze ESP - Realizacje.");
  }

  return projectPath;
}

function buildProjectProfilePayload(projectName, projectNumber, namingStandardVersion, values, options) {
  return {
    schemaVersion: 1,
    profileId: `${projectNumber}-v${namingStandardVersion}`,
    projectNumber,
    projectName: getProjectDisplayName(projectName, projectNumber),
    namingStandardVersion,
    allowedValues: {
      phases: toOptionList(values.phases),
      disciplines: toOptionList(values.disciplines),
      documentTypes: toOptionList(values.documentTypes),
      levels: toOptionList(values.levels),
      statuses: toOptionList(values.statuses),
      buildings: buildBuildings(namingStandardVersion, options),
    },
    defaults: buildDefaultValues(namingStandardVersion),
    exportedAt: new Date().toISOString(),
  };
}

async function buildProjectProfile(projectsRoot, projectName, options) {
  const projectPath = await getSafeProjectPath(projectsRoot, projectName);
  const projectNumber = getProjectNumber(projectName);
  if (!/^\d{5}$/.test(projectNumber)) {
    throw new Error("Projekt nie ma poprawnego pięciocyfrowego numeru.");
  }

  const namingStandardVersion = await getProjectNamingStandardVersion(projectPath);
  const versionKey = namingStandardVersion === 4 ? "v4" : "v3";
  const standardConfig = await loadNamingStandard({ projectsRoot, versionKey });
  const values = standardConfig.activeValues;

  return buildProjectProfilePayload(projectName, projectNumber, namingStandardVersion, values, options);
}

async function exportProjectProfile(projectsRoot, projectName, options) {
  const profile = await buildProjectProfile(projectsRoot, projectName, options);

  const selected = await dialog.showSaveDialog({
    title: "Zapisz profil projektu dla Plikonazywacza",
    defaultPath: `${profile.projectNumber}-profil-plikonazywacz.json`,
    filters: [{ name: "Profil projektu JSON", extensions: ["json"] }],
  });

  if (selected.canceled || !selected.filePath) {
    return { saved: false, profilePath: null };
  }

  await fs.mkdir(path.dirname(selected.filePath), { recursive: true });
  await fs.writeFile(selected.filePath, `${JSON.stringify(profile, null, 2)}\n`, "utf8");

  return {
    saved: true,
    profilePath: selected.filePath,
  };
}

module.exports = {
  buildBuildings,
  buildProjectProfile,
  buildProjectProfilePayload,
  exportProjectProfile,
};
