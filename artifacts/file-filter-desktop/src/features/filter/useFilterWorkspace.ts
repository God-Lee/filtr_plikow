import {
  startTransition,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { fileFilterApi } from "../../app/api";
import { useNamingStandardVersion } from "../../app/standard-config";
import { useTransientBanner } from "../../app/useTransientBanner";
import type {
  DateFilterKey,
  DateFilterValue,
  DecodeSourceFile,
  FileRecord,
  FilterColumnKey,
  NoticeTone,
  ProjectProfileExportOptions,
  ScanResult,
  SearchAnalyticsEvent,
  SortConfig,
  SortKey,
} from "../../app/types";
import {
  DEFAULT_VISIBLE_COLUMN_KEYS,
  INITIAL_EXPANDED_GROUPS,
  INITIAL_FILTERS,
  MAX_FAVORITE_PROJECTS,
  buildDisciplineFolderTooltip,
  filterFilesBySearch,
  getActiveFilterCount,
  getFilterOptions,
  getFilteredFiles,
  getFilteredProjects,
  getFilteredFileSummaryLabel,
  getHumanFileLabel,
  getHumanLabelKey,
  getShouldHideExtensionFilter,
  getShouldRemovePdfExtensionOption,
  getSortedFiles,
  getVisibleFavoriteProjects,
  getVisibleFilterGroups,
  type DateFilterMap,
  sanitizeVisibleColumnKeys,
  sanitizeSelectedFilters,
} from "./domain";

type FilterOptionMap = Record<string, string[]>;
type HumanLabelOverrides = Record<string, string>;
type ProjectProfileConfiguratorState = {
  projectName: string;
  projectNumber: string;
  namingStandardVersion: 3 | 4;
};
type HumanLabelSuggestionState = {
  file: FileRecord;
  labelKey: string;
  suggestion: string;
  comment: string;
};
const VISIBLE_FILTER_COLUMNS_STORAGE_KEY = "file-filter.visibleColumnKeys.v3";
const HUMAN_LABEL_OVERRIDES_STORAGE_KEY = "file-filter.humanLabelOverrides";
const INITIAL_DATE_FILTERS: DateFilterMap = {
  createdAt: null,
  modifiedAt: null,
};

function getInitialVisibleColumnKeys() {
  try {
    const rawValue = window.localStorage.getItem(VISIBLE_FILTER_COLUMNS_STORAGE_KEY);
    return rawValue ? sanitizeVisibleColumnKeys(JSON.parse(rawValue)) : DEFAULT_VISIBLE_COLUMN_KEYS;
  } catch {
    return DEFAULT_VISIBLE_COLUMN_KEYS;
  }
}

function getInitialHumanLabelOverrides(): HumanLabelOverrides {
  try {
    const rawValue = window.localStorage.getItem(HUMAN_LABEL_OVERRIDES_STORAGE_KEY);
    const parsed = rawValue ? JSON.parse(rawValue) : {};

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }

    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] =>
          typeof entry[0] === "string" && typeof entry[1] === "string" && entry[1].trim().length > 0,
      ),
    );
  } catch {
    return {};
  }
}

function getProjectNumberFromName(projectName: string) {
  return /^(\d{5})/.exec(projectName)?.[1] ?? "";
}

function ensureVisibleColumnsForStandard(columnKeys: FilterColumnKey[], namingStandardVersion: 3 | 4) {
  const sanitized = sanitizeVisibleColumnKeys(columnKeys, namingStandardVersion);
  if (namingStandardVersion !== 4 || sanitized.includes("buildingCode")) {
    return sanitized;
  }

  const documentTypeIndex = sanitized.indexOf("documentType");
  const insertIndex = documentTypeIndex >= 0 ? documentTypeIndex + 1 : sanitized.length;
  return [
    ...sanitized.slice(0, insertIndex),
    "buildingCode" as const,
    ...sanitized.slice(insertIndex),
  ];
}

