import type {
  FavoriteProjectCard,
  DateFilterKey,
  DateFilterValue,
  FileRecord,
  FilterColumnKey,
  FilterGroup,
  ProjectNamingStandardVersion,
  SortConfig,
  SortKey,
} from "../../app/types";
import humanSearchDictionary from "../../../shared/human-search-dictionary.json";
import { getNamingStandardSnapshot, subscribeNamingStandard } from "../../app/standard-config";
import { getFilteredFileCountLabel, getGenericFileCountLabel } from "../../app/utils/polish";
import { matchesSearchToken, normalizeText, tokenizeText } from "../../app/utils/text";

type FilterOptionMap = Record<string, string[]>;
export type DateFilterMap = Record<DateFilterKey, DateFilterValue | null>;

export const MAX_FAVORITE_PROJECTS = 10;

const EXTENSION_GROUP_LABELS: Record<string, string> = {
  ".doc": "Word",
  ".docm": "Word",
  ".docx": "Word",
  ".dwg": "CAD",
  ".jpg": "Obraz",
  ".jpeg": "Obraz",
  ".pdf": "PDF",
  ".png": "Obraz",
  ".xls": "Excel",
  ".xlsx": "Excel",
};

let namingStandards = getNamingStandardSnapshot();

let PHASE_LABELS: Record<string, string> = namingStandards.phases;
let DISCIPLINE_LABELS: Record<string, string> = namingStandards.disciplines;
let DOCUMENT_TYPE_LABELS: Record<string, string> = namingStandards.documentTypes;
let LEVEL_LABELS: Record<string, string> = namingStandards.levels;
let REVISION_LABELS: Record<string, string> = buildRevisionLabels();
let STATUS_LABELS: Record<string, string> = namingStandards.statuses;

export const SORTABLE_COLUMNS: Array<{ key: SortKey; label: string; className?: string }> = [
  { key: "fileName", label: "Plik", className: "column-file" },
  { key: "humanLabel", label: "Po ludzku", className: "column-human-label" },
  { key: "isValid", label: "Poprawność", className: "column-status" },
  { key: "createdAt", label: "Utworzono", className: "column-date" },
  { key: "modifiedAt", label: "Zmodyfikowano", className: "column-date" },
  { key: "phase", label: "Faza" },
  { key: "disciplineCode", label: "Branża" },
  { key: "documentType", label: "Typ" },
  { key: "buildingCode", label: "Budynek" },
  { key: "level", label: "Poziom" },
  { key: "drawingNumber", label: "Nr rysunku" },
  { key: "revision", label: "Rewizja" },
  { key: "status", label: "Status" },
];

export function getDefaultVisibleColumnKeys(
  namingStandardVersion: ProjectNamingStandardVersion = 3,
): FilterColumnKey[] {
  const defaultKeys: FilterColumnKey[] = [
    "fileName",
    "humanLabel",
    "isValid",
    "phase",
    "drawingNumber",
    "revision",
    "status",
  ];

  return namingStandardVersion === 4 ? defaultKeys : defaultKeys.filter((columnKey) => columnKey !== "buildingCode");
}

export const DEFAULT_VISIBLE_COLUMN_KEYS = getDefaultVisibleColumnKeys(3);

export const FILTER_GROUPS: FilterGroup<FileRecord>[] = [
  { key: "extensionLabel", label: "Typ plików", getValue: (file) => getExtensionFilterLabel(file) },
  { key: "phase", label: "Faza", getValue: (file) => getPhaseFilterLabel(file) },
  { key: "disciplineCode", label: "Branża", getValue: (file) => getDisciplineFilterLabel(file) },
  { key: "documentType", label: "Typ", getValue: (file) => getDocumentTypeFilterLabel(file) },
  { key: "buildingCode", label: "Budynek", getValue: (file) => getBuildingFilterLabel(file) },
  { key: "level", label: "Poziom", getValue: (file) => getLevelFilterLabel(file) },
  { key: "revision", label: "Rewizja", getValue: (file) => getRevisionFilterLabel(file) },
  { key: "status", label: "Status", getValue: (file) => getStatusFilterLabel(file) },
];

export const INITIAL_FILTERS = Object.fromEntries(
  FILTER_GROUPS.map((group) => [group.key, [] as string[]]),
) as FilterOptionMap;

