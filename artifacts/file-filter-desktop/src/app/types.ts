export type AppView = "filter" | "naming" | "decoding" | "standard";

export type NamingStandardEntry = {
  label: string;
  active: boolean;
};

export type NamingStandardEditableSection = Record<string, NamingStandardEntry>;

export type NamingStandardRuntimeValues = {
  phases: Record<string, string>;
  disciplines: Record<string, string>;
  documentTypes: Record<string, string>;
  levels: Record<string, string>;
  revisions: Record<string, string>;
  statuses: Record<string, string>;
};

export type NamingStandardVersionKey = "v3" | "v4";
export type ProjectNamingStandardVersion = 3 | 4;

export type NamingStandardsData = {
  phases: NamingStandardEditableSection;
  disciplines: NamingStandardEditableSection;
  documentTypes: NamingStandardEditableSection;
  levels: NamingStandardEditableSection;
  revisions: Record<string, string>;
  statuses: NamingStandardEditableSection;
};

export type NamingStandardConfig = {
  path: string;
  backupsPath: string;
  lastReportPath: string;
  source: "bundled" | "userData" | "sharePoint";
  versionKey: NamingStandardVersionKey;
  versionLabel: string;
  activeRuntimeVersion: NamingStandardVersionKey;
  adminPasswordConfigured: boolean;
  sharedPath: string;
  syncMessage: string;
  values: NamingStandardsData;
  activeValues: NamingStandardRuntimeValues;
  allValues: NamingStandardRuntimeValues;
};

export type NamingStandardVersionSummary = {
  key: NamingStandardVersionKey;
  label: string;
};

export type NamingStandardVersionsResult = {
  activeRuntimeVersion: NamingStandardVersionKey;
  versions: NamingStandardVersionSummary[];
};

export type NamingStandardPasswordResult = {
  configured: boolean;
};

export type NamingStandardWorkbookExportResult = {
  saved: boolean;
  workbookPath: string | null;
};

export type NoticeTone = "error" | "muted" | "success";

export type DecodingTemplateSystemFieldKey =
  | "project"
  | "projectNumber"
  | "phase"
  | "discipline"
  | "type"
  | "level"
  | "number"
  | "revision"
  | "status";

export type DecodingTemplateField =
  | {
      id: string;
      kind: "system";
      key: DecodingTemplateSystemFieldKey;
    }
  | {
      id: string;
      kind: "custom";
      label: string;
      value: string;
    };

export type DecodingTemplateLegacyField =
  | "alias"
  | "project"
  | "projectNumber"
  | "phase"
  | "discipline"
  | "type"
  | "level"
  | "number"
  | "revision"
  | "status";

export type DecodingTemplate = {
  id: string;
  name: string;
  prefix: string;
  suffix: string;
  separator: string;
  fields: DecodingTemplateField[];
};

export type AppSettings = {
  projectsRoot: string;
  favoriteProjects: string[];
  compactMode: boolean;
  decodingTemplates: DecodingTemplate[];
};

export type ParsedSegments = {
  projectNumber: string | null;
  phase: string | null;
  disciplineCode: string | null;
  documentType: string | null;
  buildingCode?: string | null;
  level: string | null;
  drawingNumber: string | null;
  revision: string | null;
  status: string | null;
};

export type FileRecord = {
  id: string;
  fileName: string;
  absolutePath: string;
  folderPath: string;
  createdAt: string;
  modifiedAt: string;
  projectName: string;
  projectNumber: string;
  sourceKey: "EDT" | "PDF";
  sourceLabel: string;
  disciplineFolder: string;
  extension: string;
  extensionLabel: string;
  baseName: string;
  isValid: boolean;
  invalidReason: string | null;
  rawSegments: string[];
  parsedSegments: ParsedSegments | null;
};

export type DecodeSourceFile = {
  id: string;
  fileName: string;
  absolutePath: string;
  folderPath: string;
  extension: string;
  baseName: string;
  projectName?: string;
  projectNumber?: string;
};

export type DecodingDictionaryValues = {
  projects: Record<string, string>;
  phases: Record<string, string>;
  disciplines: Record<string, string>;
  documentTypes: Record<string, string>;
  levels: Record<string, string>;
  statuses: Record<string, string>;
};

export type DecodingDictionary = {
  path: string;
  values: DecodingDictionaryValues;
};

export type ScanResult = {
  projectName: string;
  projectPath: string;
  namingStandardVersion: ProjectNamingStandardVersion;
  scannedAt: string;
  totalFiles: number;
  validCount: number;
  invalidCount: number;
  missingFolders: string[];
  files: FileRecord[];
};

export type FilterGroup<TItem> = {
  key: string;
  label: string;
  getValue: (item: TItem) => string;
};

export type SortDirection = "asc" | "desc";

export type SortKey =
  | "fileName"
  | "humanLabel"
  | "isValid"
  | "createdAt"
  | "modifiedAt"
  | "phase"
  | "disciplineCode"
  | "documentType"
  | "buildingCode"
  | "level"
  | "drawingNumber"
  | "revision"
  | "status";

export type SortConfig = {
  key: SortKey;
  direction: SortDirection;
};

export type FilterColumnKey = SortKey;

export type DateFilterKey = "createdAt" | "modifiedAt";

export type DateFilterPreset = "today" | "week" | "month" | "custom";

export type DateFilterValue = {
  preset: DateFilterPreset;
  from: string;
  to: string;
};

export type FavoriteProjectCard = {
  projectName: string;
  number: string;
  label: string;
};

