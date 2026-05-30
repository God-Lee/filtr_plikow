import { useState } from "react";
import type { ProjectProfileExportOptions } from "../../app/types";
import { FilterControls } from "./components/FilterControls";
import { FiltersPanel } from "./components/FiltersPanel";
import { ResultsTable } from "./components/ResultsTable";
import { useFilterWorkspace } from "./useFilterWorkspace";

type FilterViewProps = {
  onDecodeSelected: () => void;
  workspace: ReturnType<typeof useFilterWorkspace>;
};

function getProfileBuildingCodes(options: ProjectProfileExportOptions) {
  if (options.buildingMode !== "multi") {
    return ["A", "X"];
  }

  return [
    ...Array.from("ABCDEFGHI").slice(0, options.buildingCount ?? 2),
    "X",
  ];
}

function ProjectProfileExportModal({ workspace }: { workspace: ReturnType<typeof useFilterWorkspace> }) {
  const [buildingMode, setBuildingMode] = useState<"single" | "multi">("single");
  const [buildingCount, setBuildingCount] = useState(2);
  const config = workspace.projectProfileConfigurator;

  if (!config) {
    return null;
  }

  const options: ProjectProfileExportOptions =
    config.namingStandardVersion === 4
      ? { buildingMode, buildingCount }
      : {};
  const buildingCodes = getProfileBuildingCodes(options);

  return (
    <div className="modal-backdrop" onMouseDown={workspace.handleCancelProjectProfileExport}>
      <section
        className="modal-card modal-card-wide project-profile-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-profile-modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h3 id="project-profile-modal-title">Profil JSON dla Plikonazywacza</h3>
        <div className="project-profile-summary">
          <div>
            <span>Projekt</span>
            <strong>{config.projectNumber}</strong>
          </div>
          <div>
            <span>Standard</span>
            <strong>v{config.namingStandardVersion}</strong>
          </div>
        </div>

        {config.namingStandardVersion === 4 ? (
          <div className="project-profile-building-panel">
            <div className="segmented-control project-profile-segmented">
              <button
                type="button"
                className={buildingMode === "single" ? "active" : ""}
                onClick={() => setBuildingMode("single")}
              >
                Jeden budynek
              </button>
              <button
                type="button"
                className={buildingMode === "multi" ? "active" : ""}
                onClick={() => setBuildingMode("multi")}
              >
                Wiele budynków
              </button>
            </div>

            {buildingMode === "multi" ? (
              <label className="field project-profile-count-field">
                <span>Liczba budynków</span>
                <input
                  type="number"
                  min={2}
                  max={9}
                  value={buildingCount}
                  onChange={(event) => {
                    const nextValue = Number(event.target.value);
                    if (Number.isInteger(nextValue)) {
                      setBuildingCount(Math.min(9, Math.max(2, nextValue)));
                    }
                  }}
                />
              </label>
            ) : null}

            <div className="project-profile-building-preview" aria-label="Budynki w profilu">
              {buildingCodes.map((code) => (
                <span key={code}>{code}</span>
              ))}
            </div>
          </div>
        ) : (
          <p className="project-profile-muted-copy">
            Standard v3 nie zawiera segmentu Budynek.
          </p>
        )}

        <div className="modal-actions">
          <button
            type="button"
            className="ghost-button"
            onClick={workspace.handleCancelProjectProfileExport}
            disabled={workspace.exportingProjectProfile}
          >
            Anuluj
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={() => void workspace.handleConfirmProjectProfileExport(options)}
            disabled={workspace.exportingProjectProfile}
          >
            {workspace.exportingProjectProfile ? "Eksportowanie..." : "Eksportuj JSON"}
          </button>
        </div>
      </section>
    </div>
  );
}

function HumanLabelSuggestionModal({ workspace }: { workspace: ReturnType<typeof useFilterWorkspace> }) {
  const suggestion = workspace.humanLabelSuggestion;

  if (!suggestion) {
    return null;
  }

  return (
    <div className="modal-backdrop" onMouseDown={workspace.handleCancelHumanLabelSuggestion}>
      <section
        className="modal-card human-label-suggestion-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="human-label-suggestion-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h3 id="human-label-suggestion-title">Propozycja opisu</h3>
        <p>{suggestion.file.fileName}</p>

        <label className="field">
          <span>Opis po ludzku</span>
          <input
            value={suggestion.suggestion}
            onChange={(event) => workspace.handleHumanLabelSuggestionChange(event.target.value)}
            placeholder="Np. Mapa - Architektura"
            autoFocus
          />
        </label>

        <label className="field">
          <span>Komentarz opcjonalny</span>
          <input
            value={suggestion.comment}
            onChange={(event) => workspace.handleHumanLabelSuggestionCommentChange(event.target.value)}
            placeholder="Dlaczego tak będzie czytelniej?"
          />
        </label>

        <div className="modal-actions">
          <button type="button" className="ghost-button" onClick={workspace.handleCancelHumanLabelSuggestion}>
            Anuluj
          </button>
          <button
            type="button"
            className="primary-button"
            onClick={workspace.handleConfirmHumanLabelSuggestion}
            disabled={!suggestion.suggestion.trim()}
          >
            Zapisz propozycję
          </button>
        </div>
      </section>
    </div>
  );
}