export const INITIAL_EXPANDED_GROUPS = Object.fromEntries(
  FILTER_GROUPS.map((group) => [group.key, true]),
) as Record<string, boolean>;

export function buildFavoriteProjectCard(projectName: string): FavoriteProjectCard {
  const [number = projectName, ...labelParts] = projectName.split("_");
  const label = labelParts.length > 0 ? labelParts.join(" ") : projectName;

  return {
    projectName,
    number,
    label,
  };
}

export function getValidationLabel(file: FileRecord) {
  if (file.isValid) {
    return "OK";
  }

  return file.invalidReason === "Błędna lokalizacja" ? "Błędna lokalizacja" : "Błędna nazwa";
}

export function sanitizeVisibleColumnKeys(
  columnKeys: unknown,
  namingStandardVersion: ProjectNamingStandardVersion = 3,
): FilterColumnKey[] {
  const defaultVisibleColumnKeys = getDefaultVisibleColumnKeys(namingStandardVersion);

  if (!Array.isArray(columnKeys)) {
    return defaultVisibleColumnKeys;
  }

  const allowedColumnKeys = new Set<SortKey>(
    SORTABLE_COLUMNS
      .map((column) => column.key)
      .filter((columnKey) => columnKey !== "buildingCode" || namingStandardVersion === 4),
  );
  const visibleColumnKeys = columnKeys.filter(
    (columnKey): columnKey is FilterColumnKey =>
      typeof columnKey === "string" && allowedColumnKeys.has(columnKey as SortKey),
  );

  return visibleColumnKeys.length > 0 ? Array.from(new Set(visibleColumnKeys)) : defaultVisibleColumnKeys;
}

export function getSortValue(file: FileRecord, sortKey: SortKey) {
  switch (sortKey) {
    case "fileName":
      return file.fileName;
    case "humanLabel":
      return getHumanFileLabel(file).label;
    case "isValid":
      return getValidationLabel(file);
    case "createdAt":
      return file.createdAt ?? "";
    case "modifiedAt":
      return file.modifiedAt ?? "";
    case "phase":
      return file.parsedSegments?.phase ?? "";
    case "disciplineCode":
      return file.parsedSegments?.disciplineCode ?? "";
    case "documentType":
      return file.parsedSegments?.documentType ?? "";
    case "buildingCode":
      return file.parsedSegments?.buildingCode ?? "";
    case "level":
      return file.parsedSegments?.level ?? "";
    case "drawingNumber":
      return file.parsedSegments?.drawingNumber ?? "";
    case "revision":
      return file.parsedSegments?.revision ?? "";
    case "status":
      return file.parsedSegments?.status ?? "";
    default:
      return "";
  }
}

export function getActiveFilterCount(
  filters: FilterOptionMap,
  showInvalidOnly: boolean,
  showValidOnly: boolean,
  showSelectedOnly: boolean,
  dateFilters: DateFilterMap,
) {
  return (
    Object.values(filters).reduce((sum, values) => sum + values.length, 0) +
    (showInvalidOnly || showValidOnly ? 1 : 0) +
    (showSelectedOnly ? 1 : 0) +
    Object.values(dateFilters).filter(Boolean).length
  );
}

export function getFilteredProjects(projects: string[], projectQuery: string, selectedProject: string) {
  const query = normalizeText(projectQuery.trim());
  const selectedQuery = normalizeText(selectedProject.trim());

  if (!query || query === selectedQuery) {
    return projects;
  }

  return projects.filter((project) => normalizeText(project).includes(query));
}

export function getVisibleFavoriteProjects(projects: string[], favoriteProjects: string[]) {
  return favoriteProjects
    .filter((project) => projects.includes(project))
    .slice(0, MAX_FAVORITE_PROJECTS)
    .map((projectName) => buildFavoriteProjectCard(projectName));
}

export function getShouldHideExtensionFilter(filters: FilterOptionMap) {
  return false;
}

export function getShouldRemovePdfExtensionOption(filters: FilterOptionMap) {
  return false;
}

export function filterFilesBySearch(files: FileRecord[], query: string, humanLabelOverrides: HumanLabelOverrides = {}) {
  return files.filter((file) => matchesSearchCriteria(file, query, humanLabelOverrides));
}

