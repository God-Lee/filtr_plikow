import { fileFilterApi } from "../../app/api";
import { FilterControls } from "./components/FilterControls";
import { FiltersPanel } from "./components/FiltersPanel";
import { ResultsTable } from "./components/ResultsTable";
import { useFilterWorkspace } from "./useFilterWorkspace";

type FilterViewProps = {
  onDecodeSelected: () => void;
  workspace: ReturnType<typeof useFilterWorkspace>;
};

export function FilterView({ onDecodeSelected, workspace }: FilterViewProps) {
  const projectControls = (
    <FilterControls
      filteredProjects={workspace.filteredProjects}
      highlightedProjectIndex={workspace.highlightedProjectIndex}
      loadingProjects={workspace.loadingProjects}
      onFavoriteToggle={() => void workspace.handleFavoriteToggle()}
      onProjectQueryChange={workspace.setProjectQuery}
      onProjectSelect={(project) => void workspace.handleProjectSelect(project)}
      projectOptionRefs={workspace.projectOptionRefs}
      projectPickerOpen={workspace.projectPickerOpen}
      projectPickerRef={workspace.projectPickerRef}
      projectQuery={workspace.projectQuery}
      projectsRoot={workspace.projectsRoot}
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
            onSearchQueryChange={workspace.setSearchQuery}
            searchQuery={workspace.searchQuery}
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
          dateFilters={workspace.dateFilters}
          onClearSelection={workspace.clearSelectedFiles}
          onDecodeSelected={onDecodeSelected}
          onOpenFile={(targetPath) => void fileFilterApi.openProjectFile(targetPath)}
          onRefreshProject={() => void workspace.handleRefreshCurrentProject()}
          onSearchQueryChange={workspace.setSearchQuery}
          onSetDateFilter={workspace.setDateFilter}
          onShowInFolder={(targetPath) => void fileFilterApi.showProjectItemInFolder(targetPath)}
          onToggleColumnVisibility={workspace.toggleColumnVisibility}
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
