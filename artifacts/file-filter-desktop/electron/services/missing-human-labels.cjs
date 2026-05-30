const { execFile } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const { pathExists } = require("./fs-utils.cjs");
const { getHumanLabelResolution } = require("./human-search-dictionary.cjs");
const { listProjects, scanProject } = require("./projects.cjs");

const execFileAsync = promisify(execFile);

const SECTION_LABELS = {
  disciplines: "Branża",
  documentTypes: "Typ dokumentu",
  levels: "Poziom",
};

function getDisciplineFolderLabel(folderName) {
  return String(folderName ?? "").replace(/^\d+\.\s*/, "");
}

function addValue(targetSet, value) {
  const normalized = String(value ?? "").trim();
  if (normalized) {
    targetSet.add(normalized);
  }
}

function joinValues(values, limit = 8) {
  const items = Array.from(values).sort((left, right) => left.localeCompare(right, "pl"));
  const visible = items.slice(0, limit);
  const suffix = items.length > limit ? ` +${items.length - limit}` : "";
  return `${visible.join(", ")}${suffix}`;
}

function getAvailableReportPath(folderPath, baseFileName) {
  const extension = path.extname(baseFileName);
  const baseName = path.basename(baseFileName, extension);
  let counter = 0;

  return (async function findPath() {
    while (true) {
      const suffix = counter === 0 ? "" : ` (${counter})`;
      const candidatePath = path.join(folderPath, `${baseName}${suffix}${extension}`);
      if (!(await pathExists(candidatePath))) {
        return candidatePath;
      }

      counter += 1;
    }
  })();
}

function createCombinationGroup(key, file) {
  const segments = file.parsedSegments;

  return {
    key,
    count: 0,
    projects: new Set(),
    projectNumbers: new Set(),
    phases: new Set(),
    disciplines: new Set(),
    documentTypes: new Set(),
    buildings: new Set(),
    levels: new Set(),
    drawingNumbers: new Set(),
    revisions: new Set(),
    statuses: new Set(),
    folders: new Set(),
    examples: [],
    disciplineCode: segments?.disciplineCode ?? "",
    documentType: segments?.documentType ?? "",
    level: segments?.level ?? "",
  };
}

function addFileToCombinationGroup(group, file) {
  const segments = file.parsedSegments;
  group.count += 1;
  addValue(group.projects, file.projectName);
  addValue(group.projectNumbers, file.projectNumber);
  addValue(group.phases, segments?.phase);
  addValue(group.disciplines, segments?.disciplineCode);
  addValue(group.documentTypes, segments?.documentType);
  addValue(group.buildings, segments?.buildingCode);
  addValue(group.levels, segments?.level);
  addValue(group.drawingNumbers, segments?.drawingNumber);
  addValue(group.revisions, segments?.revision);
  addValue(group.statuses, segments?.status);
  addValue(group.folders, getDisciplineFolderLabel(file.disciplineFolder));

  if (group.examples.length < 8) {
    group.examples.push(file.fileName);
  }
}

function createMissingCodeGroup(section, code) {
  return {
    section,
    code,
    count: 0,
    combinations: new Set(),
    examples: [],
  };
}

function addFileToMissingCodeGroup(group, combinationKey, file) {
  group.count += 1;
  addValue(group.combinations, combinationKey);

  if (group.examples.length < 8) {
    group.examples.push(file.fileName);
  }
}