export function getFilterOptions(
  files: FileRecord[],
  filters: FilterOptionMap,
  shouldRemovePdfExtensionOption: boolean,
) {
  const nextOptions = Object.fromEntries(
    FILTER_GROUPS.map((group) => {
      const candidateFiles = files.filter((file) =>
        matchesSelectedFilters(file, filters, FILTER_GROUPS, group.key),
      );

      return [group.key, extractOptions(candidateFiles, group)];
    }),
  ) as FilterOptionMap;

  if (shouldRemovePdfExtensionOption) {
    nextOptions.extensionLabel = (nextOptions.extensionLabel ?? []).filter((option) => option !== "PDF");
  }

  return nextOptions;
}

export function getVisibleFilterGroups(
  filterOptions: FilterOptionMap,
  shouldHideExtensionFilter: boolean,
  namingStandardVersion: ProjectNamingStandardVersion = 3,
) {
  return FILTER_GROUPS.filter((group) => {
    if (group.key === "extensionLabel" && shouldHideExtensionFilter) {
      return false;
    }

    if (group.key === "buildingCode" && namingStandardVersion !== 4) {
      return false;
    }

    return (filterOptions[group.key] ?? []).length > 0;
  });
}

export function sanitizeSelectedFilters(
  filters: FilterOptionMap,
  filterOptions: FilterOptionMap,
  shouldHideExtensionFilter: boolean,
  namingStandardVersion: ProjectNamingStandardVersion = 3,
) {
  let hasChanges = false;
  const nextFilters: FilterOptionMap = { ...filters };

  for (const group of FILTER_GROUPS) {
    const selectedValues = filters[group.key] ?? [];
    const nextValues =
      group.key === "extensionLabel" && shouldHideExtensionFilter
        ? []
        : group.key === "buildingCode" && namingStandardVersion !== 4
          ? []
        : selectedValues.filter((value) => (filterOptions[group.key] ?? []).includes(value));

    if (
      nextValues.length !== selectedValues.length ||
      nextValues.some((value, index) => value !== selectedValues[index])
    ) {
      nextFilters[group.key] = nextValues;
      hasChanges = true;
    }
  }

  return hasChanges ? nextFilters : filters;
}

export function getFilteredFiles(
  files: FileRecord[],
  filters: FilterOptionMap,
  showInvalidOnly: boolean,
  showValidOnly: boolean,
  dateFilters: DateFilterMap,
) {
  return files.filter(
    (file) =>
      matchesSelectedFilters(file, filters, FILTER_GROUPS) &&
      matchesValidityCriteria(file, showInvalidOnly, showValidOnly) &&
      matchesDateFilters(file, dateFilters),
  );
}

export function getSortedFiles(
  files: FileRecord[],
  sortConfig: SortConfig,
  query = "",
  humanLabelOverrides: HumanLabelOverrides = {},
) {
  const queryTokens = tokenizeText(normalizeText(query));
  return [...files].sort((left, right) => {
    if (queryTokens.length > 0) {
      const leftScore = getSearchScore(left, queryTokens, humanLabelOverrides);
      const rightScore = getSearchScore(right, queryTokens, humanLabelOverrides);

      if (leftScore !== rightScore) {
        return rightScore - leftScore;
      }
    }

    if (left.isValid !== right.isValid) {
      return left.isValid ? -1 : 1;
    }

    const leftValue = getSortValue(left, sortConfig.key);
    const rightValue = getSortValue(right, sortConfig.key);
    const directionFactor = sortConfig.direction === "asc" ? 1 : -1;

    const comparison = leftValue.localeCompare(rightValue, "pl", {
      numeric: true,
      sensitivity: "base",
    });
    if (comparison !== 0) {
      return comparison * directionFactor;
    }

    return left.fileName.localeCompare(right.fileName, "pl", {
      numeric: true,
      sensitivity: "base",
    });
  });
}

export function buildDisciplineFolderTooltip(files: FileRecord[], isValid: boolean) {
  const counts = new Map<string, number>();

  files.forEach((file) => {
    if (file.isValid !== isValid) {
      return;
    }

    const label = getDisciplineFolderLabel(file.disciplineFolder);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  });

  return Array.from(counts.entries())
    .sort((left, right) => left[0].localeCompare(right[0], "pl"))
    .map(([folder, count]) => `${folder}: ${getGenericFileCountLabel(count)}`)
    .join("\n");
}

export function getFilteredFileSummaryLabel(count: number) {
  return getFilteredFileCountLabel(count);
}