export type NamingFolderFile = {
  id: string;
  fileName: string;
  absolutePath: string;
  folderPath: string;
  relativePath: string;
  extension: string;
  baseName: string;
};

export type NamingFileRow = {
  id: string;
  sourcePath: string;
  fileName: string;
  relativePath: string;
  extension: string;
  documentType: string;
  level: string;
  drawingNumber: string;
  drawingNumberLocked: boolean;
  revision: string;
  status: string;
};

export type ResolvedSession = {
  projectNumber: string;
  phaseCode: string;
  disciplineCode: string;
};

export type ParsedStandardName = {
  projectNumber: string;
  phase: string;
  disciplineCode: string;
  documentType: string;
  buildingCode?: string;
  level: string;
  drawingNumber: string;
  revision: string;
  status: string;
};

export type RowValidation = {
  status: "copied" | "error" | "ok" | "warning";
  message: string;
  details: string[];
  warningMessage?: string;
};

export type EvaluatedRow = {
  row: NamingFileRow;
  targetFileName: string;
  targetPath: string;
  validation: RowValidation;
};

export type NamingOption = {
  code: string;
  label: string;
  searchTerms: string[];
};

export type PendingBulkApply = {
  changedField: "revision" | "status";
  nextRevision: string;
  nextStatus: string;
  previousRevision: string;
  previousStatus: string;
};

export type LastBulkOperation = {
  rows: NamingFileRow[];
  message: string;
};

export type ExtensionFilterGroup = "doc" | "dwg" | "pdf" | "xls";

export type NamingFilesResult = {
  files: NamingFolderFile[];
  ignoredCount: number;
  totalCount: number;
};

export type InvalidReportFile = {
  fileName: string;
  disciplineFolder: string;
};

export type FileCopyItem = {
  sourcePath: string;
  targetPath: string;
  overwriteExisting?: boolean;
};

export type ExportInvalidFilesReportResult = {
  saved: boolean;
  reportPath: string | null;
};

export type ProjectProfileExportResult = {
  saved: boolean;
  profilePath: string | null;
};

export type MissingHumanLabelsExportResult = {
  saved: boolean;
  reportPath: string | null;
  projectCount: number;
  missingFileCount: number;
};

export type ProjectProfileExportOptions = {
  buildingMode?: "single" | "multi";
  buildingCount?: number;
};

export type SearchAnalyticsResult = {
  saved: boolean;
  storage: "project" | "local";
};

export type SearchAnalyticsEvent = {
  kind: "search" | "open-file" | "show-in-folder" | "decode-selected" | "search-feedback" | "human-label-suggestion";
  timestamp?: string;
  projectName?: string;
  projectNumber?: string;
  namingStandardVersion?: ProjectNamingStandardVersion;
  query?: string;
  [key: string]: unknown;
};

export interface FileFilterApi {
  getSettings: () => Promise<AppSettings>;
  getNamingStandard: (versionKey?: NamingStandardVersionKey) => Promise<NamingStandardConfig>;
  listNamingStandardVersions: () => Promise<NamingStandardVersionsResult>;
  saveNamingStandard: (
    values: NamingStandardsData,
    versionKey?: NamingStandardVersionKey,
  ) => Promise<NamingStandardConfig>;
  publishNamingStandard: (
    values: NamingStandardsData,
    versionKey: NamingStandardVersionKey,
  ) => Promise<NamingStandardConfig>;
  setNamingStandardAdminPassword: (password: string) => Promise<NamingStandardPasswordResult>;
  verifyNamingStandardAdminPassword: (password: string) => Promise<NamingStandardPasswordResult>;
  changeNamingStandardAdminPassword: (
    currentPassword: string,
    nextPassword: string,
  ) => Promise<NamingStandardPasswordResult>;
  exportNamingStandardWorkbook: (
    versionKey: NamingStandardVersionKey,
  ) => Promise<NamingStandardWorkbookExportResult>;
  chooseProjectsRoot: () => Promise<AppSettings>;
  updateFavoriteProjects: (favoriteProjects: string[]) => Promise<AppSettings>;
  updateCompactMode: (compactMode: boolean) => Promise<AppSettings>;
  updateDecodingTemplates: (decodingTemplates: DecodingTemplate[]) => Promise<AppSettings>;
  listProjects: () => Promise<string[]>;
  scanProject: (projectName: string) => Promise<ScanResult>;
  exportInvalidFilesReport: (
    files: InvalidReportFile[],
  ) => Promise<ExportInvalidFilesReportResult>;
  logSearchAnalyticsEvent: (event: SearchAnalyticsEvent) => Promise<SearchAnalyticsResult>;
  exportProjectProfile: (
    projectName: string,
    options?: ProjectProfileExportOptions,
  ) => Promise<ProjectProfileExportResult>;
  exportMissingHumanLabelsWorkbook: () => Promise<MissingHumanLabelsExportResult>;
  getDecodingDictionary: () => Promise<DecodingDictionary>;
  chooseDirectory: (title: string) => Promise<string | null>;
  listNamingFiles: (folderPath: string) => Promise<NamingFilesResult>;
  copyNamingFiles: (items: FileCopyItem[]) => Promise<{ copiedCount: number }>;
  openFile: (targetPath: string) => Promise<void>;
  openFolder: (targetPath: string) => Promise<void>;
  openProjectFile: (targetPath: string) => Promise<void>;
  showProjectItemInFolder: (targetPath: string) => Promise<void>;
  getPathForDroppedFile: (file: File) => string;
}

declare global {
  interface Window {
    fileFilterApi: FileFilterApi;
  }
}
