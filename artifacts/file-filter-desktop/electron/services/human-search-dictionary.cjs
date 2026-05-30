const humanSearchDictionary = require("../../shared/human-search-dictionary.json");

function getCodeEntry(sectionKey, code) {
  if (!code) {
    return null;
  }

  return humanSearchDictionary.codeAliases?.[sectionKey]?.[code] ?? null;
}

function getCodeLabel(sectionKey, code) {
  return String(getCodeEntry(sectionKey, code)?.label ?? "").trim();
}

function getCombinationEntry(key) {
  if (!key) {
    return null;
  }

  return humanSearchDictionary.combinationOverrides?.[key] ?? null;
}

function getHumanLabelKeyFromSegments(segments) {
  if (!segments?.disciplineCode || !segments.documentType || !segments.level) {
    return null;
  }

  return `${segments.disciplineCode}|${segments.documentType}|${segments.level}`;
}

function getLevelHumanLabel(documentType, level) {
  if (level === "XX") {
    return "";
  }

  const dictionaryLabel = getCodeLabel("levels", level);
  if (dictionaryLabel) {
    return dictionaryLabel;
  }

  if (level === "P0") {
    return "parteru";
  }

  if (documentType === "ROG" && level === "D0") {
    return "dachu";
  }

  if (level?.startsWith("P")) {
    const floor = Number(level.slice(1));
    return Number.isInteger(floor) ? `${floor} piętra` : "";
  }

  if (level?.startsWith("B")) {
    const basement = Number(level.slice(1));
    return Number.isInteger(basement) ? `poziomu -${basement}` : "";
  }

  if (level === "D0") {
    return "dachu";
  }

  return "";
}

function getHumanLabelResolution(file) {
  const segments = file?.parsedSegments;
  const key = getHumanLabelKeyFromSegments(segments);

  if (!segments || !key) {
    return {
      key,
      label: "-",
      source: "unavailable",
      missingCodes: [],
    };
  }

  const combinationLabel = String(getCombinationEntry(key)?.displayLabel ?? "").trim();
  if (combinationLabel) {
    return {
      key,
      label: combinationLabel,
      source: "seed",
      missingCodes: [],
    };
  }

  const typeLabel = getCodeLabel("documentTypes", segments.documentType);
  const disciplineLabel = getCodeLabel("disciplines", segments.disciplineCode);
  const missingCodes = [];

  if (!typeLabel) {
    missingCodes.push({ section: "documentTypes", code: segments.documentType });
  }

  if (!disciplineLabel) {
    missingCodes.push({ section: "disciplines", code: segments.disciplineCode });
  }

  if (missingCodes.length > 0) {
    return {
      key,
      label: "",
      source: "missing",
      missingCodes,
    };
  }

  const levelLabel = getLevelHumanLabel(segments.documentType, segments.level);
  const description = levelLabel ? `${typeLabel} ${levelLabel}` : typeLabel;

  return {
    key,
    label: `${description} - ${disciplineLabel}`,
    source: "seed",
    missingCodes: [],
  };
}

module.exports = {
  getHumanLabelKeyFromSegments,
  getHumanLabelResolution,
};
