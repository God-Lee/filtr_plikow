const fs = require("node:fs/promises");
const path = require("node:path");
const { directoryExists, isPathInside } = require("./fs-utils.cjs");
const { buildAllowedSegmentValues, parseFileName } = require("./file-name-rules.cjs");
const { loadNamingStandard } = require("./standard-config.cjs");

const SOURCE_FOLDERS = [
  { key: "PDF", folderName: "3. PDF", displayLabel: "PDF" },
  { key: "EDT", folderName: "2. EDT", displayLabel: "Pozostałe" },
];

const DISCIPLINE_FOLDERS = [
  "1. Architektura",
  "2. Sanitarna",
  "3. Elektryczna",
  "4. Konstrukcyjna",
  "5. Drogowa",
  "6. Koordynacja",
];

const IGNORED_EXTENSIONS = new Set([".bak", ".dwl", ".dwl2", ".log", ".pat", ".pcp"]);
const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png"]);
const PROJECT_DESIGN_FOLDER = "4. Projektowanie";
const PROJECT_SETTINGS_FILE_NAME = "nazewnictwo.json";
const STATUS_CONFLICT_REASON =
  "W folderze znajdują się dwa te same pliki o różnym statusie, np. S0 i S1";

function getProjectDesignPath(projectPath) {
  return path.join(projectPath, PROJECT_DESIGN_FOLDER);
}

function getProjectSettingsPath(projectPath) {
  return path.join(getProjectDesignPath(projectPath), PROJECT_SETTINGS_FILE_NAME);
}

async function getProjectNamingStandardVersion(projectPath) {
  try {
    const raw = await fs.readFile(getProjectSettingsPath(projectPath), "utf8");
    const parsed = JSON.parse(raw);
    return parsed?.namingStandardVersion === 4 ? 4 : 3;
  } catch {
    return 3;
  }
}

function getNamingStandardVersionKey(namingStandardVersion) {
  return namingStandardVersion === 4 ? "v4" : "v3";
}

async function listProjects(projectsRoot) {
  await assertProjectsRootAvailable(projectsRoot);
  if (await hasRequiredProjectSourceFolders(projectsRoot)) {
    return [path.basename(projectsRoot)];
  }

  const entries = await fs.readdir(projectsRoot, { withFileTypes: true });
  const projectNames = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }

    if (!(await hasRequiredProjectSourceFolders(path.join(projectsRoot, entry.name)))) {
      continue;
    }

    projectNames.push(entry.name);
  }

  return projectNames.sort((left, right) => left.localeCompare(right, "pl"));
}

async function hasRequiredProjectSourceFolders(projectPath) {
  const projectDesignPath = getProjectDesignPath(projectPath);
  const requiredFolders = SOURCE_FOLDERS.map((source) => path.join(projectDesignPath, source.folderName));
  const existingFolders = await Promise.all(requiredFolders.map((folderPath) => directoryExists(folderPath)));

  return existingFolders.every(Boolean);
}

function getProjectNumber(projectName) {
  const match = /^(\d{5})/.exec(projectName);
  return match ? match[1] : null;
}

async function getRealPath(targetPath, missingMessage) {
  try {
    return await fs.realpath(targetPath);
  } catch {
    throw new Error(missingMessage);
  }
}

async function assertProjectsRootAvailable(projectsRoot) {
  if (!projectsRoot) {
    throw new Error("Najpierw wybierz folder ESP - Realizacje.");
  }

  return getRealPath(projectsRoot, "Wybrany folder projektów nie jest dostępny. Wybierz folder ponownie.");
}

async function getValidatedProjectPath(projectsRoot, projectName) {
  if (typeof projectName !== "string" || projectName.trim().length === 0) {
    throw new Error("Wybierz projekt do skanowania.");
  }

  const projectsRootRealPath = await assertProjectsRootAvailable(projectsRoot);
  if ((await hasRequiredProjectSourceFolders(projectsRoot)) && projectName === path.basename(projectsRoot)) {
    return projectsRoot;
  }

  const projectNames = await listProjects(projectsRoot);
  if (!projectNames.includes(projectName)) {
    throw new Error("Nie znaleziono projektu w wybranym folderze ESP - Realizacje.");
  }

  const projectPath = path.join(projectsRoot, projectName);
  const projectRealPath = await getRealPath(projectPath, "Wybrany projekt nie jest dostępny.");
  if (!isPathInside(projectsRootRealPath, projectRealPath)) {
    throw new Error("Projekt musi znajdować się w wybranym folderze ESP - Realizacje.");
  }

  return projectPath;
}

