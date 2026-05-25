import { type MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { externalNamingApi } from "./app/api";
import type {
  AppSession,
  CodeOption,
  FileNamingRow,
  ProjectDefaults,
  SessionProject,
} from "./app/types";
import {
  buildExportItems,
  buildRowsFromFiles,
  buildTargetFileName,
  createProjectFromProfile,
  formatFileSize,
  getBatchDuplicateMessages,
  getDuplicateTargetNameRowIds,
  getOptionLabel,
  getProjectTitle,
  getSelectedRows,
  getSheetNumberDuplicateMessages,
  getSheetNumberDuplicateRowIds,
  mergeDefaults,
  normalizeRevision,
  SHEET_NUMBER_DUPLICATE_MESSAGE,
  validateRow,
} from "./domain/naming";
import dwgIconUrl from "../../file-filter-desktop/src/assets/extension-icons/dwg.svg";
import excelIconUrl from "../../file-filter-desktop/src/assets/extension-icons/excel.svg";
import pdfIconUrl from "../../file-filter-desktop/src/assets/extension-icons/pdf.svg";
import wordIconUrl from "../../file-filter-desktop/src/assets/extension-icons/word.svg";

const SESSION_VERSION = 1;
type ExtensionFilter = "pdf" | "dwg" | "word" | "excel" | "other";
type SourceSortDirection = "asc" | "desc" | null;
type WizardStepId = "project" | "discipline" | "phase" | "building" | "revision" | "status" | "folder" | "files" | "export";

type WizardStep = {
  id: WizardStepId;
  label: string;
};

type WizardStepStatus = "pending" | "active" | "done" | "skipped" | "missing";

const MANUAL_CHOICE_VALUE = "__manual__";

const BASE_WIZARD_STEPS: WizardStep[] = [
  { id: "project", label: "Projekt" },
  { id: "discipline", label: "Branża" },
  { id: "phase", label: "Faza" },
  { id: "revision", label: "Rewizja" },
  { id: "status", label: "Status" },
  { id: "folder", label: "Folder roboczy" },
  { id: "export", label: "Folder docelowy" },
  { id: "files", label: "Przygotowanie plików" },
];

const EXTENSION_FILTERS: Array<{
  id: ExtensionFilter;
  label: string;
  extensions: string[];
  iconUrl?: string;
}> = [
  { id: "pdf", label: "PDF", extensions: [".pdf"], iconUrl: pdfIconUrl },
  { id: "dwg", label: "DWG", extensions: [".dwg"], iconUrl: dwgIconUrl },
  { id: "word", label: "Word", extensions: [".doc", ".docx"], iconUrl: wordIconUrl },
  { id: "excel", label: "Excel", extensions: [".xls", ".xlsx"], iconUrl: excelIconUrl },
  { id: "other", label: "Inne", extensions: [] },
];

const KNOWN_FILTER_EXTENSIONS = new Set(
  EXTENSION_FILTERS.flatMap((filter) => filter.extensions).map((extension) => extension.toLowerCase()),
);
function buildSession(projects: SessionProject[], activeProjectId: string, outputRoot: string): AppSession {
  return {
    version: SESSION_VERSION,
    activeProjectId,
    outputRoot,
    projects,
  };
}

function sanitizeLoadedSession(session: AppSession | null): AppSession | null {
  if (!session || session.version !== SESSION_VERSION || !Array.isArray(session.projects)) {
    return null;
  }

  return {
    version: SESSION_VERSION,
    activeProjectId: typeof session.activeProjectId === "string" ? session.activeProjectId : "",
    outputRoot: typeof session.outputRoot === "string" ? session.outputRoot : "",
    projects: session.projects
      .filter((project) => project?.profile?.projectNumber)
      .map((project) => ({
        ...project,
        rows: project.rows.map((row) => ({
          ...row,
        })),
      })),
  };
}

function getWizardSteps(project: SessionProject | null): WizardStep[] {
  if (project?.profile.namingStandardVersion !== 4) {
    return BASE_WIZARD_STEPS;
  }

  const phaseIndex = BASE_WIZARD_STEPS.findIndex((step) => step.id === "phase");
  return [
    ...BASE_WIZARD_STEPS.slice(0, phaseIndex + 1),
    { id: "building", label: "Budynek" },
    ...BASE_WIZARD_STEPS.slice(phaseIndex + 1),
  ];
}

function isFolderStep(stepId: WizardStepId) {
  return stepId === "folder" || stepId === "export";
}

function isStepComplete(stepId: WizardStepId, project: SessionProject | null, outputRoot: string) {
  if (stepId === "project") return Boolean(project);
  if (stepId === "discipline") return Boolean(project?.defaults.discipline);
  if (stepId === "phase") return Boolean(project?.defaults.phase);
  if (stepId === "building") return project?.profile.namingStandardVersion !== 4 || Boolean(project?.defaults.building);
  if (stepId === "revision") return Boolean(project?.defaults.revision);
  if (stepId === "status") return Boolean(project?.defaults.status);
  if (stepId === "folder") return Boolean(project?.workingFolder);
  if (stepId === "export") return Boolean(outputRoot);
  return false;
}

function getStepStatus({
  activeStepIndex,
  handledStepIds,
  index,
  outputRoot,
  project,
  sessionRestored,
  stepId,
}: {
  activeStepIndex: number;
  handledStepIds: Set<WizardStepId>;
  index: number;
  outputRoot: string;
  project: SessionProject | null;
  sessionRestored: boolean;
  stepId: WizardStepId;
}): WizardStepStatus {
  if (index === activeStepIndex) {
    return "active";
  }

  if (index > activeStepIndex) {
    return "pending";
  }

  if (sessionRestored || handledStepIds.has(stepId)) {
    return "done";
  }

  if ((stepId === "project" || isFolderStep(stepId)) && isStepComplete(stepId, project, outputRoot)) {
    return "done";
  }

  return isFolderStep(stepId) ? "missing" : "skipped";
}

function rowMatchesExtensionFilter(row: FileNamingRow, activeFilter: ExtensionFilter | null) {
  if (!activeFilter) {
    return true;
  }

  const extension = row.extension.toLowerCase();
  if (activeFilter === "other") {
    return !KNOWN_FILTER_EXTENSIONS.has(extension);
  }

  return EXTENSION_FILTERS.find((filter) => filter.id === activeFilter)?.extensions.includes(extension) ?? true;
}

function getOrderedRows(
  rows: FileNamingRow[],
  activeFilter: ExtensionFilter | null,
  sourceSortDirection: SourceSortDirection,
) {
  const filteredRows = rows.filter((row) => rowMatchesExtensionFilter(row, activeFilter));
  if (!sourceSortDirection) {
    return filteredRows;
  }

  return [...filteredRows].sort((left, right) => {
    const comparison = left.fileName.localeCompare(right.fileName, "pl", {
      numeric: true,
      sensitivity: "base",
    });
    return sourceSortDirection === "asc" ? comparison : -comparison;
  });
}

function getDrawingLetter(drawingNumber: string) {
  return /^[A-Z]/.test(drawingNumber) ? drawingNumber[0] : "";
}

function getDrawingDigits(drawingNumber: string) {
  const match = /^[A-Z]?(\d{0,2})/.exec(drawingNumber);
  return match?.[1] ?? "";
}

function combineDrawingNumber(letter: string, digits: string) {
  return `${letter.slice(0, 1).toUpperCase()}${digits.replace(/\D/g, "").slice(0, 2)}`;
}

function normalizeDrawingNumberInput(value: string) {
  const cleaned = value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const letter = cleaned.match(/[A-Z]/)?.[0] ?? "";
  const digits = cleaned.replace(/\D/g, "").slice(0, 2);
  return combineDrawingNumber(letter, digits);
}

function replaceDrawingLetter(drawingNumber: string, letter: string) {
  const digits = getDrawingDigits(drawingNumber);
  if (!digits) {
    return "";
  }

  return combineDrawingNumber(letter, digits);
}

const PHASE_ORDER = ["PK", "PF", "PB", "PT", "PW", "PZ", "DP"];
const LEVEL_ORDER = ["XX", "P0", "P1", "P2", "P3", "D0", "B1", "B2", "M0", "M1"];
const LEVEL_OPTION_OVERRIDES: CodeOption[] = [
  { code: "P3", label: "P3 - Piętro 3" },
];

function getSortedOptions(options: CodeOption[]) {
  return [...options].sort((left, right) =>
    getOptionLabel(options, left.code).localeCompare(getOptionLabel(options, right.code), "pl", {
      numeric: true,
      sensitivity: "base",
    }),
  );
}

function getOrderedPhaseOptions(options: CodeOption[]) {
  const phaseIndex = new Map(PHASE_ORDER.map((code, index) => [code, index]));

  return [...options].sort((left, right) => {
    const leftIndex = phaseIndex.get(left.code) ?? Number.POSITIVE_INFINITY;
    const rightIndex = phaseIndex.get(right.code) ?? Number.POSITIVE_INFINITY;

    if (leftIndex !== rightIndex) {
      return leftIndex - rightIndex;
    }

    return getOptionLabel(options, left.code).localeCompare(getOptionLabel(options, right.code), "pl", {
      numeric: true,
      sensitivity: "base",
    });
  });
}

function addMissingOptions(options: CodeOption[], additions: CodeOption[]) {
  const existingCodes = new Set(options.map((option) => option.code));
  return [...options, ...additions.filter((option) => !existingCodes.has(option.code))];
}

function getOrderedLevelOptions(options: CodeOption[]) {
  const optionsWithOverrides = addMissingOptions(options, LEVEL_OPTION_OVERRIDES);
  const levelIndex = new Map(LEVEL_ORDER.map((code, index) => [code, index]));

  return [...optionsWithOverrides].sort((left, right) => {
    const leftIndex = levelIndex.get(left.code) ?? Number.POSITIVE_INFINITY;
    const rightIndex = levelIndex.get(right.code) ?? Number.POSITIVE_INFINITY;

    if (leftIndex !== rightIndex) {
      return leftIndex - rightIndex;
    }

    return getOptionLabel(optionsWithOverrides, left.code).localeCompare(getOptionLabel(optionsWithOverrides, right.code), "pl", {
      numeric: true,
      sensitivity: "base",
    });
  });
}

function getSortedOptionsWithFirstCode(options: CodeOption[], firstCode: string) {
  return getSortedOptions(options).sort((left, right) => {
    if (left.code === firstCode) {
      return -1;
    }

    if (right.code === firstCode) {
      return 1;
    }

    return 0;
  });
}

function TextField({
  label,
  value,
  placeholder,
  onChange,
  onBlur,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value.toUpperCase())}
        onBlur={onBlur}
      />
    </label>
  );
}