function buildWorkbookDataFromScanResults(scanResults) {
  const combinationGroups = new Map();
  const codeGroups = new Map();

  for (const scanResult of scanResults) {
    for (const file of scanResult.files ?? []) {
      const resolution = getHumanLabelResolution(file);
      if (resolution.source !== "missing" || !resolution.key) {
        continue;
      }

      if (!combinationGroups.has(resolution.key)) {
        combinationGroups.set(resolution.key, createCombinationGroup(resolution.key, file));
      }

      addFileToCombinationGroup(combinationGroups.get(resolution.key), file);

      for (const missingCode of resolution.missingCodes) {
        const codeKey = `${missingCode.section}|${missingCode.code}`;
        if (!codeGroups.has(codeKey)) {
          codeGroups.set(codeKey, createMissingCodeGroup(missingCode.section, missingCode.code));
        }

        addFileToMissingCodeGroup(codeGroups.get(codeKey), resolution.key, file);
      }
    }
  }

  const combinations = Array.from(combinationGroups.values())
    .sort((left, right) => right.count - left.count || left.key.localeCompare(right.key, "pl"))
    .map((group) => ({
      combinationKey: group.key,
      count: group.count,
      projectCount: group.projects.size,
      projects: joinValues(group.projects, 5),
      phases: joinValues(group.phases),
      disciplineCode: group.disciplineCode,
      documentType: group.documentType,
      level: group.level,
      buildings: joinValues(group.buildings),
      drawingNumbers: joinValues(group.drawingNumbers),
      revisions: joinValues(group.revisions),
      statuses: joinValues(group.statuses),
      folders: joinValues(group.folders),
      examples: group.examples.join("\n"),
      proposedHumanLabel: "",
      searchAliases: "",
      comment: "",
    }));

  const codes = Array.from(codeGroups.values())
    .sort((left, right) => right.count - left.count || left.code.localeCompare(right.code, "pl"))
    .map((group) => ({
      section: group.section,
      sectionLabel: SECTION_LABELS[group.section] ?? group.section,
      code: group.code,
      count: group.count,
      combinations: joinValues(group.combinations, 12),
      examples: group.examples.join("\n"),
      proposedLabel: "",
      searchAliases: "",
      comment: "",
    }));

  return {
    exportedAt: new Date().toISOString(),
    projectCount: scanResults.length,
    scannedFileCount: scanResults.reduce((sum, scanResult) => sum + Number(scanResult.totalFiles ?? 0), 0),
    missingFileCount: combinations.reduce((sum, row) => sum + row.count, 0),
    combinations,
    codes,
    proposals: combinations.map((row) => ({
      combinationKey: row.combinationKey,
      disciplineCode: row.disciplineCode,
      documentType: row.documentType,
      level: row.level,
      proposedHumanLabel: "",
      searchAliases: "",
      comment: "",
    })),
    instructions: [
      {
        topic: "Cel",
        value: "Uzupełnij opisy i aliasy dla kodów lub kombinacji, których Znajdek nie umie jeszcze pokazać po ludzku.",
      },
      {
        topic: "Alias wyszukiwania",
        value: "Alias wpływa na wyszukiwarkę w sekcji Filtruj, ale nie zmienia standardu nazewnictwa.",
      },
      {
        topic: "Propozycje",
        value: "Najważniejsze są kolumny proposedHumanLabel, proposedLabel i searchAliases. Kilka aliasów wpisuj po przecinku.",
      },
      {
        topic: "Standard",
        value: "Ten plik nie zmienia walidacji standardu. Służy do aktualizacji słownika wyświetlania i wyszukiwania.",
      },
    ],
  };
}

async function exportMissingHumanLabelsWorkbook(projectsRoot) {
  const { app, dialog } = require("electron");

  if (!projectsRoot) {
    throw new Error("Najpierw wybierz folder ESP - Realizacje.");
  }

  const projectNames = await listProjects(projectsRoot);
  if (projectNames.length === 0) {
    throw new Error("Nie znaleziono projektów do przeskanowania.");
  }

  const scanResults = [];
  for (const projectName of projectNames) {
    scanResults.push(await scanProject(projectsRoot, projectName));
  }

  const workbookData = buildWorkbookDataFromScanResults(scanResults);
  if (workbookData.missingFileCount === 0) {
    return {
      saved: false,
      reportPath: null,
      projectCount: workbookData.projectCount,
      missingFileCount: 0,
    };
  }

  const selected = await dialog.showOpenDialog({
    title: "Gdzie chcesz zapisać eksport brakujących opisów?",
    properties: ["openDirectory"],
  });

  if (selected.canceled || selected.filePaths.length === 0) {
    return {
      saved: false,
      reportPath: null,
      projectCount: workbookData.projectCount,
      missingFileCount: workbookData.missingFileCount,
    };
  }

  const outputPath = await getAvailableReportPath(selected.filePaths[0], "Braki opisów po ludzku.xlsx");
  const tempDataPath = path.join(app.getPath("temp"), `missing-human-labels-${Date.now()}.json`);
  const scriptPath = path.join(__dirname, "..", "..", "scripts", "export-missing-human-labels.ps1");

  await fs.writeFile(tempDataPath, JSON.stringify(workbookData, null, 2), "utf8");

  try {
    await execFileAsync("powershell.exe", [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      scriptPath,
      "-OutputPath",
      outputPath,
      "-DataPath",
      tempDataPath,
    ]);
  } finally {
    await fs.rm(tempDataPath, { force: true });
  }

  return {
    saved: true,
    reportPath: outputPath,
    projectCount: workbookData.projectCount,
    missingFileCount: workbookData.missingFileCount,
  };
}

module.exports = {
  buildWorkbookDataFromScanResults,
  exportMissingHumanLabelsWorkbook,
};