function buildMislocatedImageResult(filename) {
  const extension = path.extname(filename);
  const baseName = path.basename(filename, extension);

  return {
    isValid: false,
    invalidReason: "Błędna lokalizacja",
    baseName,
    extension,
    rawSegments: [baseName],
    parsedSegments: null,
  };
}

function getFileCreatedAt(stats) {
  return stats.birthtimeMs > 0 ? stats.birthtime : stats.ctime;
}

function getStatusConflictKey(file) {
  const segments = file.parsedSegments;
  if (!segments?.status) {
    return null;
  }

  return [
    file.folderPath,
    segments.projectNumber,
    segments.phase,
    segments.disciplineCode,
    segments.documentType,
    segments.buildingCode,
    segments.level,
    segments.drawingNumber,
    segments.revision,
    file.extension,
  ].join("|");
}

function markStatusConflicts(files) {
  const groups = new Map();

  for (const file of files) {
    const conflictKey = getStatusConflictKey(file);
    if (!conflictKey) {
      continue;
    }

    if (!groups.has(conflictKey)) {
      groups.set(conflictKey, []);
    }

    groups.get(conflictKey).push(file);
  }

  for (const group of groups.values()) {
    const statuses = new Set(group.map((file) => file.parsedSegments.status));
    if (statuses.size < 2) {
      continue;
    }

    for (const file of group) {
      file.isValid = false;
      file.invalidReason = STATUS_CONFLICT_REASON;
    }
  }
}

async function scanProject(projectsRoot, projectName) {
  const projectPath = await getValidatedProjectPath(projectsRoot, projectName);
  const projectNumber = getProjectNumber(projectName);
  const projectDesignPath = getProjectDesignPath(projectPath);
  const namingStandardVersion = await getProjectNamingStandardVersion(projectPath);
  const namingStandardConfig = await loadNamingStandard({
    versionKey: getNamingStandardVersionKey(namingStandardVersion),
  });
  const allowedSegmentValues = buildAllowedSegmentValues(
    namingStandardConfig.activeValues,
    getNamingStandardVersionKey(namingStandardVersion),
  );

  const results = [];
  const missingFolders = [];

  for (const source of SOURCE_FOLDERS) {
    for (const disciplineFolder of DISCIPLINE_FOLDERS) {
      const scanPath = path.join(projectDesignPath, source.folderName, disciplineFolder);

      if (!(await directoryExists(scanPath))) {
        missingFolders.push(scanPath);
        continue;
      }

      let entries = [];
      try {
        entries = await fs.readdir(scanPath, { withFileTypes: true });
      } catch {
        missingFolders.push(scanPath);
        continue;
      }

      for (const entry of entries) {
        if (!entry.isFile()) {
          continue;
        }

        const absolutePath = path.join(scanPath, entry.name);
        const extension = path.extname(entry.name).toLowerCase();
        if (IGNORED_EXTENSIONS.has(extension)) {
          continue;
        }

        let fileStats;
        try {
          fileStats = await fs.stat(absolutePath);
        } catch {
          continue;
        }

        const parsed = IMAGE_EXTENSIONS.has(extension)
          ? buildMislocatedImageResult(entry.name)
          : parseFileName(entry.name, projectNumber, allowedSegmentValues);

        results.push({
          id: absolutePath,
          fileName: entry.name,
          absolutePath,
          folderPath: scanPath,
          createdAt: getFileCreatedAt(fileStats).toISOString(),
          modifiedAt: fileStats.mtime.toISOString(),
          projectName,
          projectNumber: projectNumber ?? "",
          sourceKey: source.key,
          sourceLabel: source.displayLabel,
          disciplineFolder,
          extension: parsed.extension.toLowerCase(),
          extensionLabel: parsed.extension || "(brak)",
          baseName: parsed.baseName,
          isValid: parsed.isValid,
          invalidReason: parsed.invalidReason,
          rawSegments: parsed.rawSegments,
          parsedSegments: parsed.parsedSegments ?? null,
        });
      }
    }
  }

  markStatusConflicts(results);
  results.sort((left, right) => left.fileName.localeCompare(right.fileName, "pl"));

  return {
    projectName,
    projectPath,
    namingStandardVersion,
    scannedAt: new Date().toISOString(),
    totalFiles: results.length,
    validCount: results.filter((file) => file.isValid).length,
    invalidCount: results.filter((file) => !file.isValid).length,
    missingFolders,
    files: results,
  };
}

module.exports = {
  getProjectNamingStandardVersion,
  getValidatedProjectPath,
  listProjects,
  markStatusConflicts,
  scanProject,
};