export function useFilterWorkspace() {
  const namingStandardVersion = useNamingStandardVersion();
  const [projectsRoot, setProjectsRoot] = useState("");
  const [projects, setProjects] = useState<string[]>([]);
  const [favoriteProjects, setFavoriteProjects] = useState<string[]>([]);
  const [compactMode, setCompactMode] = useState(false);
  const [selectedProject, setSelectedProject] = useState("");
  const [projectQuery, setProjectQuery] = useState("");
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const [highlightedProjectIndex, setHighlightedProjectIndex] = useState(-1);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [reportMessage, setReportMessage] = useState("");
  const [reportMessageType, setReportMessageType] = useState<Exclude<NoticeTone, "muted">>("success");
  const [exportingInvalidReport, setExportingInvalidReport] = useState(false);
  const [exportingMissingHumanLabels, setExportingMissingHumanLabels] = useState(false);
  const [exportingProjectProfile, setExportingProjectProfile] = useState(false);
  const [projectProfileConfigurator, setProjectProfileConfigurator] =
    useState<ProjectProfileConfiguratorState | null>(null);
  const [humanLabelSuggestion, setHumanLabelSuggestion] = useState<HumanLabelSuggestionState | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [showInvalidOnly, setShowInvalidOnly] = useState(false);
  const [showValidOnly, setShowValidOnly] = useState(false);
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);
  const [filters, setFilters] = useState<FilterOptionMap>(INITIAL_FILTERS);
  const [dateFilters, setDateFilters] = useState<DateFilterMap>(INITIAL_DATE_FILTERS);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(INITIAL_EXPANDED_GROUPS);
  const [sortConfig, setSortConfig] = useState<SortConfig>({ key: "fileName", direction: "asc" });
  const [visibleColumnKeys, setVisibleColumnKeys] = useState<FilterColumnKey[]>(getInitialVisibleColumnKeys);
  const [humanLabelOverrides, setHumanLabelOverrides] = useState<HumanLabelOverrides>(getInitialHumanLabelOverrides);
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const projectPickerRef = useRef<HTMLDivElement | null>(null);
  const projectOptionRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const lastSearchAnalyticsSignatureRef = useRef("");

  const deferredSearchQuery = useDeferredValue(searchQuery);
  const deferredProjectQuery = useDeferredValue(projectQuery);

  useTransientBanner(errorMessage, () => setErrorMessage(""));
  useTransientBanner(reportMessage, () => setReportMessage(""));

  function dismissReportMessage() {
    setReportMessage("");
  }

  async function refreshProjects(preferredProject?: string) {
    setLoadingProjects(true);
    setErrorMessage("");
    setReportMessage("");

    try {
      const [settings, projectNames] = await Promise.all([
        fileFilterApi.getSettings(),
        fileFilterApi.listProjects(),
      ]);

      startTransition(() => {
        setProjectsRoot(settings.projectsRoot);
        setFavoriteProjects(settings.favoriteProjects);
        setCompactMode(settings.compactMode);
        setProjects(projectNames);

        const nextProject =
          preferredProject && projectNames.includes(preferredProject) ? preferredProject : "";

        setSelectedProject(nextProject);
        setProjectQuery(nextProject);
      });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Nie udało się wczytać listy projektów.");
    } finally {
      setLoadingProjects(false);
    }
  }

  useEffect(() => {
    void refreshProjects();
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(VISIBLE_FILTER_COLUMNS_STORAGE_KEY, JSON.stringify(visibleColumnKeys));
    } catch {
      // Widoczność kolumn nadal działa w bieżącej sesji.
    }
  }, [visibleColumnKeys]);

  useEffect(() => {
    try {
      window.localStorage.setItem(HUMAN_LABEL_OVERRIDES_STORAGE_KEY, JSON.stringify(humanLabelOverrides));
    } catch {
      // Lokalne propozycje nadal działają w bieżącej sesji.
    }
  }, [humanLabelOverrides]);

  useEffect(() => {
    if (visibleColumnKeys.includes(sortConfig.key)) {
      return;
    }

    setSortConfig({ key: visibleColumnKeys[0] ?? "fileName", direction: "asc" });
  }, [sortConfig.key, visibleColumnKeys]);

  const shouldHideExtensionFilter = getShouldHideExtensionFilter(filters);
  const shouldRemovePdfExtensionOption = getShouldRemovePdfExtensionOption(filters);
  const currentNamingStandardVersion = scanResult?.namingStandardVersion ?? 3;

  const baseMatchingFiles = useMemo(
    () => filterFilesBySearch(scanResult?.files ?? [], deferredSearchQuery, humanLabelOverrides),
    [deferredSearchQuery, humanLabelOverrides, namingStandardVersion, scanResult?.files],
  );

  const filterOptions = useMemo(
    () => getFilterOptions(baseMatchingFiles, filters, shouldRemovePdfExtensionOption),
    [baseMatchingFiles, filters, namingStandardVersion, shouldRemovePdfExtensionOption],
  );

  const visibleFilterGroups = useMemo(
    () => getVisibleFilterGroups(filterOptions, shouldHideExtensionFilter, currentNamingStandardVersion),
    [currentNamingStandardVersion, filterOptions, shouldHideExtensionFilter],
  );

  const filteredProjects = useMemo(
    () => getFilteredProjects(projects, deferredProjectQuery, selectedProject),
    [deferredProjectQuery, projects, selectedProject],
  );

  const visibleFavoriteProjects = useMemo(
    () => getVisibleFavoriteProjects(projects, favoriteProjects),
    [favoriteProjects, projects],
  );

  const selectedFileIdSet = useMemo(() => new Set(selectedFileIds), [selectedFileIds]);

  const filesMatchingActiveFilters = useMemo(
    () => getFilteredFiles(baseMatchingFiles, filters, showInvalidOnly, showValidOnly, dateFilters),
    [baseMatchingFiles, dateFilters, filters, showInvalidOnly, showValidOnly],
  );

  const filteredFiles = useMemo(
    () =>
      showSelectedOnly
        ? filesMatchingActiveFilters.filter((file) => selectedFileIdSet.has(file.id))
        : filesMatchingActiveFilters,
    [filesMatchingActiveFilters, selectedFileIdSet, showSelectedOnly],
  );
  const sortedFiles = useMemo(
    () => getSortedFiles(filteredFiles, sortConfig, deferredSearchQuery, humanLabelOverrides),
    [deferredSearchQuery, filteredFiles, humanLabelOverrides, sortConfig],
  );
  const filteredValidCount = useMemo(
    () => filteredFiles.filter((file) => file.isValid).length,
    [filteredFiles],
  );
  const filteredInvalidCount = useMemo(
    () => filteredFiles.filter((file) => !file.isValid).length,
    [filteredFiles],
  );
  const selectedFiles = useMemo<DecodeSourceFile[]>(
    () => {
      const filesById = new Map((scanResult?.files ?? []).map((file) => [file.id, file]));

      return selectedFileIds
        .map((fileId) => filesById.get(fileId))
        .filter((file): file is NonNullable<typeof file> => Boolean(file))
        .map((file) => ({
          id: file.id,
          fileName: file.fileName,
          absolutePath: file.absolutePath,
          folderPath: file.folderPath,
          extension: file.extension,
          baseName: file.baseName,
          projectName: file.projectName,
          projectNumber: file.projectNumber,
        }));
    },
    [scanResult?.files, selectedFileIds],
  );

  useEffect(() => {
    setFavoriteProjects((current) => current.filter((project) => projects.includes(project)));
  }, [projects]);

  useEffect(() => {
    if (filteredProjects.length === 0) {
      if (highlightedProjectIndex !== -1) {
        setHighlightedProjectIndex(-1);
      }
      return;
    }

    if (selectedProject && !projects.includes(selectedProject)) {
      setSelectedProject("");
    }

    if (highlightedProjectIndex >= filteredProjects.length) {
      setHighlightedProjectIndex(filteredProjects.length - 1);
    }
  }, [filteredProjects, highlightedProjectIndex, projects, selectedProject]);

  useEffect(() => {
    if (!projectPickerOpen || highlightedProjectIndex < 0) {
      return;
    }

    const highlightedProject = filteredProjects[highlightedProjectIndex];
    if (!highlightedProject) {
      return;
    }

    projectOptionRefs.current[highlightedProject]?.scrollIntoView({ block: "nearest" });
  }, [filteredProjects, highlightedProjectIndex, projectPickerOpen]);

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (!projectPickerRef.current?.contains(event.target as Node)) {
        setProjectPickerOpen(false);
        setProjectQuery(selectedProject);
        setHighlightedProjectIndex(-1);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [selectedProject]);

  useEffect(() => {
    setFilters((current) =>
      sanitizeSelectedFilters(current, filterOptions, shouldHideExtensionFilter, currentNamingStandardVersion),
    );
    setVisibleColumnKeys((current) => ensureVisibleColumnsForStandard(current, currentNamingStandardVersion));
  }, [currentNamingStandardVersion, filterOptions, shouldHideExtensionFilter]);

  useEffect(() => {
    const availableFileIds = new Set((scanResult?.files ?? []).map((file) => file.id));
    setSelectedFileIds((current) => current.filter((fileId) => availableFileIds.has(fileId)));
  }, [scanResult?.files]);

  function buildAnalyticsBase(): Pick<SearchAnalyticsEvent, "projectName" | "projectNumber" | "namingStandardVersion"> {
    return {
      projectName: scanResult?.projectName,
      projectNumber: scanResult?.files[0]?.projectNumber ?? "",
      namingStandardVersion: scanResult?.namingStandardVersion,
    };
  }

  function logAnalyticsEvent(event: SearchAnalyticsEvent) {
    void fileFilterApi.logSearchAnalyticsEvent({
      ...buildAnalyticsBase(),
      ...event,
      timestamp: new Date().toISOString(),
    }).catch(() => undefined);
  }

  function getActiveFilterPayload() {
    return Object.fromEntries(
      Object.entries(filters).filter(([, values]) => Array.isArray(values) && values.length > 0),
    );
  }

  function normalizePathForAnalytics(value: string) {
    return value.replace(/\\/g, "/");
  }

  function getProjectRelativePath(value: string) {
    if (!scanResult?.projectPath) {
      return normalizePathForAnalytics(value);
    }

    const targetPath = normalizePathForAnalytics(value);
    const projectPath = normalizePathForAnalytics(scanResult.projectPath).replace(/\/$/, "");
    const prefix = `${projectPath}/`;

    return targetPath.startsWith(prefix) ? targetPath.slice(prefix.length) : targetPath;
  }

  function getFileAnalyticsPayload(file: FileRecord) {
    return {
      fileName: file.fileName,
      relativePath: getProjectRelativePath(file.absolutePath),
      folderPath: getProjectRelativePath(file.folderPath),
      sourceKey: file.sourceKey,
      sourceLabel: file.sourceLabel,
      disciplineFolder: file.disciplineFolder,
      extension: file.extension,
      isValid: file.isValid,
      invalidReason: file.invalidReason,
      rawSegments: file.rawSegments,
      parsedSegments: file.parsedSegments,
      humanLabel: getHumanFileLabel(file, humanLabelOverrides).label,
    };
  }

  useEffect(() => {
    if (!scanResult) {
      return;
    }

    const query = deferredSearchQuery.trim();
    if (!query) {
      return;
    }

    const signature = JSON.stringify({
      query,
      projectName: scanResult.projectName,
      filters,
      dateFilters,
      showInvalidOnly,
      showValidOnly,
      showSelectedOnly,
      resultCount: filteredFiles.length,
    });

    const timeoutId = window.setTimeout(() => {
      if (lastSearchAnalyticsSignatureRef.current === signature) {
        return;
      }

      lastSearchAnalyticsSignatureRef.current = signature;
      logAnalyticsEvent({
        kind: "search",
        query,
        filters: getActiveFilterPayload(),
        dateFilters,
        mode: {
          showInvalidOnly,
          showValidOnly,
          showSelectedOnly,
        },
        resultCounts: {
          matchingSearch: baseMatchingFiles.length,
          matchingFilters: filteredFiles.length,
          valid: filteredValidCount,
          invalid: filteredInvalidCount,
        },
        interpretedChips: [],
      });
    }, 900);

    return () => window.clearTimeout(timeoutId);
  }, [
    baseMatchingFiles.length,
    dateFilters,
    deferredSearchQuery,
    filteredFiles.length,
    filteredInvalidCount,
    filteredValidCount,
    filters,
    scanResult,
    showInvalidOnly,
    showSelectedOnly,
    showValidOnly,
  ]);

  async function handleChooseRoot() {
    dismissReportMessage();
    const settings = await fileFilterApi.chooseProjectsRoot();
    setProjectsRoot(settings.projectsRoot);
    setFavoriteProjects(settings.favoriteProjects);
    setCompactMode(settings.compactMode);
    setScanResult(null);
    setFilters(INITIAL_FILTERS);
    setExpandedGroups(INITIAL_EXPANDED_GROUPS);
    setDateFilters(INITIAL_DATE_FILTERS);
    setProjectQuery("");
    setProjectPickerOpen(false);
    setHighlightedProjectIndex(-1);
    setShowSelectedOnly(false);
    setSelectedFileIds([]);
    await refreshProjects();
  }

  async function runScan(projectName: string) {
    if (!projectName) {
      return null;
    }

    setScanning(true);
    setErrorMessage("");

    try {
      const result = await fileFilterApi.scanProject(projectName);
      const availableFileIds = new Set(result.files.map((file) => file.id));
      startTransition(() => {
        setScanResult(result);
        setFilters(INITIAL_FILTERS);
        setExpandedGroups(INITIAL_EXPANDED_GROUPS);
        setVisibleColumnKeys((current) => ensureVisibleColumnsForStandard(current, result.namingStandardVersion));
        setDateFilters(INITIAL_DATE_FILTERS);
        setSearchQuery("");
        setShowInvalidOnly(false);
        setShowValidOnly(false);
        setShowSelectedOnly(false);
        setSelectedFileIds((current) => current.filter((fileId) => availableFileIds.has(fileId)));
      });
      return result;
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Nie udało się przeskanować projektu.");
      return null;
    } finally {
      setScanning(false);
    }
  }

  async function handleProjectSelect(project: string) {
    dismissReportMessage();
    setHighlightedProjectIndex(-1);
    setSelectedProject(project);
    setProjectQuery(project);
    setProjectPickerOpen(false);
    await runScan(project);
  }

  async function handleFavoriteToggle() {
    if (!selectedProject) {
      return;
    }

    dismissReportMessage();

    const projectIsFavorite = favoriteProjects.includes(selectedProject);
    if (!projectIsFavorite && favoriteProjects.length >= MAX_FAVORITE_PROJECTS) {
      setErrorMessage(`Możesz dodać maksymalnie ${MAX_FAVORITE_PROJECTS} ulubionych projektów.`);
      return;
    }

    try {
      const nextFavoriteProjects = projectIsFavorite
        ? favoriteProjects.filter((project) => project !== selectedProject)
        : [...favoriteProjects, selectedProject];

      const settings = await fileFilterApi.updateFavoriteProjects(nextFavoriteProjects);
      setFavoriteProjects(settings.favoriteProjects);
      setErrorMessage("");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Nie udało się zapisać ulubionych projektów.");
    }
  }

  async function handleCompactModeToggle(checked: boolean) {
    const previousCompactMode = compactMode;
    setCompactMode(checked);

    try {
      const settings = await fileFilterApi.updateCompactMode(checked);
      setCompactMode(settings.compactMode);
      setErrorMessage("");
    } catch (error) {
      setCompactMode(previousCompactMode);
      setErrorMessage(error instanceof Error ? error.message : "Nie udało się zapisać trybu kompaktowego.");
    }
  }

  async function handleRefreshCurrentProject() {
    if (!selectedProject) {
      return;
    }

    dismissReportMessage();
    await runScan(selectedProject);
  }

  async function handleExportInvalidFilesReport() {
    const invalidFiles = (scanResult?.files ?? [])
      .filter((file) => !file.isValid)
      .map((file) => ({
        fileName: file.fileName,
        disciplineFolder: file.disciplineFolder,
      }));

    if (invalidFiles.length === 0) {
      setReportMessageType("error");
      setReportMessage("Brak błędnych plików do wyeksportowania.");
      return;
    }

    setExportingInvalidReport(true);
    setErrorMessage("");

    try {
      const result = await fileFilterApi.exportInvalidFilesReport(invalidFiles);
      if (!result.saved) {
        return;
      }

      setReportMessageType("success");
      setReportMessage(`Raport zapisano: ${result.reportPath}`);
    } catch (error) {
      setReportMessageType("error");
      setReportMessage(error instanceof Error ? error.message : "Nie udało się wyeksportować raportu.");
    } finally {
      setExportingInvalidReport(false);
    }
  }

  async function handleExportProjectProfile() {
    if (!selectedProject) {
      setReportMessageType("error");
      setReportMessage("Wybierz projekt, żeby wyeksportować profil JSON.");
      return;
    }

    const projectNumber = getProjectNumberFromName(selectedProject);
    if (!projectNumber) {
      setReportMessageType("error");
      setReportMessage("Projekt nie ma poprawnego pięciocyfrowego numeru.");
      return;
    }

    dismissReportMessage();
    const profileScanResult =
      scanResult?.projectName === selectedProject ? scanResult : await runScan(selectedProject);
    if (!profileScanResult) {
      setReportMessageType("error");
      setReportMessage("Nie udało się odczytać standardu projektu.");
      return;
    }

    setProjectProfileConfigurator({
      projectName: selectedProject,
      projectNumber,
      namingStandardVersion: profileScanResult.namingStandardVersion,
    });
  }

  function handleCancelProjectProfileExport() {
    if (!exportingProjectProfile) {
      setProjectProfileConfigurator(null);
    }
  }

  async function handleConfirmProjectProfileExport(options?: ProjectProfileExportOptions) {
    if (!projectProfileConfigurator) {
      return;
    }

    setExportingProjectProfile(true);
    setErrorMessage("");

    try {
      const result = await fileFilterApi.exportProjectProfile(projectProfileConfigurator.projectName, options);
      if (!result.saved) {
        return;
      }

      setProjectProfileConfigurator(null);
      setReportMessageType("success");
      setReportMessage(`Profil JSON zapisano: ${result.profilePath}`);
    } catch (error) {
      setReportMessageType("error");
      setReportMessage(error instanceof Error ? error.message : "Nie udało się wyeksportować profilu JSON.");
    } finally {
      setExportingProjectProfile(false);
    }
  }

  function toggleFilter(filterKey: string, value: string) {
    dismissReportMessage();
    setFilters((current) => {
      const active = current[filterKey] ?? [];
      const next = active.includes(value)
        ? active.filter((item) => item !== value)
        : [...active, value];

      setExpandedGroups((currentExpanded) => ({
        ...currentExpanded,
        [filterKey]: currentExpanded[filterKey],
      }));

      return {
        ...current,
        [filterKey]: next,
      };
    });
  }

  function clearFilters() {
    dismissReportMessage();
    setFilters(INITIAL_FILTERS);
    setExpandedGroups(INITIAL_EXPANDED_GROUPS);
    setDateFilters(INITIAL_DATE_FILTERS);
    setSearchQuery("");
    setShowInvalidOnly(false);
    setShowValidOnly(false);
    setShowSelectedOnly(false);
  }

  function toggleInvalidOnly(checked: boolean) {
    dismissReportMessage();
    setShowInvalidOnly(checked);
    if (checked) {
      setShowValidOnly(false);
    }
  }

  function toggleValidOnly(checked: boolean) {
    dismissReportMessage();
    setShowValidOnly(checked);
    if (checked) {
      setShowInvalidOnly(false);
    }
  }

  function toggleSelectedOnly(checked: boolean) {
    dismissReportMessage();
    setShowSelectedOnly(checked);
  }

  function toggleSort(sortKey: SortKey) {
    dismissReportMessage();
    setSortConfig((current) => {
      if (current.key === sortKey) {
        return {
          key: sortKey,
          direction: current.direction === "asc" ? "desc" : "asc",
        };
      }

      return {
        key: sortKey,
        direction: "asc",
      };
    });
  }

  function toggleColumnVisibility(columnKey: FilterColumnKey) {
    dismissReportMessage();
    setVisibleColumnKeys((current) => {
      if (current.includes(columnKey)) {
        return current.length > 1 ? current.filter((key) => key !== columnKey) : current;
      }

      return [...current, columnKey];
    });
  }

  function setDateFilter(dateKey: DateFilterKey, filter: DateFilterValue | null) {
    dismissReportMessage();
    setDateFilters((current) => ({
      ...current,
      [dateKey]: filter,
    }));
  }

  const activeFilterCount = getActiveFilterCount(
    filters,
    showInvalidOnly,
    showValidOnly,
    showSelectedOnly,
    dateFilters,
  );
  const validCountTooltip = useMemo(
    () => buildDisciplineFolderTooltip(filteredFiles, true),
    [filteredFiles],
  );
  const invalidCountTooltip = useMemo(
    () => buildDisciplineFolderTooltip(filteredFiles, false),
    [filteredFiles],
  );

  function toggleFileSelection(fileId: string) {
    dismissReportMessage();
    setSelectedFileIds((current) =>
      current.includes(fileId) ? current.filter((selectedId) => selectedId !== fileId) : [...current, fileId],
    );
  }

  function toggleAllVisibleFiles() {
    if (sortedFiles.length === 0) {
      return;
    }

    dismissReportMessage();
    const visibleIds = sortedFiles.map((file) => file.id);
    const areAllVisibleSelected = visibleIds.every((fileId) => selectedFileIds.includes(fileId));

    setSelectedFileIds((current) =>
      areAllVisibleSelected
        ? current.filter((fileId) => !visibleIds.includes(fileId))
        : Array.from(new Set([...current, ...visibleIds])),
    );
  }

  function clearSelectedFiles() {
    dismissReportMessage();
    setSelectedFileIds([]);
  }

  function handleSearchQueryChange(value: string) {
    dismissReportMessage();
    setSearchQuery(value);
  }

  async function handleExportMissingHumanLabelsWorkbook() {
    if (!projectsRoot) {
      setReportMessageType("error");
      setReportMessage("Najpierw wybierz folder ESP - Realizacje.");
      return;
    }

    setExportingMissingHumanLabels(true);
    setErrorMessage("");
    dismissReportMessage();

    try {
      const result = await fileFilterApi.exportMissingHumanLabelsWorkbook();
      if (!result.saved) {
        if (result.missingFileCount === 0) {
          setReportMessageType("success");
          setReportMessage(`Przeskanowano ${result.projectCount} projektów. Nie znaleziono brakujących opisów.`);
        }
        return;
      }

      setReportMessageType("success");
      setReportMessage(
        `Eksport brakujących opisów zapisano: ${result.reportPath}. Liczba plików: ${result.missingFileCount}.`,
      );
    } catch (error) {
      setReportMessageType("error");
      setReportMessage(error instanceof Error ? error.message : "Nie udało się wyeksportować brakujących opisów.");
    } finally {
      setExportingMissingHumanLabels(false);
    }
  }

  function handleProjectQueryChange(value: string) {
    dismissReportMessage();
    setProjectQuery(value);
  }

  async function handleOpenFile(file: FileRecord) {
    logAnalyticsEvent({
      kind: "open-file",
      query: searchQuery.trim(),
      file: getFileAnalyticsPayload(file),
    });
    await fileFilterApi.openProjectFile(file.absolutePath);
  }

  async function handleShowInFolder(file: FileRecord) {
    logAnalyticsEvent({
      kind: "show-in-folder",
      query: searchQuery.trim(),
      file: getFileAnalyticsPayload(file),
    });
    await fileFilterApi.showProjectItemInFolder(file.absolutePath);
  }

  function logDecodeSelectedAction() {
    if (!scanResult || selectedFileIds.length === 0) {
      return;
    }

    const selectedIdSet = new Set(selectedFileIds);
    const files = scanResult.files.filter((file) => selectedIdSet.has(file.id)).map(getFileAnalyticsPayload);
    logAnalyticsEvent({
      kind: "decode-selected",
      query: searchQuery.trim(),
      files,
      selectedCount: files.length,
    });
  }

  function handleSearchFeedback(value: "up" | "down") {
    const query = searchQuery.trim();
    if (!query) {
      return;
    }

    const comment =
      value === "down"
        ? window.prompt("Co było nie tak z wynikami? Możesz zostawić puste.")?.trim() ?? ""
        : "";

    logAnalyticsEvent({
      kind: "search-feedback",
      query,
      rating: value,
      comment,
      filters: getActiveFilterPayload(),
      resultCounts: {
        matchingSearch: baseMatchingFiles.length,
        matchingFilters: filteredFiles.length,
        valid: filteredValidCount,
        invalid: filteredInvalidCount,
      },
    });
  }

  function handleHumanLabelSuggestion(file: FileRecord) {
    const labelKey = getHumanLabelKey(file);
    if (!labelKey || !file.parsedSegments) {
      return;
    }

    const currentLabel = getHumanFileLabel(file, humanLabelOverrides).source === "missing"
      ? ""
      : getHumanFileLabel(file, humanLabelOverrides).label;
    setHumanLabelSuggestion({
      file,
      labelKey,
      suggestion: currentLabel,
      comment: "",
    });
  }

  function handleHumanLabelSuggestionChange(value: string) {
    setHumanLabelSuggestion((current) => (current ? { ...current, suggestion: value } : current));
  }

  function handleHumanLabelSuggestionCommentChange(value: string) {
    setHumanLabelSuggestion((current) => (current ? { ...current, comment: value } : current));
  }

  function handleCancelHumanLabelSuggestion() {
    setHumanLabelSuggestion(null);
  }

  function handleConfirmHumanLabelSuggestion() {
    if (!humanLabelSuggestion?.file.parsedSegments) {
      return;
    }

    const suggestion = humanLabelSuggestion.suggestion.trim();
    if (!suggestion) {
      setErrorMessage("Wpisz propozycję opisu po ludzku.");
      return;
    }

    const comment = humanLabelSuggestion.comment.trim();
    setHumanLabelOverrides((current) => ({
      ...current,
      [humanLabelSuggestion.labelKey]: suggestion,
    }));
    logAnalyticsEvent({
      kind: "human-label-suggestion",
      labelKey: humanLabelSuggestion.labelKey,
      suggestion,
      comment,
      combination: {
        disciplineCode: humanLabelSuggestion.file.parsedSegments.disciplineCode,
        documentType: humanLabelSuggestion.file.parsedSegments.documentType,
        level: humanLabelSuggestion.file.parsedSegments.level,
      },
      sourceFile: getFileAnalyticsPayload(humanLabelSuggestion.file),
    });
    setHumanLabelSuggestion(null);
  }

  return {
    activeFilterCount,
    clearFilters,
    compactMode,
    dateFilters,
    errorMessage,
    expandedGroups,
    exportingInvalidReport,
    exportingMissingHumanLabels,
    exportingProjectProfile,
    filteredProjects,
    filterOptions,
    filters,
    handleChooseRoot,
    handleCompactModeToggle,
    handleExportInvalidFilesReport,
    handleExportMissingHumanLabelsWorkbook,
    handleExportProjectProfile,
    handleCancelProjectProfileExport,
    handleConfirmProjectProfileExport,
    handleFavoriteToggle,
    handleProjectSelect,
    handleProjectQueryChange,
    handleRefreshCurrentProject,
    handleCancelHumanLabelSuggestion,
    handleConfirmHumanLabelSuggestion,
    handleHumanLabelSuggestion,
    handleHumanLabelSuggestionChange,
    handleHumanLabelSuggestionCommentChange,
    handleOpenFile,
    handleSearchQueryChange,
    handleSearchFeedback,
    handleShowInFolder,
    filteredInvalidCount,
    filteredValidCount,
    highlightedProjectIndex,
    humanLabelSuggestion,
    invalidCountTooltip,
    loadingProjects,
    projectOptionRefs,
    projectPickerOpen,
    projectPickerRef,
    projectProfileConfigurator,
    projectQuery,
    projectsRoot,
    reportMessage,
    reportMessageType,
    resultsCountLabel: getFilteredFileSummaryLabel(sortedFiles.length),
    scanResult,
    scanning,
    selectedFileIds,
    selectedFiles,
    selectedFilesCount: selectedFiles.length,
    searchQuery,
    selectedProject,
    selectedProjectIsFavorite: selectedProject ? favoriteProjects.includes(selectedProject) : false,
    setExpandedGroups,
    setHighlightedProjectIndex,
    setProjectPickerOpen,
    setProjectQuery: handleProjectQueryChange,
    setSearchQuery: handleSearchQueryChange,
    showInvalidOnly,
    showSelectedOnly,
    showValidOnly,
    sortConfig,
    sortedFiles,
    toggleAllVisibleFiles,
    toggleFilter,
    toggleFileSelection,
    toggleInvalidOnly,
    toggleSelectedOnly,
    toggleSort,
    toggleValidOnly,
    toggleColumnVisibility,
    setDateFilter,
    validCountTooltip,
    visibleColumnKeys,
    visibleFavoriteProjects,
    visibleFilterGroups,
    clearSelectedFiles,
    humanLabelOverrides,
    logDecodeSelectedAction,
  };
}