function buildRevisionLabels() {
  const labels: Record<string, string> = { ...namingStandards.revisions };

  for (let index = 0; index <= 99; index += 1) {
    const code = `R${String(index).padStart(2, "0")}`;
    labels[code] ??= code;
  }

  for (let index = 1; index <= 99; index += 1) {
    const code = `W${String(index).padStart(2, "0")}`;
    labels[code] ??= code;
  }

  return labels;
}

function refreshNamingStandardLabels() {
  namingStandards = getNamingStandardSnapshot();
  PHASE_LABELS = namingStandards.phases;
  DISCIPLINE_LABELS = namingStandards.disciplines;
  DOCUMENT_TYPE_LABELS = namingStandards.documentTypes;
  LEVEL_LABELS = namingStandards.levels;
  REVISION_LABELS = buildRevisionLabels();
  STATUS_LABELS = namingStandards.statuses;
}

subscribeNamingStandard(() => {
  refreshNamingStandardLabels();
});

function getMappedFilterLabel(value: string | null | undefined, labels: Record<string, string>) {
  if (!value) {
    return "Błędnie nazwane";
  }

  return labels[value] ?? "Błędnie nazwane";
}

function isRevisionCodeValid(revision: string | undefined) {
  return /^R\d{2}$/.test(revision ?? "") || (/^W\d{2}$/.test(revision ?? "") && revision !== "W00");
}

function getExtensionFilterLabel(file: FileRecord) {
  return EXTENSION_GROUP_LABELS[file.extension] ?? file.extensionLabel.replace(/^\./, "").toUpperCase();
}

function getPhaseFilterLabel(file: FileRecord) {
  return getMappedFilterLabel(file.parsedSegments?.phase, PHASE_LABELS);
}

function getDisciplineFilterLabel(file: FileRecord) {
  return getMappedFilterLabel(file.parsedSegments?.disciplineCode, DISCIPLINE_LABELS);
}

function getDocumentTypeFilterLabel(file: FileRecord) {
  return getMappedFilterLabel(file.parsedSegments?.documentType, DOCUMENT_TYPE_LABELS);
}

function getBuildingFilterLabel(file: FileRecord) {
  const buildingCode = file.parsedSegments?.buildingCode;
  if (!buildingCode) {
    return "Błędnie nazwane";
  }

  return buildingCode === "X" ? "X - Wiele budynków" : `${buildingCode} - Budynek ${buildingCode}`;
}

function getLevelFilterLabel(file: FileRecord) {
  return getMappedFilterLabel(file.parsedSegments?.level, LEVEL_LABELS);
}

function getRevisionFilterLabel(file: FileRecord) {
  const revision = file.parsedSegments?.revision;
  if (!revision) {
    return "Błędnie nazwane";
  }

  return REVISION_LABELS[revision] ?? (isRevisionCodeValid(revision) ? revision : "Błędnie nazwane");
}

function getStatusFilterLabel(file: FileRecord) {
  return getMappedFilterLabel(file.parsedSegments?.status, STATUS_LABELS);
}

export type HumanLabelOverrides = Record<string, string>;

export type HumanFileLabel = {
  key: string | null;
  label: string;
  source: "seed" | "local" | "missing" | "unavailable";
};

const MISSING_HUMAN_LABEL = "Nie wiem co tu pokazać 😕";

type SearchDictionaryEntry = {
  label?: string;
  aliases?: string[];
};

type SearchDictionaryCombinationEntry = {
  displayLabel?: string;
  aliases?: string[];
};

type SearchDictionarySection = Record<string, SearchDictionaryEntry>;

type SearchDictionary = {
  codeAliases?: Record<string, SearchDictionarySection | undefined>;
  combinationOverrides?: Record<string, SearchDictionaryCombinationEntry | undefined>;
};

const HUMAN_SEARCH_DICTIONARY = humanSearchDictionary as SearchDictionary;

function getDictionaryCodeEntry(sectionKey: string, code: string | null | undefined) {
  if (!code) {
    return null;
  }

  return HUMAN_SEARCH_DICTIONARY.codeAliases?.[sectionKey]?.[code] ?? null;
}

function getDictionaryCombinationEntry(key: string | null) {
  if (!key) {
    return null;
  }

  return HUMAN_SEARCH_DICTIONARY.combinationOverrides?.[key] ?? null;
}

function getDictionaryCodeLabel(sectionKey: string, code: string | null | undefined) {
  return getDictionaryCodeEntry(sectionKey, code)?.label?.trim() ?? "";
}