export function App() {
  const [projects, setProjects] = useState<SessionProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState("");
  const [outputRoot, setOutputRoot] = useState("");
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"error" | "success" | "muted">("muted");
  const [loading, setLoading] = useState(false);
  const [activeStep, setActiveStep] = useState<WizardStepId>("project");
  const [handledStepIds, setHandledStepIds] = useState<WizardStepId[]>([]);
  const [sessionRestored, setSessionRestored] = useState(false);
  const [activeRowIdsByProject, setActiveRowIdsByProject] = useState<Record<string, string[]>>({});
  const sessionRef = useRef<AppSession>(buildSession([], "", ""));

  const activeProject = projects.find((project) => project.id === activeProjectId) ?? projects[0] ?? null;
  const activeProjects = useMemo(() => (activeProject ? [activeProject] : []), [activeProject]);
  const selectedRows = useMemo(
    () => getSelectedRows(activeProjects, activeRowIdsByProject),
    [activeProjects, activeRowIdsByProject],
  );
  const selectedValidRows = selectedRows.filter((item) => !item.validationMessage);
  const duplicateMessages = useMemo(
    () => getBatchDuplicateMessages(activeProjects, activeRowIdsByProject),
    [activeProjects, activeRowIdsByProject],
  );
  const sheetNumberDuplicateMessages = useMemo(
    () => getSheetNumberDuplicateMessages(activeProjects, activeRowIdsByProject),
    [activeProjects, activeRowIdsByProject],
  );
  const selectedCount = selectedRows.length;
  const wizardSteps = useMemo(() => getWizardSteps(activeProject), [activeProject]);
  const activeStepIndex = Math.max(
    0,
    wizardSteps.findIndex((step) => step.id === activeStep),
  );
  const isFirstStep = activeStepIndex === 0;
  const isLastStep = activeStepIndex === wizardSteps.length - 1;

  useEffect(() => {
    sessionRef.current = buildSession(projects, activeProjectId, outputRoot);
  }, [activeProjectId, outputRoot, projects]);

  useEffect(() => {
    let cancelled = false;

    void externalNamingApi.loadSession().then((loadedSession) => {
      if (cancelled) {
        return;
      }

      const session = sanitizeLoadedSession(loadedSession);
      if (!session || session.projects.length === 0) {
        return;
      }

      setProjects(session.projects);
      setActiveProjectId(session.activeProjectId || session.projects[0]?.id || "");
      setOutputRoot(session.outputRoot);
      setSessionRestored(true);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return externalNamingApi.onSaveSessionBeforeClose(async () => externalNamingApi.saveSession(sessionRef.current));
  }, []);

  useEffect(() => {
    if (wizardSteps.some((step) => step.id === activeStep)) {
      return;
    }

    setActiveStep(activeProject ? "discipline" : "project");
  }, [activeProject, activeStep, wizardSteps]);

  function showMessage(nextMessage: string, tone: "error" | "success" | "muted" = "muted") {
    setMessage(nextMessage);
    setMessageTone(tone);
  }

  function updateProject(projectId: string, updater: (project: SessionProject) => SessionProject) {
    setProjects((current) =>
      current.map((project) => (project.id === projectId ? updater(project) : project)),
    );
  }

  function markStepHandled(stepId: WizardStepId) {
    setHandledStepIds((current) => (current.includes(stepId) ? current : [...current, stepId]));
  }

  async function importProfile() {
    setLoading(true);
    try {
      const profile = await externalNamingApi.importProjectProfile();
      if (!profile) {
        return;
      }

      setProjects((current) => {
        const existing = current.find((project) => project.profile.projectNumber === profile.projectNumber);
        if (!existing) {
          const nextProject = createProjectFromProfile(profile);
          setActiveProjectId(nextProject.id);
          setActiveStep("discipline");
          markStepHandled("project");
          setSessionRestored(false);
          showMessage(`Dodano profil projektu ${getProjectTitle(profile)}.`, "success");
          return [...current, nextProject];
        }

        const defaults = mergeDefaults(profile, existing.defaults);
        const rows = existing.rows.map((row) => ({
          ...row,
          building: profile.namingStandardVersion === 4 ? row.building || defaults.building || "A" : "",
        }));

        setActiveProjectId(existing.id);
        setActiveStep("discipline");
        markStepHandled("project");
        setSessionRestored(false);
        showMessage(`Zaktualizowano profil projektu ${getProjectTitle(profile)}.`, "success");
        return current.map((project) =>
          project.id === existing.id
            ? {
                ...project,
                profile,
                defaults,
                rows,
              }
            : project,
        );
      });
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Nie udało się zaimportować profilu.", "error");
    } finally {
      setLoading(false);
    }
  }

  async function chooseWorkingFolder(project: SessionProject) {
    const folderPath = await externalNamingApi.chooseDirectory("Wybierz folder roboczy projektu");
    if (!folderPath) {
      return;
    }

    await refreshProjectFiles(project.id, folderPath);
    markStepHandled("folder");
  }

  async function refreshProjectFiles(projectId: string, folderPath?: string) {
    const project = projects.find((item) => item.id === projectId);
    if (!project) {
      return;
    }

    const targetFolder = folderPath ?? project.workingFolder;
    if (!targetFolder) {
      showMessage("Najpierw wybierz folder roboczy projektu.", "error");
      return;
    }

    setLoading(true);
    try {
      const result = await externalNamingApi.listWorkspaceFiles(targetFolder);
      const previousRowIds = new Set(project.rows.map((row) => row.id));
      const previousSelectedIds = new Set(project.selectedFileIds);
      const rows = buildRowsFromFiles(result.files, project.rows, project.defaults, project.profile);
      const availableIds = new Set(rows.map((row) => row.id));
      const nextSelectedIds = rows
        .filter((row) => previousSelectedIds.has(row.id) || !previousRowIds.has(row.id))
        .map((row) => row.id)
        .filter((rowId) => availableIds.has(rowId));

      updateProject(projectId, (current) => ({
        ...current,
        workingFolder: targetFolder,
        rows,
        selectedFileIds: project.rows.length === 0 ? rows.map((row) => row.id) : nextSelectedIds,
        skippedOversized: result.skippedOversized,
        skippedUnreadable: result.skippedUnreadable,
      }));

      showMessage(`Wczytano ${rows.length} plików z folderu roboczego.`, "success");
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Nie udało się odświeżyć folderu.", "error");
    } finally {
      setLoading(false);
    }
  }

  function updateDefaults(project: SessionProject, patch: Partial<ProjectDefaults>) {
    const nextDefaults = { ...project.defaults, ...patch };
    const disciplinePrefix = patch.discipline?.trim().toUpperCase()[0] ?? "";
    updateProject(project.id, (current) => ({
      ...current,
      defaults: nextDefaults,
      rows: disciplinePrefix
        ? current.rows.map((row) => ({
            ...row,
            discipline: patch.discipline ?? row.discipline,
            drawingNumber: replaceDrawingLetter(row.drawingNumber, disciplinePrefix),
          }))
        : current.rows,
    }));
  }

  function updateRow(project: SessionProject, rowId: string, patch: Partial<FileNamingRow>) {
    updateProject(project.id, (current) => ({
      ...current,
      rows: current.rows.map((row) => (row.id === rowId ? { ...row, ...patch } : row)),
    }));
  }

  function setProjectActiveRows(projectId: string, rowIds: string[]) {
    setActiveRowIdsByProject((current) => {
      const previous = current[projectId] ?? [];
      if (previous.length === rowIds.length && previous.every((rowId, index) => rowId === rowIds[index])) {
        return current;
      }

      return {
        ...current,
        [projectId]: rowIds,
      };
    });
  }

  function setProjectSelection(project: SessionProject, selectedFileIds: string[]) {
    updateProject(project.id, (current) => ({
      ...current,
      selectedFileIds,
    }));
  }

  function updateDrawingNumber(project: SessionProject, rowId: string, drawingNumber: string) {
    updateProject(project.id, (current) => ({
      ...current,
      rows: current.rows.map((row) =>
        row.id === rowId ? { ...row, drawingNumber } : row,
      ),
    }));
  }

  function renumberProjectRows(project: SessionProject, rowNumbers: Record<string, string>) {
    updateProject(project.id, (current) => ({
      ...current,
      rows: current.rows.map((row) =>
        rowNumbers[row.id] ? { ...row, drawingNumber: rowNumbers[row.id] } : row,
      ),
    }));
  }

  async function chooseOutputRoot() {
    const folderPath = await externalNamingApi.chooseDirectory("Wybierz folder docelowy");
    if (folderPath) {
      setOutputRoot(folderPath);
      markStepHandled("export");
    }
  }

  async function exportSelectedFiles() {
    if (selectedCount === 0) {
      showMessage("Zaznacz pliki do eksportu.", "error");
      return;
    }

    const invalidRows = selectedRows.filter((item) => item.validationMessage);
    if (invalidRows.length > 0) {
      showMessage(`Nie można eksportować. Popraw ${invalidRows.length} zaznaczonych plików.`, "error");
      return;
    }

    if (duplicateMessages.length > 0) {
      showMessage(`Nie można eksportować. Zduplikowane nazwy: ${duplicateMessages.slice(0, 3).join("; ")}`, "error");
      return;
    }

    if (sheetNumberDuplicateMessages.length > 0) {
      showMessage(`Nie można eksportować. ${SHEET_NUMBER_DUPLICATE_MESSAGE}.`, "error");
      return;
    }

    let targetRoot = outputRoot;
    if (!targetRoot) {
      const selectedFolder = await externalNamingApi.chooseDirectory("Wybierz folder docelowy");
      if (!selectedFolder) {
        return;
      }

      targetRoot = selectedFolder;
      setOutputRoot(selectedFolder);
      markStepHandled("export");
    }

    const exportItems = buildExportItems(activeProjects, activeRowIdsByProject);
    setLoading(true);

    try {
      const existingTargets = await externalNamingApi.checkExportTargets(targetRoot, exportItems);
      const overwriteExisting =
        existingTargets.length > 0
          ? window.confirm(
              `W folderze wynikowym istnieje już ${existingTargets.length} plików, które zostaną nadpisane. Kontynuować?`,
            )
          : false;

      if (existingTargets.length > 0 && !overwriteExisting) {
        showMessage("Eksport przerwany. Istniejące pliki nie zostały nadpisane.", "muted");
        return;
      }

      const result = await externalNamingApi.exportFiles(targetRoot, exportItems, overwriteExisting);
      showMessage(`Skopiowano ${result.copiedCount} plików do folderu wynikowego.`, "success");
    } catch (error) {
      showMessage(error instanceof Error ? error.message : "Nie udało się wyeksportować plików.", "error");
    } finally {
      setLoading(false);
    }
  }

  async function saveSessionNow() {
    await externalNamingApi.saveSession(buildSession(projects, activeProjectId, outputRoot));
    showMessage("Sesja została zapisana.", "success");
  }

  async function clearSessionNow() {
    if (!window.confirm("Wyczyścić dane robocze sesji? Zaimportowane projekty zostaną na liście.")) {
      return;
    }

    const clearedProjects = projects.map((project) => createProjectFromProfile(project.profile));
    const nextActiveProjectId = clearedProjects.find((project) => project.id === activeProjectId)?.id ?? clearedProjects[0]?.id ?? "";
    await externalNamingApi.saveSession(buildSession(clearedProjects, nextActiveProjectId, ""));
    setProjects(clearedProjects);
    setActiveProjectId(nextActiveProjectId);
    setOutputRoot("");
    setActiveRowIdsByProject({});
    setActiveStep("project");
    setHandledStepIds([]);
    setSessionRestored(false);
    showMessage("Dane robocze sesji zostały wyczyszczone. Projekty zostały zachowane.", "muted");
  }

  function goToPreviousStep() {
    const previousStep = wizardSteps[activeStepIndex - 1];
    if (previousStep) {
      setActiveStep(previousStep.id);
    }
  }

  function goToNextStep() {
    const nextStep = wizardSteps[activeStepIndex + 1];
    if (nextStep) {
      setActiveStep(nextStep.id);
    }
  }

  function selectProject(projectId: string) {
    setActiveProjectId(projectId);
    markStepHandled("project");
  }

  function chooseDefaultValue(project: SessionProject, field: keyof ProjectDefaults, value: string) {
    updateDefaults(project, {
      [field]: value === MANUAL_CHOICE_VALUE ? "" : value,
    });

    const fieldStepMap: Partial<Record<keyof ProjectDefaults, WizardStepId>> = {
      building: "building",
      discipline: "discipline",
      phase: "phase",
      revision: "revision",
      status: "status",
    };
    const stepId = fieldStepMap[field];
    if (stepId) {
      markStepHandled(stepId);
    }
  }

  function isNextDisabled() {
    if (activeStep === "project") {
      return !activeProject;
    }

    if (activeStep === "folder") {
      return !activeProject?.workingFolder || activeProject.rows.length === 0 || loading;
    }

    return false;
  }

  return (
    <div className="app-shell wizard-app">
      <header className="top-bar wizard-top-bar">
        <div>
          <h1>Plikonazywacz</h1>
          {activeProject ? <p>{getProjectTitle(activeProject.profile)}</p> : null}
        </div>
        <div className="top-actions">
          <button type="button" className="secondary-button" onClick={() => setActiveStep("project")}>
            Zmień projekt
          </button>
          <button type="button" className="secondary-button" onClick={saveSessionNow} disabled={projects.length === 0}>
            Zapisz sesję
          </button>
          <button type="button" className="ghost-button" onClick={clearSessionNow} disabled={projects.length === 0}>
            Wyczyść
          </button>
        </div>
      </header>

      {message ? <div className={`banner ${messageTone}`}>{message}</div> : null}

      <main className="wizard-layout">
        <WizardProgress
          steps={wizardSteps}
          activeStepIndex={activeStepIndex}
          handledStepIds={new Set(handledStepIds)}
          outputRoot={outputRoot}
          project={activeProject}
          sessionRestored={sessionRestored}
          onStepSelect={(stepId) => setActiveStep(stepId)}
        />

        <section className="wizard-screen">
          <WizardStepContent
            activeStep={activeStep}
            duplicateMessages={duplicateMessages}
            loading={loading}
            outputRoot={outputRoot}
            projects={projects}
            project={activeProject}
            selectedValidCount={selectedValidRows.length}
            sheetNumberDuplicateMessages={sheetNumberDuplicateMessages}
            totalSelectedCount={selectedCount}
            onActiveRowsChange={setProjectActiveRows}
            onChooseDefaultValue={chooseDefaultValue}
            onChooseOutputRoot={chooseOutputRoot}
            onChooseWorkingFolder={chooseWorkingFolder}
            onDrawingNumberChange={updateDrawingNumber}
            onExport={exportSelectedFiles}
            onImportProfile={importProfile}
            onRefresh={refreshProjectFiles}
            onRenumberRows={renumberProjectRows}
            onRowChange={updateRow}
            onSelectProject={selectProject}
            onSelectionChange={setProjectSelection}
          />
        </section>

        <div className="wizard-footer">
          <button type="button" className="secondary-button" onClick={goToPreviousStep} disabled={isFirstStep}>
            Wstecz
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={goToNextStep}
            disabled={isLastStep || isNextDisabled()}
          >
            Dalej
          </button>
        </div>
      </main>
    </div>
  );
}

function WizardProgress({
  steps,
  activeStepIndex,
  handledStepIds,
  outputRoot,
  project,
  sessionRestored,
  onStepSelect,
}: {
  steps: WizardStep[];
  activeStepIndex: number;
  handledStepIds: Set<WizardStepId>;
  outputRoot: string;
  project: SessionProject | null;
  sessionRestored: boolean;
  onStepSelect: (stepId: WizardStepId) => void;
}) {
  return (
    <nav className="wizard-progress" aria-label="Postęp kreatora">
      {steps.map((step, index) => {
        const status = getStepStatus({
          activeStepIndex,
          handledStepIds,
          index,
          outputRoot,
          project,
          sessionRestored,
          stepId: step.id,
        });

        return (
          <button
            key={step.id}
            type="button"
            className={`wizard-progress-step ${status === "pending" ? "" : status}`}
            onClick={() => onStepSelect(step.id)}
            aria-current={index === activeStepIndex ? "step" : undefined}
          >
            <span>{index + 1}</span>
            <strong>{step.label}</strong>
          </button>
        );
      })}
    </nav>
  );
}

function WizardStepContent({
  activeStep,
  duplicateMessages,
  loading,
  outputRoot,
  projects,
  project,
  selectedValidCount,
  sheetNumberDuplicateMessages,
  totalSelectedCount,
  onActiveRowsChange,
  onChooseDefaultValue,
  onChooseOutputRoot,
  onChooseWorkingFolder,
  onDrawingNumberChange,
  onExport,
  onImportProfile,
  onRefresh,
  onRenumberRows,
  onRowChange,
  onSelectProject,
  onSelectionChange,
}: {
  activeStep: WizardStepId;
  duplicateMessages: string[];
  loading: boolean;
  outputRoot: string;
  projects: SessionProject[];
  project: SessionProject | null;
  selectedValidCount: number;
  sheetNumberDuplicateMessages: string[];
  totalSelectedCount: number;
  onActiveRowsChange: (projectId: string, rowIds: string[]) => void;
  onChooseDefaultValue: (project: SessionProject, field: keyof ProjectDefaults, value: string) => void;
  onChooseOutputRoot: () => void;
  onChooseWorkingFolder: (project: SessionProject) => void;
  onDrawingNumberChange: (project: SessionProject, rowId: string, drawingNumber: string) => void;
  onExport: () => void;
  onImportProfile: () => void;
  onRefresh: (projectId: string) => void;
  onRenumberRows: (project: SessionProject, rowNumbers: Record<string, string>) => void;
  onRowChange: (project: SessionProject, rowId: string, patch: Partial<FileNamingRow>) => void;
  onSelectProject: (projectId: string) => void;
  onSelectionChange: (project: SessionProject, selectedFileIds: string[]) => void;
}) {
  if (activeStep === "project") {
    return (
      <ProjectSelectionStep
        loading={loading}
        projects={projects}
        selectedProjectId={project?.id ?? ""}
        onImportProfile={onImportProfile}
        onSelectProject={onSelectProject}
      />
    );
  }

  if (!project) {
    return (
      <div className="empty-state">
        <h2>Brak projektu</h2>
        <p>Wróć do pierwszego kroku i wybierz projekt.</p>
      </div>
    );
  }

  if (activeStep === "discipline") {
    return (
      <OptionWizardStep
        title="Wybierz branżę"
        description="Branża ustawi prefiks numerów rysunków i wartość wspólną dla nowych plików."
        field="discipline"
        options={getSortedOptionsWithFirstCode(project.profile.allowedValues.disciplines, "XX")}
        project={project}
        onChoose={onChooseDefaultValue}
      />
    );
  }

  if (activeStep === "phase") {
    return (
      <OptionWizardStep
        title="Wybierz fazę"
        description="Faza jest wspólna dla nazw tworzonych w tej paczce, chyba że wybierzesz uzupełnienie ręczne."
        field="phase"
        options={getOrderedPhaseOptions(project.profile.allowedValues.phases)}
        project={project}
        onChoose={onChooseDefaultValue}
      />
    );
  }

  if (activeStep === "building") {
    return (
      <OptionWizardStep
        title="Wybierz budynek"
        description="Ten krok występuje tylko dla standardu v4. Wybierz jeden budynek albo zostaw do korekty w tabeli."
        field="building"
        options={getSortedOptions(project.profile.allowedValues.buildings)}
        project={project}
        onChoose={onChooseDefaultValue}
      />
    );
  }

  if (activeStep === "revision") {
    return <RevisionWizardStep project={project} onChoose={onChooseDefaultValue} />;
  }

  if (activeStep === "status") {
    return (
      <OptionWizardStep
        title="Wybierz status"
        description="Status trafi do nowych plików jako wartość wspólna, jeśli nie wybierzesz uzupełnienia ręcznego."
        field="status"
        options={getSortedOptions(project.profile.allowedValues.statuses)}
        project={project}
        onChoose={onChooseDefaultValue}
      />
    );
  }

  if (activeStep === "folder") {
    return (
      <FolderWizardStep
        loading={loading}
        project={project}
        onChooseWorkingFolder={onChooseWorkingFolder}
        onRefresh={onRefresh}
      />
    );
  }

  if (activeStep === "export") {
    return (
      <ExportWizardStep
        outputRoot={outputRoot}
        project={project}
        onChooseOutputRoot={onChooseOutputRoot}
      />
    );
  }

  return (
    <ProjectWorkspace
      duplicateMessages={duplicateMessages}
      loading={loading}
      outputRoot={outputRoot}
      project={project}
      sheetNumberDuplicateMessages={sheetNumberDuplicateMessages}
      selectedValidCount={selectedValidCount}
      totalSelectedCount={totalSelectedCount}
      onActiveRowsChange={onActiveRowsChange}
      onDrawingNumberChange={onDrawingNumberChange}
      onExport={onExport}
      onRenumberRows={onRenumberRows}
      onRowChange={onRowChange}
      onSelectionChange={onSelectionChange}
    />
  );
}

function ProjectSelectionStep({
  loading,
  projects,
  selectedProjectId,
  onImportProfile,
  onSelectProject,
}: {
  loading: boolean;
  projects: SessionProject[];
  selectedProjectId: string;
  onImportProfile: () => void;
  onSelectProject: (projectId: string) => void;
}) {
  return (
    <div className="wizard-step-card">
      <div className="wizard-step-heading">
        <p className="eyebrow">Krok 1</p>
        <h2>Wybierz projekt</h2>
        <p>Wybierz projekt z listy albo dodaj profil JSON otrzymany od Ekoinbud.</p>
      </div>

      <div className="project-choice-grid">
        {projects.map((project) => (
          <button
            key={project.id}
            type="button"
            className={`project-choice-card ${project.id === selectedProjectId ? "active" : ""}`}
            onClick={() => onSelectProject(project.id)}
          >
            <strong>{project.profile.projectNumber}</strong>
            <span>{project.profile.projectName}</span>
            <small>Standard v{project.profile.namingStandardVersion}</small>
          </button>
        ))}

        <button type="button" className="project-choice-card import-card" onClick={onImportProfile} disabled={loading}>
          <strong>Dodaj projekt</strong>
          <span>Importuj profil JSON</span>
          <small>{loading ? "Importowanie..." : "Plik profilu projektu"}</small>
        </button>
      </div>

      {projects.length === 0 ? (
        <div className="empty-box">Nie ma jeszcze żadnego profilu projektu. Dodaj profil JSON, żeby rozpocząć.</div>
      ) : null}
    </div>
  );
}

function OptionWizardStep({
  title,
  description,
  field,
  options,
  project,
  onChoose,
}: {
  title: string;
  description: string;
  field: keyof ProjectDefaults;
  options: CodeOption[];
  project: SessionProject;
  onChoose: (project: SessionProject, field: keyof ProjectDefaults, value: string) => void;
}) {
  const selectedValue = project.defaults[field];

  return (
    <div className="wizard-step-card">
      <div className="wizard-step-heading">
        <p className="eyebrow">Projekt {project.profile.projectNumber}</p>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>

      <div className="choice-grid">
        {options.map((option) => (
          <button
            key={option.code}
            type="button"
            className={`choice-card ${selectedValue === option.code ? "active" : ""}`}
            onClick={() => onChoose(project, field, option.code)}
          >
            <strong>{option.code}</strong>
            <span>{getOptionLabel(options, option.code)}</span>
          </button>
        ))}
        <button
          type="button"
          className={`choice-card manual-choice ${!selectedValue ? "active" : ""}`}
          onClick={() => onChoose(project, field, MANUAL_CHOICE_VALUE)}
        >
          <strong>Wybiorę ręcznie</strong>
          <span>Nie ustawiaj wartości wspólnej dla plików.</span>
        </button>
      </div>
    </div>
  );
}

function RevisionWizardStep({
  project,
  onChoose,
}: {
  project: SessionProject;
  onChoose: (project: SessionProject, field: keyof ProjectDefaults, value: string) => void;
}) {
  return (
    <div className="wizard-step-card">
      <div className="wizard-step-heading">
        <p className="eyebrow">Projekt {project.profile.projectNumber}</p>
        <h2>Wybierz rewizję</h2>
        <p>Wpisz wspólną rewizję dla nowych plików albo zostaw ją do uzupełnienia ręcznego.</p>
      </div>

      <div className="revision-step-grid">
        <TextField
          label="Rewizja"
          value={project.defaults.revision}
          placeholder="R00"
          onChange={(revision) => onChoose(project, "revision", revision)}
          onBlur={() => onChoose(project, "revision", normalizeRevision(project.defaults.revision))}
        />
        <button
          type="button"
          className={`choice-card manual-choice ${!project.defaults.revision ? "active" : ""}`}
          onClick={() => onChoose(project, "revision", MANUAL_CHOICE_VALUE)}
        >
          <strong>Wybiorę ręcznie</strong>
          <span>Rewizja zostanie uzupełniona w tabeli korekt.</span>
        </button>
      </div>
    </div>
  );
}

function FolderWizardStep({
  loading,
  project,
  onChooseWorkingFolder,
  onRefresh,
}: {
  loading: boolean;
  project: SessionProject;
  onChooseWorkingFolder: (project: SessionProject) => void;
  onRefresh: (projectId: string) => void;
}) {
  return (
    <div className="wizard-step-card">
      <div className="wizard-step-heading">
        <p className="eyebrow">Projekt {project.profile.projectNumber}</p>
        <h2>Wybierz folder roboczy</h2>
        <p>Plikonazywacz wczyta pliki z wybranego folderu i przygotuje je do korekty nazw.</p>
      </div>

      <div className="folder-step-panel">
        <div className="folder-path">{project.workingFolder || "Nie wybrano folderu roboczego"}</div>
        <button type="button" className="primary-button" onClick={() => onChooseWorkingFolder(project)} disabled={loading}>
          Wybierz folder
        </button>
        <button
          type="button"
          className="secondary-button"
          onClick={() => onRefresh(project.id)}
          disabled={!project.workingFolder || loading}
        >
          Odśwież
        </button>
      </div>

      <div className="wizard-summary-grid">
        <span>{project.rows.length} plików</span>
        <span>{project.skippedOversized} za dużych</span>
        <span>{project.skippedUnreadable} niedostępnych</span>
      </div>
    </div>
  );
}

function ExportWizardStep({
  outputRoot,
  project,
  onChooseOutputRoot,
}: {
  outputRoot: string;
  project: SessionProject;
  onChooseOutputRoot: () => void;
}) {
  return (
    <div className="wizard-step-card">
      <div className="wizard-step-heading">
        <p className="eyebrow">Projekt {project.profile.projectNumber}</p>
        <h2>Folder docelowy</h2>
        <p>Wskaż miejsce, do którego Plikonazywacz zapisze przygotowane pliki w ostatnim kroku.</p>
      </div>

      <div className="folder-step-panel">
        <div className="folder-path">{outputRoot || "Nie wybrano folderu docelowego"}</div>
        <button type="button" className="secondary-button" onClick={onChooseOutputRoot}>
          Folder docelowy
        </button>
      </div>

      <div className="wizard-summary-grid">
        <span>{project.rows.length} plików w projekcie</span>
        <span>{outputRoot ? "Folder docelowy wybrany" : "Folder można wskazać później"}</span>
      </div>
    </div>
  );
}

function ProjectWorkspace({
  duplicateMessages,
  loading,
  outputRoot,
  project,
  sheetNumberDuplicateMessages,
  selectedValidCount,
  totalSelectedCount,
  onExport,
  onActiveRowsChange,
  onDrawingNumberChange,
  onRenumberRows,
  onRowChange,
  onSelectionChange,
}: {
  duplicateMessages: string[];
  loading: boolean;
  outputRoot: string;
  project: SessionProject;
  sheetNumberDuplicateMessages: string[];
  selectedValidCount: number;
  totalSelectedCount: number;
  onExport: () => void;
  onActiveRowsChange: (projectId: string, rowIds: string[]) => void;
  onDrawingNumberChange: (project: SessionProject, rowId: string, drawingNumber: string) => void;
  onRenumberRows: (project: SessionProject, rowNumbers: Record<string, string>) => void;
  onRowChange: (project: SessionProject, rowId: string, patch: Partial<FileNamingRow>) => void;
  onSelectionChange: (project: SessionProject, selectedFileIds: string[]) => void;
}) {
  const profile = project.profile;
  const [activeFilter, setActiveFilter] = useState<ExtensionFilter | null>(null);
  const [sourceSortDirection, setSourceSortDirection] = useState<SourceSortDirection>(null);
  const [lastClickedRowId, setLastClickedRowId] = useState<string | null>(null);
  const defaultRenumberStart = `${project.defaults.discipline.trim().toUpperCase()[0] ?? "X"}01`;
  const [renumberMenuOpen, setRenumberMenuOpen] = useState(false);
  const [renumberDraft, setRenumberDraft] = useState(defaultRenumberStart);
  const selectedIds = useMemo(() => new Set(project.selectedFileIds), [project.selectedFileIds]);
  const orderedRows = useMemo(
    () => getOrderedRows(project.rows, activeFilter, sourceSortDirection),
    [activeFilter, project.rows, sourceSortDirection],
  );
  const orderedActiveRowIds = useMemo(() => orderedRows.map((row) => row.id), [orderedRows]);
  const activeSelectedRows = orderedRows.filter((row) => selectedIds.has(row.id));
  const duplicateRowIds = useMemo(
    () => getDuplicateTargetNameRowIds(project, orderedRows, selectedIds),
    [orderedRows, project, selectedIds],
  );
  const sheetNumberDuplicateRowIds = useMemo(
    () => getSheetNumberDuplicateRowIds(project, orderedRows, selectedIds),
    [orderedRows, project, selectedIds],
  );
  const orderedPhases = useMemo(() => getOrderedPhaseOptions(profile.allowedValues.phases), [profile.allowedValues.phases]);
  const sortedDisciplines = useMemo(
    () => getSortedOptionsWithFirstCode(profile.allowedValues.disciplines, "XX"),
    [profile.allowedValues.disciplines],
  );
  const sortedDocumentTypes = useMemo(
    () => getSortedOptions(profile.allowedValues.documentTypes),
    [profile.allowedValues.documentTypes],
  );
  const sortedBuildings = useMemo(() => getSortedOptions(profile.allowedValues.buildings), [profile.allowedValues.buildings]);
  const sortedLevels = useMemo(() => getOrderedLevelOptions(profile.allowedValues.levels), [profile.allowedValues.levels]);
  const sortedStatuses = useMemo(() => getSortedOptions(profile.allowedValues.statuses), [profile.allowedValues.statuses]);
  const projectInvalidSelectedCount = orderedRows.filter(
    (row) => selectedIds.has(row.id) && validateRow(row, profile),
  ).length;

  useEffect(() => {
    onActiveRowsChange(project.id, orderedActiveRowIds);
  }, [onActiveRowsChange, orderedActiveRowIds, project.id]);

  useEffect(() => {
    setRenumberDraft(defaultRenumberStart);
  }, [defaultRenumberStart, project.id]);

  function commitSelection(selectedFileIds: string[]) {
    onSelectionChange(project, selectedFileIds);
  }

  function toggleFilter(filter: ExtensionFilter) {
    const nextFilter = activeFilter === filter ? null : filter;
    const nextOrderedActiveRowIds = getOrderedRows(project.rows, nextFilter, sourceSortDirection).map((row) => row.id);
    setActiveFilter(nextFilter);
    setLastClickedRowId(null);
    onActiveRowsChange(project.id, nextOrderedActiveRowIds);
  }

  function toggleSourceSort() {
    const nextSortDirection = sourceSortDirection === "asc" ? "desc" : "asc";
    const nextOrderedActiveRowIds = getOrderedRows(project.rows, activeFilter, nextSortDirection).map((row) => row.id);
    setSourceSortDirection(nextSortDirection);
    setLastClickedRowId(null);
    onActiveRowsChange(project.id, nextOrderedActiveRowIds);
  }

  function handleRowSelection(rowId: string, event: MouseEvent) {
    const visibleIds = orderedActiveRowIds;
    const nextSelected = new Set(project.selectedFileIds);

    if (event.shiftKey && lastClickedRowId && visibleIds.includes(lastClickedRowId)) {
      const start = visibleIds.indexOf(lastClickedRowId);
      const end = visibleIds.indexOf(rowId);
      for (const selectedRowId of visibleIds.slice(Math.min(start, end), Math.max(start, end) + 1)) {
        nextSelected.add(selectedRowId);
      }
    } else {
      if (nextSelected.has(rowId)) {
        nextSelected.delete(rowId);
      } else {
        nextSelected.add(rowId);
      }
    }

    setLastClickedRowId(rowId);
    commitSelection(Array.from(nextSelected));
  }

  function selectVisibleRows(selected: boolean) {
    const nextSelected = new Set(project.selectedFileIds);
    for (const rowId of orderedActiveRowIds) {
      if (selected) {
        nextSelected.add(rowId);
      } else {
        nextSelected.delete(rowId);
      }
    }

    commitSelection(Array.from(nextSelected));
  }

  function renumberSelectedRows() {
    if (activeSelectedRows.length === 0) {
      return;
    }

    const startValue = normalizeDrawingNumberInput(renumberDraft);
    if (!/^[A-Z]\d{2}$/.test(startValue)) {
      window.alert("Numer startowy musi mieć format litera + dwie cyfry, np. E01.");
      return;
    }

    const prefix = startValue[0];
    const startNumber = Number(startValue.slice(1));
    if (startNumber + activeSelectedRows.length - 1 > 99) {
      window.alert("Zakres numeracji przekracza 99.");
      return;
    }

    const nextNumbers: Record<string, string> = {};
    activeSelectedRows.forEach((row, index) => {
      nextNumbers[row.id] = `${prefix}${String(startNumber + index).padStart(2, "0")}`;
    });

    onRenumberRows(project, nextNumbers);
    setRenumberMenuOpen(false);
  }

  return (
    <>
      <div className="project-header">
        <div>
          <p className="eyebrow">Projekt {profile.namingStandardVersion === 4 ? "v4" : "v3"}</p>
          <h2>{getProjectTitle(profile)}</h2>
        </div>
        <div className="project-summary">
          <span>{project.rows.length} plików</span>
          <span>{activeSelectedRows.length} zaznaczonych w widoku</span>
          <span>{selectedValidCount}/{totalSelectedCount} gotowych</span>
        </div>
      </div>

      <section className="panel files-panel">
        <div className="panel-title">
          <span>Przygotowanie plików</span>
          <div className="panel-actions">
            <button type="button" className="ghost-button" onClick={() => selectVisibleRows(true)}>
              Zaznacz wszystkie
            </button>
            <button type="button" className="ghost-button" onClick={() => selectVisibleRows(false)}>
              Odznacz wszystkie
            </button>
            <button
              type="button"
              className="primary-button"
              onClick={onExport}
              disabled={
                loading ||
                totalSelectedCount === 0 ||
                projectInvalidSelectedCount > 0 ||
                duplicateMessages.length > 0 ||
                sheetNumberDuplicateMessages.length > 0
              }
            >
              Eksportuj zaznaczone
            </button>
          </div>
        </div>

        <div className="export-note">
          <span>
            Folder docelowy: {outputRoot || "zostanie wybrany przy eksporcie"} · Widoczne: {orderedRows.length}
          </span>
          <span>PDF trafi do `3. PDF`, pozostałe pliki do `2. EDT`.</span>
        </div>

        <div className="extension-filter-bar" aria-label="Filtr rozszerzeń plików">
          {EXTENSION_FILTERS.map((filter) => {
            const count = project.rows.filter((row) => rowMatchesExtensionFilter(row, filter.id)).length;
            const isActive = activeFilter === filter.id;

            return (
              <button
                key={filter.id}
                type="button"
                className={`extension-filter ${isActive ? "active" : ""}`}
                onClick={() => toggleFilter(filter.id)}
                title={`Pokaż ${filter.label}`}
                aria-pressed={isActive}
              >
                {filter.iconUrl ? <img src={filter.iconUrl} alt="" /> : <span className="extension-filter-other">?</span>}
                <span>{filter.label}</span>
                <small>{count}</small>
              </button>
            );
          })}
        </div>

        {project.rows.length === 0 ? (
          <div className="empty-state compact">
            <h3>Brak plików</h3>
            <p>Wybierz folder roboczy, aby wczytać pliki projektu.</p>
          </div>
        ) : orderedRows.length === 0 ? (
          <div className="empty-state compact">
            <h3>Brak plików w filtrze</h3>
            <p>Wyłącz filtr albo wybierz inne rozszerzenie.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="files-table">
              <thead>
                <tr>
                  <th>Eksport</th>
                  <th>
                    <button type="button" className="sort-header" onClick={toggleSourceSort}>
                      Plik źródłowy
                      <span>{sourceSortDirection === "asc" ? "▲" : sourceSortDirection === "desc" ? "▼" : ""}</span>
                    </button>
                  </th>
                  <th>Folder</th>
                  <th>Faza</th>
                  <th>Branża</th>
                  <th>Typ</th>
                  {profile.namingStandardVersion === 4 ? <th>Budynek</th> : null}
                  <th>Poziom</th>
                  <th className="number-header-cell">
                    <button
                      type="button"
                      className="renumber-header-button"
                      onClick={() => setRenumberMenuOpen((current) => !current)}
                      disabled={activeSelectedRows.length === 0}
                      title="Ponumeruj zaznaczone"
                    >
                      Numer
                    </button>
                    {renumberMenuOpen ? (
                      <div className="renumber-popover">
                        <label>
                          <span>Numeruj od</span>
                          <input
                            value={renumberDraft}
                            maxLength={3}
                            onChange={(event) => setRenumberDraft(normalizeDrawingNumberInput(event.target.value))}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                renumberSelectedRows();
                              }
                              if (event.key === "Escape") {
                                setRenumberMenuOpen(false);
                              }
                            }}
                          />
                        </label>
                        <button type="button" className="secondary-button" onClick={renumberSelectedRows}>
                          Ponumeruj
                        </button>
                      </div>
                    ) : null}
                  </th>
                  <th>Rewizja</th>
                  <th>Status</th>
                  <th>Nazwa wynikowa</th>
                </tr>
              </thead>
              <tbody>
                {orderedRows.map((row) => {
                  const targetName = buildTargetFileName(row, profile);
                  const validation = validateRow(row, profile);
                  const hasNumberError = validation.toLowerCase().includes("numer");
                  const selected = selectedIds.has(row.id);
                  const sheetDuplicateMessage = sheetNumberDuplicateRowIds.has(row.id)
                    ? SHEET_NUMBER_DUPLICATE_MESSAGE
                    : "";
                  const duplicateMessage = duplicateRowIds.has(row.id) ? "Zduplikowana nazwa wynikowa blokuje eksport." : "";
                  const blockingMessage = selected ? validation || sheetDuplicateMessage || duplicateMessage : "";

                  return (
                    <tr
                      key={row.id}
                      className={`${selected ? "selected-row" : "muted-row"} ${blockingMessage ? "blocking-row" : ""}`}
                      title={blockingMessage || undefined}
                      onClick={(event) => handleRowSelection(row.id, event)}
                    >
                      <td>
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => undefined}
                          onClick={(event) => {
                            event.stopPropagation();
                            handleRowSelection(row.id, event);
                          }}
                          aria-label={`Eksportuj ${row.fileName}`}
                        />
                      </td>
                      <td>
                        <div className="source-file" title={blockingMessage || undefined}>
                          <strong>{row.fileName}</strong>
                          <span>{row.relativePath}</span>
                          <small>{formatFileSize(row.sizeBytes)}</small>
                        </div>
                      </td>
                      <td>
                        <span className={`bucket-pill ${row.bucket.toLowerCase()}`}>{row.bucket === "PDF" ? "3. PDF" : "2. EDT"}</span>
                      </td>
                      <td>
                        <select
                          value={row.phase}
                          onClick={(event) => event.stopPropagation()}
                          onChange={(event) => onRowChange(project, row.id, { phase: event.target.value })}
                        >
                          <option value="">Wybierz</option>
                          {orderedPhases.map((option) => (
                            <option key={option.code} value={option.code}>
                              {getOptionLabel(profile.allowedValues.phases, option.code)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <select
                          value={row.discipline}
                          onClick={(event) => event.stopPropagation()}
                          onChange={(event) => {
                            const discipline = event.target.value;
                            const disciplinePrefix = discipline.trim().toUpperCase()[0] ?? "";
                            onRowChange(project, row.id, {
                              discipline,
                              drawingNumber: disciplinePrefix
                                ? replaceDrawingLetter(row.drawingNumber, disciplinePrefix)
                                : row.drawingNumber,
                            });
                          }}
                        >
                          <option value="">Wybierz</option>
                          {sortedDisciplines.map((option) => (
                            <option key={option.code} value={option.code}>
                              {getOptionLabel(profile.allowedValues.disciplines, option.code)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <select
                          value={row.documentType}
                          onClick={(event) => event.stopPropagation()}
                          onChange={(event) => onRowChange(project, row.id, { documentType: event.target.value })}
                        >
                          <option value="">Wybierz</option>
                          {sortedDocumentTypes.map((option) => (
                            <option key={option.code} value={option.code}>
                              {getOptionLabel(profile.allowedValues.documentTypes, option.code)}
                            </option>
                          ))}
                        </select>
                      </td>
                      {profile.namingStandardVersion === 4 ? (
                        <td>
                          <select
                            value={row.building}
                            onClick={(event) => event.stopPropagation()}
                            onChange={(event) => onRowChange(project, row.id, { building: event.target.value })}
                          >
                            <option value="">Wybierz</option>
                            {sortedBuildings.map((option) => (
                              <option key={option.code} value={option.code}>
                                {getOptionLabel(profile.allowedValues.buildings, option.code)}
                              </option>
                            ))}
                          </select>
                        </td>
                      ) : null}
                      <td>
                        <select
                          value={row.level}
                          onClick={(event) => event.stopPropagation()}
                          onChange={(event) => onRowChange(project, row.id, { level: event.target.value })}
                        >
                          <option value="">Wybierz</option>
                          {sortedLevels.map((option) => (
                            <option key={option.code} value={option.code}>
                              {getOptionLabel(profile.allowedValues.levels, option.code)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <div className="drawing-number-fields" onClick={(event) => event.stopPropagation()}>
                          <input
                            className={`letter-input ${hasNumberError ? "invalid-field" : ""}`}
                            value={getDrawingLetter(row.drawingNumber)}
                            maxLength={1}
                            aria-label={`Litera branży dla ${row.fileName}`}
                            onChange={(event) =>
                              onDrawingNumberChange(
                                project,
                                row.id,
                                combineDrawingNumber(event.target.value.toUpperCase(), getDrawingDigits(row.drawingNumber)),
                              )
                            }
                          />
                          <input
                            className={`digits-input ${hasNumberError ? "invalid-field" : ""}`}
                            value={getDrawingDigits(row.drawingNumber)}
                            inputMode="numeric"
                            maxLength={2}
                            aria-label={`Numer rysunku dla ${row.fileName}`}
                            onChange={(event) =>
                              onDrawingNumberChange(
                                project,
                                row.id,
                                combineDrawingNumber(getDrawingLetter(row.drawingNumber), event.target.value),
                              )
                            }
                          />
                        </div>
                      </td>
                      <td>
                        <input
                          className="short-input"
                          value={row.revision}
                          onClick={(event) => event.stopPropagation()}
                          onChange={(event) => onRowChange(project, row.id, { revision: event.target.value.toUpperCase() })}
                          onBlur={() => onRowChange(project, row.id, { revision: normalizeRevision(row.revision) })}
                        />
                      </td>
                      <td>
                        <select
                          value={row.status}
                          onClick={(event) => event.stopPropagation()}
                          onChange={(event) => onRowChange(project, row.id, { status: event.target.value })}
                        >
                          <option value="">Wybierz</option>
                          {sortedStatuses.map((option) => (
                            <option key={option.code} value={option.code}>
                              {getOptionLabel(profile.allowedValues.statuses, option.code)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <div className={`target-name ${validation ? "invalid" : ""}`} title={blockingMessage || undefined}>
                          <strong>{targetName || "Niekompletne dane"}</strong>
                          {validation ? <span>{validation}</span> : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