export function FilterView({ onDecodeSelected, workspace }: FilterViewProps) {
  const projectControls = (
    <FilterControls
      filteredProjects={workspace.filteredProjects}
      highlightedProjectIndex={workspace.highlightedProjectIndex}
      loadingProjects={workspace.loadingProjects}
      onFavoriteToggle={() => void workspace.handleFavoriteToggle()}
      onProjectQueryChange={workspace.setProjectQuery}
      onProjectSelect={(project) => void workspace.handleProjectSelect(project)}
      onSearchFeedback={workspace.handleSearchFeedback}
      onSearchQueryChange={workspace.setSearchQuery}
      projectOptionRefs={workspace.projectOptionRefs}
      projectPickerOpen={workspace.projectPickerOpen}
      projectPickerRef={workspace.projectPickerRef}
      projectQuery={workspace.projectQuery}
      projectsRoot={workspace.projectsRoot}
      searchQuery={workspace.searchQuery}
      selectedProject={workspace.selectedProject}
      selectedProjectIsFavorite={workspace.selectedProjectIsFavorite}
      setHighlightedProjectIndex={workspace.setHighlightedProjectIndex}
      setProjectPickerOpen={workspace.setProjectPickerOpen}
    />
  );

  return (
    <>
      {workspace.compactMode ? (
        <div className="compact-edge-actions">
          <button
            type="button"
            className="compact-edge-trigger compact-exit-trigger"
            onClick={() => void workspace.handleCompactModeToggle(false)}
          >
            <span>Tryb kompaktowy</span>
          </button>
          <div className="compact-sidebar-trigger" aria-hidden="true">
            <span>Filtry</span>
          </div>
        </div>
      ) : null}

      {workspace.errorMessage ? <div className="banner error">{workspace.errorMessage}</div> : null}
      {workspace.reportMessage ? (
        <div className={`banner ${workspace.reportMessageType}`}>{workspace.reportMessage}</div>
      ) : null}
      {!workspace.projectsRoot ? (
        <div className="banner warning">
          Przy pierwszym uruchomieniu wskaż folder <strong>ESP - Realizacje</strong>. Program zapamięta go na przyszłość.
        </div>
      ) : null}
      <ProjectProfileExportModal workspace={workspace} />
      <HumanLabelSuggestionModal workspace={workspace} />

      <main className="layout filter-workspace-layout">
        <div className="filter-sidebar-stack">
          {workspace.compactMode ? null : projectControls}

          <FiltersPanel
            activeFilterCount={workspace.activeFilterCount}
            clearFilters={workspace.clearFilters}
            expandedGroups={workspace.expandedGroups}
            filterOptions={workspace.filterOptions}
            filters={workspace.filters}
            invalidCount={workspace.filteredInvalidCount}
            invalidCountTooltip={workspace.invalidCountTooltip}
            setExpandedGroups={workspace.setExpandedGroups}
            showInvalidOnly={workspace.showInvalidOnly}
            totalFiles={workspace.sortedFiles.length}
            validCount={workspace.filteredValidCount}
            showValidOnly={workspace.showValidOnly}
            toggleFilter={workspace.toggleFilter}
            toggleInvalidOnly={workspace.toggleInvalidOnly}
            toggleValidOnly={workspace.toggleValidOnly}
            validCountTooltip={workspace.validCountTooltip}
            visibleFilterGroups={workspace.visibleFilterGroups}
          />
        </div>

        <ResultsTable
          compactMode={workspace.compactMode}
          dateFilters={workspace.dateFilters}
          humanLabelOverrides={workspace.humanLabelOverrides}
          onClearSelection={workspace.clearSelectedFiles}
          onDecodeSelected={onDecodeSelected}
          onHumanLabelSuggestion={workspace.handleHumanLabelSuggestion}
          onOpenFile={(file) => void workspace.handleOpenFile(file)}
          onRefreshProject={() => void workspace.handleRefreshCurrentProject()}
          onSearchQueryChange={workspace.setSearchQuery}
          onSetDateFilter={workspace.setDateFilter}
          onShowInFolder={(file) => void workspace.handleShowInFolder(file)}
          onToggleColumnVisibility={workspace.toggleColumnVisibility}
          onToggleCompactMode={(compactMode) => void workspace.handleCompactModeToggle(compactMode)}
          onToggleSelectedOnly={workspace.toggleSelectedOnly}
          resultsCountLabel={workspace.resultsCountLabel}
          searchQuery={workspace.searchQuery}
          scanResult={workspace.scanResult}
          scanning={workspace.scanning}
          selectedFileIds={workspace.selectedFileIds}
          selectedFilesCount={workspace.selectedFilesCount}
          showSelectedOnly={workspace.showSelectedOnly}
          sortedFiles={workspace.sortedFiles}
          sortConfig={workspace.sortConfig}
          toggleAllVisibleFiles={workspace.toggleAllVisibleFiles}
          toggleFileSelection={workspace.toggleFileSelection}
          toggleSort={workspace.toggleSort}
          visibleColumnKeys={workspace.visibleColumnKeys}
        />
      </main>
    </>
  );
}