function getDictionarySearchValues(sectionKey: string, code: string | null | undefined) {
  const entry = getDictionaryCodeEntry(sectionKey, code);
  if (!entry) {
    return [];
  }

  return [entry.label, ...(entry.aliases ?? [])].filter((value): value is string => Boolean(value?.trim()));
}

function getLevelHumanLabel(documentType: string, level: string) {
  if (level === "XX") {
    return "";
  }

  const dictionaryLabel = getDictionaryCodeLabel("levels", level);
  if (dictionaryLabel) {
    return dictionaryLabel;
  }

  if (level === "P0") {
    return "parteru";
  }

  if (documentType === "ROG" && level === "D0") {
    return "dachu";
  }

  if (level.startsWith("P")) {
    const floor = Number(level.slice(1));
    return Number.isInteger(floor) ? `${floor} piętra` : "";
  }

  if (level.startsWith("B")) {
    const basement = Number(level.slice(1));
    return Number.isInteger(basement) ? `poziomu -${basement}` : "";
  }

  if (level === "D0") {
    return "dachu";
  }

  return "";
}

function getSeedHumanLabel(documentType: string, level: string, disciplineCode: string) {
  const typeLabel = getDictionaryCodeLabel("documentTypes", documentType);
  const disciplineLabel = getDictionaryCodeLabel("disciplines", disciplineCode) || DISCIPLINE_LABELS[disciplineCode];

  if (!typeLabel || !disciplineLabel) {
    return null;
  }

  const levelLabel = getLevelHumanLabel(documentType, level);
  const description = levelLabel ? `${typeLabel} ${levelLabel}` : typeLabel;
  return `${description} - ${disciplineLabel}`;
}

export function getHumanLabelKey(file: FileRecord) {
  const segments = file.parsedSegments;
  if (!segments?.disciplineCode || !segments.documentType || !segments.level) {
    return null;
  }

  return `${segments.disciplineCode}|${segments.documentType}|${segments.level}`;
}

export function getHumanFileLabel(file: FileRecord, overrides: HumanLabelOverrides = {}): HumanFileLabel {
  const segments = file.parsedSegments;
  const key = getHumanLabelKey(file);

  if (!segments?.disciplineCode || !segments.documentType || !segments.level || !key) {
    return {
      key: null,
      label: "-",
      source: "unavailable",
    };
  }

  const combinationLabel = getDictionaryCombinationEntry(key)?.displayLabel?.trim();
  if (combinationLabel) {
    return {
      key,
      label: combinationLabel,
      source: "seed",
    };
  }

  const seedLabel = getSeedHumanLabel(segments.documentType, segments.level, segments.disciplineCode);
  if (seedLabel) {
    return {
      key,
      label: seedLabel,
      source: "seed",
    };
  }

  const localLabel = overrides[key]?.trim();
  if (localLabel) {
    return {
      key,
      label: localLabel,
      source: "local",
    };
  }

  return {
    key,
    label: MISSING_HUMAN_LABEL,
    source: "missing",
  };
}

function getDictionarySearchLabels(file: FileRecord) {
  const segments = file.parsedSegments;
  const key = getHumanLabelKey(file);
  const combination = getDictionaryCombinationEntry(key);

  if (!segments) {
    return [];
  }

  return [
    combination?.displayLabel,
    ...(combination?.aliases ?? []),
    ...getDictionarySearchValues("phases", segments.phase),
    ...getDictionarySearchValues("disciplines", segments.disciplineCode),
    ...getDictionarySearchValues("documentTypes", segments.documentType),
    ...getDictionarySearchValues("levels", segments.level),
    ...getDictionarySearchValues("statuses", segments.status),
  ].filter((value): value is string => Boolean(value?.trim()));
}

function getParsedSegmentLabels(file: FileRecord, humanLabelOverrides: HumanLabelOverrides = {}) {
  return [
    getHumanFileLabel(file, humanLabelOverrides).label,
    file.parsedSegments?.phase ? PHASE_LABELS[file.parsedSegments.phase] ?? file.parsedSegments.phase : "",
    file.parsedSegments?.disciplineCode
      ? DISCIPLINE_LABELS[file.parsedSegments.disciplineCode] ?? file.parsedSegments.disciplineCode
      : "",
    file.parsedSegments?.documentType
      ? DOCUMENT_TYPE_LABELS[file.parsedSegments.documentType] ?? file.parsedSegments.documentType
      : "",
    file.parsedSegments?.buildingCode ? getBuildingFilterLabel(file) : "",
    file.parsedSegments?.level ? LEVEL_LABELS[file.parsedSegments.level] ?? file.parsedSegments.level : "",
    file.parsedSegments?.revision
      ? REVISION_LABELS[file.parsedSegments.revision] ?? file.parsedSegments.revision
      : "",
    file.parsedSegments?.status ? STATUS_LABELS[file.parsedSegments.status] ?? file.parsedSegments.status : "",
  ];
}

