const path = require("node:path");

const SEGMENT_SCHEMAS = {
  v3: [
    ["projectNumber", /^\d{5}$/],
    ["phase", /^[A-Z0-9]{2,4}$/],
    ["disciplineCode", /^[A-Z0-9]{1,4}$/],
    ["documentType", /^[A-Z0-9]{2,5}$/],
    ["level", /^[A-Z0-9]{1,4}$/],
    ["drawingNumber", /^[A-Z]\d{2}$/],
    ["revision", /^[A-Z][A-Z0-9]{2,3}$/],
    ["status", /^[A-Z][A-Z0-9]{1,3}$/],
  ],
  v4: [
    ["projectNumber", /^\d{5}$/],
    ["phase", /^[A-Z0-9]{2,4}$/],
    ["disciplineCode", /^[A-Z0-9]{1,4}$/],
    ["documentType", /^[A-Z0-9]{2,5}$/],
    ["buildingCode", /^(?:[A-I]|X)$/],
    ["level", /^[A-Z0-9]{1,4}$/],
    ["drawingNumber", /^[A-Z]\d{2}$/],
    ["revision", /^[A-Z][A-Z0-9]{2,3}$/],
    ["status", /^[A-Z][A-Z0-9]{1,3}$/],
  ],
};

const SEGMENT_DISPLAY_NAMES = {
  projectNumber: "Numer projektu",
  phase: "Faza",
  disciplineCode: "Branża",
  documentType: "Typ",
  buildingCode: "Budynek",
  level: "Poziom",
  drawingNumber: "Numer",
  revision: "Rewizja",
  status: "Status",
};

function normalizeVersionKey(versionKey) {
  return versionKey === "v4" || versionKey === 4 ? "v4" : "v3";
}

function getSegmentSchema(versionKey) {
  return SEGMENT_SCHEMAS[normalizeVersionKey(versionKey)];
}

function buildAllowedSegmentValues(namingStandards, versionKey = "v3") {
  return {
    versionKey: normalizeVersionKey(versionKey),
    phase: new Set(Object.keys(namingStandards.phases)),
    disciplineCode: new Set(Object.keys(namingStandards.disciplines)),
    documentType: new Set(Object.keys(namingStandards.documentTypes)),
    level: new Set(Object.keys(namingStandards.levels)),
    status: new Set(Object.keys(namingStandards.statuses)),
  };
}

function isDrawingNumberValidForDiscipline(disciplineCode, drawingNumber) {
  const disciplinePrefix = disciplineCode?.[0];
  const drawingPrefix = drawingNumber?.[0];

  if (!disciplinePrefix || !drawingPrefix) {
    return false;
  }

  return drawingPrefix === "X" || drawingPrefix === disciplinePrefix;
}

function isRevisionCodeValid(revision) {
  return /^R\d{2}$/.test(revision ?? "") || (/^W\d{2}$/.test(revision ?? "") && revision !== "W00");
}

function buildParsedSegments(segments, schema, invalidSegmentKey) {
  return Object.fromEntries(
    schema.map(([key], index) => [key, key === invalidSegmentKey ? null : (segments[index] ?? null)]),
  );
}

function summarizeSegmentIssues(segmentIssues) {
  return `Błędy w segmentach:\n${Array.from(segmentIssues.entries())
    .map(([segmentKey, issue]) => `- ${SEGMENT_DISPLAY_NAMES[segmentKey]} (${issue})`)
    .join("\n")}`;
}

function parseFileName(filename, projectNumber, allowedSegmentValues) {
  const extension = path.extname(filename);
  const baseName = path.basename(filename, extension);
  const segments = baseName.split("-").map((segment) => segment.trim());
  const schema = getSegmentSchema(allowedSegmentValues.versionKey);
  const parsedSegments = buildParsedSegments(segments, schema);

  if (segments.length !== schema.length) {
    return {
      isValid: false,
      invalidReason: `Oczekiwano ${schema.length} segmentów oddzielonych '-'`,
      baseName,
      extension,
      rawSegments: segments,
      parsedSegments,
    };
  }

  const segmentIssues = new Map();

  for (let index = 0; index < schema.length; index += 1) {
    const [segmentKey, segmentRule] = schema[index];
    const value = segments[index]?.trim() ?? "";
    if (!value || !segmentRule.test(value)) {
      segmentIssues.set(segmentKey, "ma nieprawidłowy format");
    }
  }

  if (projectNumber && segments[0] !== projectNumber) {
    segmentIssues.set("projectNumber", "nie zgadza się z wybranym projektem");
  }

  for (const [segmentKey, allowedValues] of Object.entries(allowedSegmentValues)) {
    if (!(allowedValues instanceof Set)) {
      continue;
    }

    if (segmentIssues.has(segmentKey)) {
      continue;
    }

    if (!allowedValues.has(parsedSegments[segmentKey])) {
      segmentIssues.set(segmentKey, "ma nieznaną wartość");
    }
  }

  if (!segmentIssues.has("revision") && !isRevisionCodeValid(parsedSegments.revision)) {
    segmentIssues.set("revision", "ma nieprawidłowy format");
  }

  if (
    !segmentIssues.has("disciplineCode") &&
    !segmentIssues.has("drawingNumber") &&
    !isDrawingNumberValidForDiscipline(parsedSegments.disciplineCode, parsedSegments.drawingNumber)
  ) {
    segmentIssues.set("drawingNumber", "musi zaczynać się od pierwszej litery branży albo od X");
  }

  if (segmentIssues.size === 1) {
    const [[segmentKey, issue]] = Array.from(segmentIssues.entries());
    return {
      isValid: false,
      invalidReason: `Segment „${SEGMENT_DISPLAY_NAMES[segmentKey]}” ${issue}`,
      baseName,
      extension,
      rawSegments: segments,
      parsedSegments: buildParsedSegments(segments, schema, segmentKey),
    };
  }

  if (segmentIssues.size > 1) {
    return {
      isValid: false,
      invalidReason: summarizeSegmentIssues(segmentIssues),
      baseName,
      extension,
      rawSegments: segments,
      parsedSegments: null,
    };
  }

  return {
    isValid: true,
    invalidReason: null,
    baseName,
    extension,
    rawSegments: segments,
    parsedSegments,
  };
}

module.exports = {
  buildAllowedSegmentValues,
  getSegmentSchema,
  isRevisionCodeValid,
  parseFileName,
};
