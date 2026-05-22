const path = require("node:path");

const SEGMENT_RULES = [
  /^\d{5}$/,
  /^[A-Z0-9]{2,4}$/,
  /^[A-Z0-9]{1,4}$/,
  /^[A-Z0-9]{2,5}$/,
  /^[A-Z0-9]{1,4}$/,
  /^[A-Z]\d{2}$/,
  /^[A-Z][A-Z0-9]{2,3}$/,
  /^[A-Z][A-Z0-9]{1,3}$/,
];

const SEGMENT_KEYS = [
  "projectNumber",
  "phase",
  "disciplineCode",
  "documentType",
  "level",
  "drawingNumber",
  "revision",
  "status",
];

const SEGMENT_DISPLAY_NAMES = {
  projectNumber: "Numer projektu",
  phase: "Faza",
  disciplineCode: "Branża",
  documentType: "Typ",
  level: "Poziom",
  drawingNumber: "Numer",
  revision: "Rewizja",
  status: "Status",
};

function buildAllowedSegmentValues(namingStandards) {
  return {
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

function buildParsedSegments(segments, invalidSegmentKey) {
  return Object.fromEntries(
    SEGMENT_KEYS.map((key, index) => [key, key === invalidSegmentKey ? null : (segments[index] ?? null)]),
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
  const parsedSegments = buildParsedSegments(segments);

  if (segments.length !== SEGMENT_RULES.length) {
    return {
      isValid: false,
      invalidReason: `Oczekiwano ${SEGMENT_RULES.length} segmentów oddzielonych '-'`,
      baseName,
      extension,
      rawSegments: segments,
      parsedSegments,
    };
  }

  const segmentIssues = new Map();

  for (let index = 0; index < SEGMENT_RULES.length; index += 1) {
    const value = segments[index]?.trim() ?? "";
    if (!value || !SEGMENT_RULES[index].test(value)) {
      const segmentKey = SEGMENT_KEYS[index];
      segmentIssues.set(segmentKey, "ma nieprawidłowy format");
    }
  }

  if (projectNumber && segments[0] !== projectNumber) {
    segmentIssues.set("projectNumber", "nie zgadza się z wybranym projektem");
  }

  for (const [segmentKey, allowedValues] of Object.entries(allowedSegmentValues)) {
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
      parsedSegments: buildParsedSegments(segments, segmentKey),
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
  isRevisionCodeValid,
  parseFileName,
};