function buildWeightedSearchFields(file: FileRecord, humanLabelOverrides: HumanLabelOverrides = {}) {
  const humanFileLabel = getHumanFileLabel(file, humanLabelOverrides);
  const humanLabel = humanFileLabel.source === "missing" || humanFileLabel.source === "unavailable"
    ? ""
    : humanFileLabel.label;
  return [
    { value: humanLabel, weight: 20 },
    { value: file.fileName, weight: 14 },
    { value: file.baseName, weight: 12 },
    { value: file.rawSegments.join(" "), weight: 9 },
    { value: file.parsedSegments?.documentType ?? "", weight: 8 },
    { value: file.parsedSegments?.level ?? "", weight: 8 },
    { value: file.parsedSegments?.disciplineCode ?? "", weight: 8 },
    { value: file.parsedSegments?.phase ?? "", weight: 6 },
    { value: file.parsedSegments?.drawingNumber ?? "", weight: 6 },
    { value: file.parsedSegments?.revision ?? "", weight: 4 },
    { value: file.parsedSegments?.status ?? "", weight: 4 },
    { value: file.projectName, weight: 3 },
    { value: file.projectNumber, weight: 3 },
    { value: file.disciplineFolder, weight: 3 },
    { value: file.sourceKey, weight: 3 },
    { value: file.sourceLabel, weight: 3 },
    { value: file.extension, weight: 2 },
    { value: file.extensionLabel, weight: 2 },
    { value: file.absolutePath, weight: 1 },
    { value: file.folderPath, weight: 1 },
    { value: file.invalidReason ?? "", weight: 1 },
    ...getParsedSegmentLabels(file, humanLabelOverrides).map((value) => ({ value, weight: 5 })),
    ...getDictionarySearchLabels(file).map((value) => ({ value, weight: 9 })),
  ];
}

function buildFileSearchTokens(file: FileRecord, humanLabelOverrides: HumanLabelOverrides = {}) {
  return buildWeightedSearchFields(file, humanLabelOverrides).flatMap((field) => tokenizeText(field.value));
}

function getSearchTokenScore(queryToken: string, searchableToken: string, weight: number) {
  if (searchableToken === queryToken) {
    return weight * 4;
  }

  if (searchableToken.startsWith(queryToken)) {
    return weight * 3;
  }

  if (searchableToken.includes(queryToken)) {
    return weight * 2;
  }

  if (matchesSearchToken(queryToken, searchableToken)) {
    return weight;
  }

  return 0;
}

function getSearchScore(file: FileRecord, queryTokens: string[], humanLabelOverrides: HumanLabelOverrides = {}) {
  if (queryTokens.length === 0) {
    return 0;
  }

  const fields = buildWeightedSearchFields(file, humanLabelOverrides);
  return queryTokens.reduce((sum, queryToken) => {
    const tokenScore = fields.reduce((bestScore, field) => {
      const fieldBestScore = tokenizeText(field.value).reduce(
        (bestFieldTokenScore, searchableToken) =>
          Math.max(bestFieldTokenScore, getSearchTokenScore(queryToken, searchableToken, field.weight)),
        0,
      );

      return Math.max(bestScore, fieldBestScore);
    }, 0);

    return sum + tokenScore;
  }, 0);
}

function buildFileSearchTokensLegacy(file: FileRecord, humanLabelOverrides: HumanLabelOverrides = {}) {
  return [
    file.fileName,
    file.baseName,
    file.projectName,
    file.projectNumber,
    file.disciplineFolder,
    file.sourceKey,
    file.sourceLabel,
    file.extension,
    file.extensionLabel,
    file.absolutePath,
    file.folderPath,
    file.invalidReason ?? "",
    file.rawSegments.join(" "),
    file.parsedSegments?.phase ?? "",
    file.parsedSegments?.disciplineCode ?? "",
    file.parsedSegments?.documentType ?? "",
    file.parsedSegments?.buildingCode ?? "",
    file.parsedSegments?.level ?? "",
    file.parsedSegments?.drawingNumber ?? "",
    file.parsedSegments?.revision ?? "",
    file.parsedSegments?.status ?? "",
    ...getParsedSegmentLabels(file, humanLabelOverrides),
  ].flatMap((value) => tokenizeText(value));
}

