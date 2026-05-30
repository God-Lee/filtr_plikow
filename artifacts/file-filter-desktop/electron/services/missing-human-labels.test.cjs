const assert = require("node:assert/strict");
const test = require("node:test");
const { getHumanLabelResolution } = require("./human-search-dictionary.cjs");
const { buildWorkbookDataFromScanResults } = require("./missing-human-labels.cjs");

function buildFile(overrides = {}) {
  const parsedSegments = {
    projectNumber: "25054",
    phase: "PB",
    disciplineCode: "AR",
    documentType: "MAP",
    buildingCode: undefined,
    level: "XX",
    drawingNumber: "A01",
    revision: "R00",
    status: "S0",
    ...overrides.parsedSegments,
  };

  const fileName = [
    parsedSegments.projectNumber,
    parsedSegments.phase,
    parsedSegments.disciplineCode,
    parsedSegments.documentType,
    parsedSegments.level,
    parsedSegments.drawingNumber,
    parsedSegments.revision,
    parsedSegments.status,
  ].join("-") + ".dwg";

  return {
    id: overrides.id ?? fileName,
    fileName: overrides.fileName ?? fileName,
    projectName: overrides.projectName ?? "25054 Projekt",
    projectNumber: parsedSegments.projectNumber,
    disciplineFolder: overrides.disciplineFolder ?? "1. Architektura",
    parsedSegments,
  };
}

test("resolves known P0 labels as parter", () => {
  const resolution = getHumanLabelResolution(
    buildFile({
      parsedSegments: {
        documentType: "ROG",
        level: "P0",
      },
    }),
  );

  assert.equal(resolution.source, "seed");
  assert.match(resolution.label, /parteru/);
});

test("groups missing human labels by unknown code combinations", () => {
  const scanResults = [
    {
      projectName: "25054 Projekt",
      totalFiles: 3,
      files: [
        buildFile({ id: "map-1", parsedSegments: { documentType: "MAP", drawingNumber: "A01" } }),
        buildFile({ id: "map-2", parsedSegments: { documentType: "MAP", drawingNumber: "A02" } }),
        buildFile({ id: "rog", parsedSegments: { documentType: "ROG", level: "P0" } }),
      ],
    },
    {
      projectName: "25055 Projekt",
      totalFiles: 1,
      files: [
        buildFile({
          id: "mod",
          projectName: "25055 Projekt",
          parsedSegments: {
            projectNumber: "25055",
            documentType: "MOD",
            drawingNumber: "A01",
          },
        }),
      ],
    },
  ];

  const workbookData = buildWorkbookDataFromScanResults(scanResults);

  assert.equal(workbookData.projectCount, 2);
  assert.equal(workbookData.scannedFileCount, 4);
  assert.equal(workbookData.missingFileCount, 3);
  assert.deepEqual(
    workbookData.combinations.map((row) => [row.combinationKey, row.count]),
    [
      ["AR|MAP|XX", 2],
      ["AR|MOD|XX", 1],
    ],
  );
  assert.deepEqual(
    workbookData.codes.map((row) => [row.section, row.code, row.count]),
    [
      ["documentTypes", "MAP", 2],
      ["documentTypes", "MOD", 1],
    ],
  );
});