function getDisciplineFolderLabel(folderName: string) {
  return folderName.replace(/^\d+\.\s*/, "");
}

function matchesValidityCriteria(file: FileRecord, showInvalidOnly: boolean, showValidOnly: boolean) {
  if (showInvalidOnly && file.isValid) {
    return false;
  }

  if (showValidOnly && !file.isValid) {
    return false;
  }

  return true;
}

function getDateOnlyStart(dateValue: string) {
  if (!dateValue) {
    return null;
  }

  const date = new Date(`${dateValue}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getDateOnlyEnd(dateValue: string) {
  const date = getDateOnlyStart(dateValue);
  if (!date) {
    return null;
  }

  date.setDate(date.getDate() + 1);
  return date;
}

function matchesDateFilters(file: FileRecord, dateFilters: DateFilterMap) {
  for (const [dateKey, filter] of Object.entries(dateFilters) as Array<[DateFilterKey, DateFilterValue | null]>) {
    if (!filter) {
      continue;
    }

    const fileDate = new Date(file[dateKey] ?? "");
    const fromDate = getDateOnlyStart(filter.from);
    const toDate = getDateOnlyEnd(filter.to);

    if (Number.isNaN(fileDate.getTime()) || !fromDate || !toDate) {
      return false;
    }

    if (fileDate < fromDate || fileDate >= toDate) {
      return false;
    }
  }

  return true;
}

function matchesSearchCriteria(file: FileRecord, query: string, humanLabelOverrides: HumanLabelOverrides = {}) {
  if (!query) {
    return true;
  }

  const searchableTokens = [
    ...buildFileSearchTokens(file, humanLabelOverrides),
    ...buildFileSearchTokensLegacy(file, humanLabelOverrides),
  ];
  const queryTokens = tokenizeText(normalizeText(query));

  return queryTokens.every((queryToken) =>
    searchableTokens.some((searchableToken) => matchesSearchToken(queryToken, searchableToken)),
  );
}

function matchesSelectedFilters(
  file: FileRecord,
  filters: FilterOptionMap,
  groups: FilterGroup<FileRecord>[],
  excludedGroupKey?: string,
) {
  for (const group of groups) {
    if (group.key === excludedGroupKey) {
      continue;
    }

    const selectedValues = filters[group.key] ?? [];
    if (selectedValues.length === 0) {
      continue;
    }

    if (!selectedValues.includes(group.getValue(file))) {
      return false;
    }
  }

  return true;
}

function sortWithInvalidLast(options: string[], preferredOrder?: string[]) {
  return [...options].sort((left, right) => {
    if (left === "Błędnie nazwane") {
      return right === "Błędnie nazwane" ? 0 : 1;
    }

    if (right === "Błędnie nazwane") {
      return -1;
    }

    if (preferredOrder) {
      const leftIndex = preferredOrder.indexOf(left);
      const rightIndex = preferredOrder.indexOf(right);

      if (leftIndex !== -1 || rightIndex !== -1) {
        if (leftIndex === -1) {
          return 1;
        }

        if (rightIndex === -1) {
          return -1;
        }

        return leftIndex - rightIndex;
      }
    }

    return left.localeCompare(right, "pl");
  });
}

function extractOptions(files: FileRecord[], group: FilterGroup<FileRecord>) {
  const values = new Set<string>();
  files.forEach((file) => values.add(group.getValue(file)));

  const options = Array.from(values);
  if (group.key === "extensionLabel") {
    return sortWithInvalidLast(options, ["PDF", "Word", "Excel", "CAD", "Obraz"]);
  }

  if (group.key === "phase") {
    return sortWithInvalidLast(options, [
      "CR - Koordynacja",
      "DP - Dokumentacja Powykonawcza",
      "IN - Inwentaryzacja",
      "PB - Projekt Arch-Bud, PZT",
      "PF - Program Funkcjonalno-Użytkowy",
      "PK - Projekt Koncepcyjny",
      "PT - Projekt Techniczny",
      "PW - Projekt Wykonawczy",
      "PZ - Projekt zamienny",
      "RO - Projekt rozbiórek",
      "WD - Wdrożenie",
      "ZL - Dokumenty formalne, załączniki",
    ]);
  }

  if (group.key === "disciplineCode") {
    return sortWithInvalidLast(options, [
      "AK - Architektura krajobrazu",
      "AR - Architektura",
      "AW - Projekt wnętrz",
      "CR - Koordynacja",
      "DR - Drogowa",
      "EL - Instalacje elektryczne",
      "ET - instalacje teletechniczne",
      "GE - Geodezja",
      "GT - Geotechnika / geologia",
      "KF - Konstrukcja fundamentów",
      "KO - Konstrukcja",
      "KP - Konstrukcja pali",
      "KW - Konstrukcja wiązarów",
      "PO - pożarowe ogólne",
      "PS - SSP, Dso",
      "SA - Instalacje Sanitarne",
      "SD - Instalacje wodociągowe",
      "SG - Instalacja gazowa",
      "SK - Instalacja kanalizacyjna",
      "SO - instalacje ogrzewania",
      "SW - Wentylacja i Klimatyzacja",
      "TK - Technologia kuchni",
      "XX - Nie dotyczy/wiele branż",
    ]);
  }

  if (group.key === "documentType") {
    return sortWithInvalidLast(options, [
      "AOP - Analiza optymalizacyjno-porównawcza",
      "BIO - BIOZ",
      "BWD - Bilans wód deszczowych",
      "CHE - Charakterystyka energetyczna",
      "CSE - Przekrój",
      "DET - Detal",
      "ELE - Elewacje",
      "IFC - Plik IFC",
      "INN - Inne",
      "KST - Kosztorys",
      "MAP - Mapa",
      "MOD - Model",
      "OBR - Obrazek, logo",
      "OPP - Opis projektu",
      "OPZ - Opis PZT",
      "ORR - Organizacja ruchu (SOR/TOR)",
      "PDW - Przygotowanie do wdrożenia",
      "PRD - Przedmiar",
      "PRF - Profil",
      "PRO - Projekt",
      "PZT - PZT, model PZT",
      "RFU - Rzut fundamentów",
      "ROG - Rzut ogólny",
      "RPO - Rzut posadzek",
      "RSU - Rzut sufitów",
      "SCH - Rozwinięcia/schemat",
      "STT - Strona tytułowa",
      "STW - Stwiorb",
      "VIS - Wizualizacja",
      "ZJA - Projekt zjazdu",
      "ZSA - Spis arkuszy",
      "ZSD - Zestawienie stolarki drzwiowej",
      "ZSO - Zestawienie stolarki okiennej",
      "ZST - Zestawienie",
      "ZSW - Zestawienie witryn",
    ]);
  }

  if (group.key === "buildingCode") {
    return sortWithInvalidLast(options, [
      ...Array.from("ABCDEFGHI", (code) => `${code} - Budynek ${code}`),
      "X - Wiele budynków",
    ]);
  }

  if (group.key === "level") {
    return sortWithInvalidLast(options, [
      "P0 - Parter",
      "P1 - Piętro 1",
      "P2 - Piętro 2",
      "M0 - Półpiętro nad parterem",
      "M1 - Półpiętro nad 1 piętrem",
      "D0 - Dach",
      "B1 - Pierwsza kondygnacja podziemna",
      "B2 - Druga kondygnacja podziemna",
      "XX - Nie dotyczy/wiele poziomów",
    ]);
  }

  if (group.key === "revision") {
    const revisionOrder = [
      ...Array.from({ length: 100 }, (_unused, index) => REVISION_LABELS[`R${String(index).padStart(2, "0")}`]),
      ...Array.from({ length: 99 }, (_unused, index) => REVISION_LABELS[`W${String(index + 1).padStart(2, "0")}`]),
    ];

    return sortWithInvalidLast(options, revisionOrder);
  }

  if (group.key === "status") {
    return sortWithInvalidLast(options, [
      "S0 - plik roboczy",
      "S1 - wersja robocza, tylko do koordynacji międzybranżowej",
      "S2 - wersja robocza, wydana do zatwierdzenia",
      "A1 - wersja zatwierdzona, na potrzeby budowy",
    ]);
  }

  return sortWithInvalidLast(options);
}
