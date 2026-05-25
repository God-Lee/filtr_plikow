const { app, dialog } = require("electron");
const { execFile } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { promisify } = require("node:util");
const bundledNamingStandards = require("../../shared/naming-standards.json");

const execFileAsync = promisify(execFile);

const STANDARD_STORE_FILE_NAME = "znajdek-standards.json";
const STANDARD_SHAREPOINT_RELATIVE_PATH = path.join(
  "0. Foldery wzorcowe",
  "Standard nazewnictwa",
  STANDARD_STORE_FILE_NAME,
);
const STANDARD_VERSIONS = ["v3", "v4"];
const DEFAULT_RUNTIME_VERSION = "v4";
const DEFAULT_STANDARD_LABELS = {
  v3: "v3.1",
  v4: "v4.0",
};
const ADMIN_PASSWORD_ITERATIONS = 210000;
const ADMIN_PASSWORD_KEY_LENGTH = 32;
const ADMIN_PASSWORD_DIGEST = "sha256";

const SECTION_KEYS = [
  "phases",
  "disciplines",
  "documentTypes",
  "levels",
  "revisions",
  "statuses",
];

const EDITABLE_SECTION_KEYS = [
  "phases",
  "disciplines",
  "documentTypes",
  "levels",
  "statuses",
];

const SECTION_LABELS = {
  phases: "Faza",
  disciplines: "Branża",
  documentTypes: "Typ",
  levels: "Poziom",
  revisions: "Rewizja",
  statuses: "Status",
};

const CHANGE_SEGMENT_LABELS = {
  phases: "FAZA",
  disciplines: "BRANŻA",
  documentTypes: "TYP",
  levels: "POZIOM",
  revisions: "REWIZJA",
  statuses: "STATUS",
};

const CODE_PATTERNS = {
  phases: /^[A-Z0-9]{2,4}$/,
  disciplines: /^[A-Z0-9]{2,4}$/,
  documentTypes: /^[A-Z0-9]{2,4}$/,
  levels: /^[A-Z0-9]{2,4}$/,
  revisions: /^[A-Z0-9]{3,4}$/,
  statuses: /^[A-Z0-9]{2,4}$/,
};

function getNamingStandardPath() {
  return path.join(app.getPath("userData"), "naming-standard.json");
}

function getStandardStorePath() {
  return path.join(app.getPath("userData"), STANDARD_STORE_FILE_NAME);
}

function getSharedStandardStorePath(projectsRoot) {
  return projectsRoot ? path.join(projectsRoot, STANDARD_SHAREPOINT_RELATIVE_PATH) : "";
}

function getNamingStandardBackupsPath() {
  return path.join(app.getPath("userData"), "naming-standard-history");
}

function normalizeVersionKey(versionKey) {
  return STANDARD_VERSIONS.includes(versionKey) ? versionKey : DEFAULT_RUNTIME_VERSION;
}

function normalizeLabel(label) {
  return String(label ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeCode(code) {
  return String(code ?? "")
    .replace(/\s+/g, "")
    .trim()
    .toUpperCase();
}

function parseVersionLabel(versionLabel, fallbackVersionKey = DEFAULT_RUNTIME_VERSION) {
  const fallbackMajor = fallbackVersionKey === "v3" ? 3 : 4;
  const match = /^v?(\d+)\.(\d+)$/.exec(String(versionLabel ?? "").trim());
  if (!match) {
    return {
      major: fallbackMajor,
      minor: 0,
      label: `${fallbackVersionKey}.0`,
    };
  }

  const major = Number(match[1]);
  const minor = Number(match[2]);
  return {
    major,
    minor,
    label: `v${major}.${minor}`,
  };
}

function bumpMinorVersionLabel(versionLabel, fallbackVersionKey) {
  const parsed = parseVersionLabel(versionLabel, fallbackVersionKey);
  return `v${parsed.major}.${parsed.minor + 1}`;
}

function sanitizeRevisionSection(value, fallback) {
  if (!value || typeof value !== "object") {
    return { ...fallback };
  }

  const entries = Object.entries(value)
    .filter(([code, label]) => typeof code === "string" && typeof label === "string")
    .map(([code, label]) => [normalizeCode(code), normalizeLabel(label)])
    .filter(([code, label]) => code && label && code !== "W0X");

  return entries.length > 0 ? Object.fromEntries(entries) : { ...fallback };
}

function sanitizeEditableSection(value, fallback) {
  if (!value || typeof value !== "object") {
    return Object.fromEntries(
      Object.entries(fallback).map(([code, label]) => [code, { label, active: true }]),
    );
  }

  const entries = Object.entries(value)
    .map(([rawCode, rawValue]) => {
      const code = normalizeCode(rawCode);
      if (!code) {
        return null;
      }

      if (typeof rawValue === "string") {
        const label = normalizeLabel(rawValue);
        return label ? [code, { label, active: true }] : null;
      }

      if (!rawValue || typeof rawValue !== "object") {
        return null;
      }

      const label = normalizeLabel(rawValue.label);
      if (!label) {
        return null;
      }

      return [
        code,
        {
          label,
          active: rawValue.active !== false,
        },
      ];
    })
    .filter(Boolean);

  return entries.length > 0
    ? Object.fromEntries(entries)
    : Object.fromEntries(Object.entries(fallback).map(([code, label]) => [code, { label, active: true }]));
}

function sanitizeNamingStandardData(value) {
  const source = value && typeof value === "object" ? value : {};

  return {
    phases: sanitizeEditableSection(source.phases, bundledNamingStandards.phases),
    disciplines: sanitizeEditableSection(source.disciplines, bundledNamingStandards.disciplines),
    documentTypes: sanitizeEditableSection(source.documentTypes, bundledNamingStandards.documentTypes),
    levels: sanitizeEditableSection(source.levels, bundledNamingStandards.levels),
    revisions: sanitizeRevisionSection(source.revisions, bundledNamingStandards.revisions),
    statuses: sanitizeEditableSection(source.statuses, bundledNamingStandards.statuses),
  };
}

function getBundledNamingStandard() {
  return sanitizeNamingStandardData(bundledNamingStandards);
}

function buildDefaultStore() {
  const now = new Date().toISOString();
  const bundledValues = getBundledNamingStandard();

  return {
    schemaVersion: 1,
    publishedAt: now,
    activeRuntimeVersion: DEFAULT_RUNTIME_VERSION,
    adminPassword: null,
    standards: {
      v3: {
        versionKey: "v3",
        versionLabel: DEFAULT_STANDARD_LABELS.v3,
        updatedAt: now,
        values: bundledValues,
      },
      v4: {
        versionKey: "v4",
        versionLabel: DEFAULT_STANDARD_LABELS.v4,
        updatedAt: now,
        values: bundledValues,
      },
    },
    changeLog: [],
  };
}

function sanitizeStandardEntry(value, versionKey) {
  const source = value && typeof value === "object" ? value : {};
  const entry = {
    versionKey,
    versionLabel: parseVersionLabel(source.versionLabel, versionKey).label,
    updatedAt: typeof source.updatedAt === "string" ? source.updatedAt : new Date().toISOString(),
    values: sanitizeNamingStandardData(source.values ?? source),
  };

  if (source.pendingPublishBaseValues && typeof source.pendingPublishBaseValues === "object") {
    entry.pendingPublishBaseValues = sanitizeNamingStandardData(source.pendingPublishBaseValues);
  }

  return entry;
}

function sanitizeChangeLog(value) {
  return Array.isArray(value)
    ? value
        .filter((entry) => entry && typeof entry === "object")
        .map((entry, index) => ({
          id: typeof entry.id === "string" && entry.id ? entry.id : `change-${index}`,
          at: typeof entry.at === "string" ? entry.at : "",
          versionKey: normalizeVersionKey(entry.versionKey),
          versionLabel: typeof entry.versionLabel === "string" ? entry.versionLabel : "",
          summary: typeof entry.summary === "string" ? entry.summary : "Zaktualizowano standard nazewnictwa",
          details: Array.isArray(entry.details)
            ? entry.details.filter((detail) => typeof detail === "string")
            : [],
        }))
    : [];
}

function sanitizeAdminPassword(value) {
  if (!value || typeof value !== "object") {
    return null;
  }

  if (
    typeof value.salt !== "string" ||
    typeof value.hash !== "string" ||
    value.salt.length === 0 ||
    value.hash.length === 0
  ) {
    return null;
  }

  return {
    salt: value.salt,
    hash: value.hash,
    iterations: Number.isInteger(value.iterations) ? value.iterations : ADMIN_PASSWORD_ITERATIONS,
    keyLength: Number.isInteger(value.keyLength) ? value.keyLength : ADMIN_PASSWORD_KEY_LENGTH,
    digest: typeof value.digest === "string" ? value.digest : ADMIN_PASSWORD_DIGEST,
  };
}

function sanitizeStandardStore(value) {
  const source = value && typeof value === "object" ? value : {};
  const fallback = buildDefaultStore();
  const standardsSource = source.standards && typeof source.standards === "object" ? source.standards : {};

  return {
    schemaVersion: 1,
    publishedAt: typeof source.publishedAt === "string" ? source.publishedAt : fallback.publishedAt,
    activeRuntimeVersion: normalizeVersionKey(source.activeRuntimeVersion),
    adminPassword: sanitizeAdminPassword(source.adminPassword),
    standards: {
      v3: sanitizeStandardEntry(standardsSource.v3 ?? fallback.standards.v3, "v3"),
      v4: sanitizeStandardEntry(standardsSource.v4 ?? source.values ?? source ?? fallback.standards.v4, "v4"),
    },
    changeLog: sanitizeChangeLog(source.changeLog),
  };
}

function projectEditableSection(section, mode) {
  return Object.fromEntries(
    Object.entries(section)
      .filter(([, entry]) => mode === "all" || entry.active)
      .map(([code, entry]) => [code, entry.label]),
  );
}

function buildProjectedValues(value, mode) {
  return {
    phases: projectEditableSection(value.phases, mode),
    disciplines: projectEditableSection(value.disciplines, mode),
    documentTypes: projectEditableSection(value.documentTypes, mode),
    levels: projectEditableSection(value.levels, mode),
    revisions: { ...value.revisions },
    statuses: projectEditableSection(value.statuses, mode),
  };
}

function areNamingStandardValuesEqual(left, right) {
  return JSON.stringify(sanitizeNamingStandardData(left)) === JSON.stringify(sanitizeNamingStandardData(right));
}

function buildConfig({
  source,
  store,
  versionKey,
  targetPath = "",
  sharedPath = "",
  backupsPath = "",
  lastReportPath = "",
  syncMessage = "",
}) {
  const normalizedVersionKey = normalizeVersionKey(versionKey);
  const standard = store.standards[normalizedVersionKey];
  const sanitizedValues = sanitizeNamingStandardData(standard.values);

  return {
    path: targetPath,
    sharedPath,
    backupsPath,
    lastReportPath,
    source,
    versionKey: normalizedVersionKey,
    versionLabel: standard.versionLabel,
    activeRuntimeVersion: store.activeRuntimeVersion,
    adminPasswordConfigured: Boolean(store.adminPassword),
    syncMessage,
    values: sanitizedValues,
    activeValues: buildProjectedValues(sanitizedValues, "active"),
    allValues: buildProjectedValues(sanitizedValues, "all"),
  };
}

async function readJsonFile(filePath) {
  const raw = await fs.readFile(filePath, "utf8");
  return JSON.parse(raw);
}

async function writeJsonFile(filePath, value) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

async function pathExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function isSharedStoreNewer(sharedStore, localStore) {
  const sharedTime = Date.parse(sharedStore.publishedAt ?? "");
  const localTime = Date.parse(localStore.publishedAt ?? "");
  if (!Number.isNaN(sharedTime) && !Number.isNaN(localTime) && sharedTime !== localTime) {
    return sharedTime > localTime;
  }

  return sharedStore.publishedAt !== localStore.publishedAt;
}

async function migrateLegacyStandardFile(localStorePath) {
  const legacyPath = getNamingStandardPath();
  if (!(await pathExists(legacyPath))) {
    return null;
  }

  try {
    const legacyValues = sanitizeNamingStandardData(await readJsonFile(legacyPath));
    const store = buildDefaultStore();
    store.standards.v4.values = legacyValues;
    store.standards.v4.versionLabel = DEFAULT_STANDARD_LABELS.v4;
    await writeJsonFile(localStorePath, store);
    return store;
  } catch {
    return null;
  }
}

async function ensureStandardStore(projectsRoot = "") {
  const localStorePath = getStandardStorePath();
  const backupsPath = getNamingStandardBackupsPath();
  const sharedPath = getSharedStandardStorePath(projectsRoot);
  await fs.mkdir(backupsPath, { recursive: true });

  let source = "userData";
  let syncMessage = "";
  let localStore = null;

  if (await pathExists(localStorePath)) {
    try {
      localStore = sanitizeStandardStore(await readJsonFile(localStorePath));
    } catch {
      localStore = null;
    }
  }

  if (!localStore) {
    localStore = (await migrateLegacyStandardFile(localStorePath)) ?? buildDefaultStore();
    await writeJsonFile(localStorePath, localStore);
    source = "bundled";
  }

  if (sharedPath && (await pathExists(sharedPath))) {
    try {
      const sharedStore = sanitizeStandardStore(await readJsonFile(sharedPath));
      if (isSharedStoreNewer(sharedStore, localStore)) {
        localStore = sharedStore;
        await writeJsonFile(localStorePath, localStore);
        source = "sharePoint";
        const runtimeStandard = localStore.standards[localStore.activeRuntimeVersion];
        syncMessage = `Zaktualizowano standard nazewnictwa do ${runtimeStandard.versionLabel}.`;
      }
    } catch {
      // Niedostępny albo chwilowo niespójny plik SharePoint nie blokuje pracy z cache.
    }
  }

  return {
    localStorePath,
    sharedPath,
    backupsPath,
    source,
    store: sanitizeStandardStore(localStore),
    syncMessage,
  };
}

function validateNamingStandardData(value) {
  const errors = [];

  for (const sectionKey of SECTION_KEYS) {
    const section = value[sectionKey] ?? {};
    const entries = Object.entries(section);

    if (
      EDITABLE_SECTION_KEYS.includes(sectionKey) &&
      entries.filter(([, entry]) => entry && typeof entry === "object" && entry.active).length === 0
    ) {
      errors.push(`${SECTION_LABELS[sectionKey]}: musi zostać przynajmniej jeden aktywny kod.`);
      continue;
    }

    for (const [code, entry] of entries) {
      if (!code) {
        errors.push(`${SECTION_LABELS[sectionKey]}: kod nie może być pusty.`);
        continue;
      }

      if (!CODE_PATTERNS[sectionKey].test(code)) {
        errors.push(`${SECTION_LABELS[sectionKey]}: kod "${code}" musi mieć 2-4 znaki alfanumeryczne.`);
      }

      if (sectionKey === "revisions") {
        if (!normalizeLabel(entry)) {
          errors.push(`${SECTION_LABELS[sectionKey]}: kod "${code}" musi mieć nazwę.`);
        }
        continue;
      }

      const label = normalizeLabel(entry?.label);
      if (!label) {
        errors.push(`${SECTION_LABELS[sectionKey]}: kod "${code}" musi mieć nazwę.`);
      }
    }
  }

  return errors;
}

function formatTimestampForFileName(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
    "-",
    String(date.getHours()).padStart(2, "0"),
    String(date.getMinutes()).padStart(2, "0"),
    String(date.getSeconds()).padStart(2, "0"),
    "-",
    String(date.getMilliseconds()).padStart(3, "0"),
  ].join("");
}

async function writeBackupSnapshot(store, versionKey, timestamp) {
  const backupsPath = path.join(getNamingStandardBackupsPath(), versionKey);
  await fs.mkdir(backupsPath, { recursive: true });
  const backupPath = path.join(backupsPath, `znajdek-standards-${timestamp}.json`);
  await fs.writeFile(backupPath, `${JSON.stringify(store, null, 2)}\n`, "utf8");
  return backupsPath;
}

function stripCodePrefix(label) {
  return String(label ?? "").replace(/^[A-Z0-9]+\s*-\s*/, "").trim();
}

function describeChange(action, sectionKey) {
  const segmentLabel = CHANGE_SEGMENT_LABELS[sectionKey] ?? SECTION_LABELS[sectionKey];
  switch (action) {
    case "added":
      return `Dodano nowe kody w segmencie ${segmentLabel}`;
    case "changed":
      return `Zmieniono opisy w segmencie ${segmentLabel}`;
    case "deactivated":
      return `Dezaktywowano kody w segmencie ${segmentLabel}`;
    case "restored":
      return `Przywrócono kody w segmencie ${segmentLabel}`;
    case "removed":
      return `Usunięto kody w segmencie ${segmentLabel}`;
    default:
      return `Zaktualizowano segment ${segmentLabel}`;
  }
}

function buildChangeLogEntry(previousValues, nextValues, versionKey, versionLabel, timestampDate) {
  const groupedSummaries = new Set();
  const details = [];

  for (const sectionKey of SECTION_KEYS) {
    const previousSection = previousValues[sectionKey] ?? {};
    const nextSection = nextValues[sectionKey] ?? {};
    const codes = Array.from(new Set([...Object.keys(previousSection), ...Object.keys(nextSection)])).sort((left, right) =>
      left.localeCompare(right, "pl"),
    );

    for (const code of codes) {
      if (sectionKey === "revisions") {
        const previousLabel = previousSection[code];
        const nextLabel = nextSection[code];

        if (!previousLabel && nextLabel) {
          groupedSummaries.add(describeChange("added", sectionKey));
          details.push(`Dodano kod ${code} w segmencie ${SECTION_LABELS[sectionKey]}: ${stripCodePrefix(nextLabel)}.`);
        } else if (previousLabel && !nextLabel) {
          groupedSummaries.add(describeChange("removed", sectionKey));
          details.push(`Usunięto kod ${code} z segmentu ${SECTION_LABELS[sectionKey]}: ${stripCodePrefix(previousLabel)}.`);
        } else if (previousLabel && nextLabel && previousLabel !== nextLabel) {
          groupedSummaries.add(describeChange("changed", sectionKey));
          details.push(
            `Zmieniono opis kodu ${code} w segmencie ${SECTION_LABELS[sectionKey]}: "${stripCodePrefix(previousLabel)}" -> "${stripCodePrefix(nextLabel)}".`,
          );
        }

        continue;
      }

      const previousEntry = previousSection[code];
      const nextEntry = nextSection[code];

      if (!previousEntry && nextEntry) {
        groupedSummaries.add(describeChange("added", sectionKey));
        details.push(`Dodano kod ${code} w segmencie ${SECTION_LABELS[sectionKey]}: ${stripCodePrefix(nextEntry.label)}.`);
        continue;
      }

      if (previousEntry && !nextEntry) {
        groupedSummaries.add(describeChange("removed", sectionKey));
        details.push(`Usunięto kod ${code} z segmentu ${SECTION_LABELS[sectionKey]}: ${stripCodePrefix(previousEntry.label)}.`);
        continue;
      }

      if (!previousEntry || !nextEntry) {
        continue;
      }

      if (previousEntry.label !== nextEntry.label) {
        groupedSummaries.add(describeChange("changed", sectionKey));
        details.push(
          `Zmieniono opis kodu ${code} w segmencie ${SECTION_LABELS[sectionKey]}: "${stripCodePrefix(previousEntry.label)}" -> "${stripCodePrefix(nextEntry.label)}".`,
        );
      }

      if (previousEntry.active && !nextEntry.active) {
        groupedSummaries.add(describeChange("deactivated", sectionKey));
        details.push(`Dezaktywowano kod ${code} w segmencie ${SECTION_LABELS[sectionKey]}: ${stripCodePrefix(nextEntry.label)}.`);
      } else if (!previousEntry.active && nextEntry.active) {
        groupedSummaries.add(describeChange("restored", sectionKey));
        details.push(`Przywrócono kod ${code} w segmencie ${SECTION_LABELS[sectionKey]}: ${stripCodePrefix(nextEntry.label)}.`);
      }
    }
  }

  if (details.length === 0) {
    return null;
  }

  return {
    id: `change-${formatTimestampForFileName(timestampDate)}`,
    at: timestampDate.toISOString(),
    versionKey,
    versionLabel,
    summary: Array.from(groupedSummaries).join("; "),
    details,
  };
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto
    .pbkdf2Sync(
      String(password),
      salt,
      ADMIN_PASSWORD_ITERATIONS,
      ADMIN_PASSWORD_KEY_LENGTH,
      ADMIN_PASSWORD_DIGEST,
    )
    .toString("hex");

  return {
    salt,
    hash,
    iterations: ADMIN_PASSWORD_ITERATIONS,
    keyLength: ADMIN_PASSWORD_KEY_LENGTH,
    digest: ADMIN_PASSWORD_DIGEST,
  };
}

function verifyPassword(password, adminPassword) {
  if (!adminPassword) {
    return false;
  }

  const candidate = crypto
    .pbkdf2Sync(
      String(password),
      adminPassword.salt,
      adminPassword.iterations,
      adminPassword.keyLength,
      adminPassword.digest,
    )
    .toString("hex");

  const candidateBuffer = Buffer.from(candidate, "hex");
  const storedBuffer = Buffer.from(adminPassword.hash, "hex");
  if (candidateBuffer.length !== storedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(candidateBuffer, storedBuffer);
}

async function loadNamingStandard(options = {}) {
  const { store, localStorePath, sharedPath, backupsPath, source, syncMessage } = await ensureStandardStore(
    options.projectsRoot,
  );
  const versionKey = normalizeVersionKey(options.versionKey ?? store.activeRuntimeVersion);

  return buildConfig({
    source,
    store,
    versionKey,
    targetPath: localStorePath,
    sharedPath,
    backupsPath,
    syncMessage,
  });
}

async function listNamingStandardVersions(options = {}) {
  const { store } = await ensureStandardStore(options.projectsRoot);

  return {
    activeRuntimeVersion: store.activeRuntimeVersion,
    versions: STANDARD_VERSIONS.map((versionKey) => ({
      key: versionKey,
      label: store.standards[versionKey].versionLabel,
    })),
  };
}

async function saveNamingStandard(nextValues, options = {}) {
  const versionKey = normalizeVersionKey(options.versionKey ?? DEFAULT_RUNTIME_VERSION);
  const { store, localStorePath, sharedPath, backupsPath } = await ensureStandardStore(options.projectsRoot);
  const preparedValues = sanitizeNamingStandardData(nextValues);
  const validationErrors = validateNamingStandardData(preparedValues);

  if (validationErrors.length > 0) {
    throw new Error(validationErrors.join("\n"));
  }

  const timestampDate = new Date();
  const timestamp = formatTimestampForFileName(timestampDate);
  await writeBackupSnapshot(store, versionKey, timestamp);

  const currentStandard = store.standards[versionKey];
  const currentValues = sanitizeNamingStandardData(currentStandard.values);
  const pendingPublishBaseValues =
    currentStandard.pendingPublishBaseValues ??
    (areNamingStandardValuesEqual(currentValues, preparedValues) ? undefined : currentValues);

  store.standards[versionKey] = {
    ...currentStandard,
    updatedAt: timestampDate.toISOString(),
    values: preparedValues,
    pendingPublishBaseValues,
  };

  await writeJsonFile(localStorePath, store);

  return buildConfig({
    source: "userData",
    store,
    versionKey,
    targetPath: localStorePath,
    sharedPath,
    backupsPath,
  });
}

async function publishNamingStandard(nextValues, options = {}) {
  const versionKey = normalizeVersionKey(options.versionKey ?? DEFAULT_RUNTIME_VERSION);
  const { store, localStorePath, sharedPath, backupsPath } = await ensureStandardStore(options.projectsRoot);
  if (!sharedPath) {
    throw new Error("Najpierw wybierz folder ESP - Realizacje, żeby opublikować standard na SharePoint.");
  }

  const preparedValues = sanitizeNamingStandardData(nextValues);
  const validationErrors = validateNamingStandardData(preparedValues);
  if (validationErrors.length > 0) {
    throw new Error(validationErrors.join("\n"));
  }

  const timestampDate = new Date();
  const timestamp = formatTimestampForFileName(timestampDate);
  await writeBackupSnapshot(store, versionKey, timestamp);

  const currentStandard = store.standards[versionKey];
  const previousValues = sanitizeNamingStandardData(
    currentStandard.pendingPublishBaseValues ?? currentStandard.values,
  );
  const nextVersionLabel = bumpMinorVersionLabel(store.standards[versionKey].versionLabel, versionKey);
  const changeLogEntry = buildChangeLogEntry(previousValues, preparedValues, versionKey, nextVersionLabel, timestampDate);

  if (!changeLogEntry) {
    store.standards[versionKey] = {
      ...currentStandard,
      updatedAt: timestampDate.toISOString(),
      values: preparedValues,
      pendingPublishBaseValues: undefined,
    };

    await writeJsonFile(localStorePath, store);

    return buildConfig({
      source: "userData",
      store,
      versionKey,
      targetPath: localStorePath,
      sharedPath,
      backupsPath,
      syncMessage: `Brak zmian do publikacji dla standardu ${currentStandard.versionLabel}.`,
    });
  }

  store.publishedAt = timestampDate.toISOString();
  store.activeRuntimeVersion = versionKey;
  store.standards[versionKey] = {
    versionKey,
    versionLabel: nextVersionLabel,
    updatedAt: timestampDate.toISOString(),
    values: preparedValues,
  };

  if (changeLogEntry) {
    store.changeLog = [changeLogEntry, ...store.changeLog];
  }

  await writeJsonFile(localStorePath, store);
  const tempSharedPath = `${sharedPath}.${process.pid}.${Date.now()}.tmp`;
  await writeJsonFile(tempSharedPath, store);
  await fs.rename(tempSharedPath, sharedPath);

  return buildConfig({
    source: "sharePoint",
    store,
    versionKey,
    targetPath: localStorePath,
    sharedPath,
    backupsPath,
    syncMessage: `Opublikowano standard ${nextVersionLabel}.`,
  });
}

async function setNamingStandardAdminPassword(password, options = {}) {
  if (typeof password !== "string" || password.trim().length < 4) {
    throw new Error("Hasło administratora musi mieć co najmniej 4 znaki.");
  }

  const { store, localStorePath, sharedPath } = await ensureStandardStore(options.projectsRoot);
  if (store.adminPassword) {
    throw new Error("Hasło administratora jest już ustawione.");
  }

  store.adminPassword = hashPassword(password);
  store.publishedAt = new Date().toISOString();
  await writeJsonFile(localStorePath, store);
  if (sharedPath) {
    await writeJsonFile(sharedPath, store);
  }

  return { configured: true };
}

async function verifyNamingStandardAdminPassword(password, options = {}) {
  const { store } = await ensureStandardStore(options.projectsRoot);
  if (!store.adminPassword) {
    return { configured: false };
  }

  if (!verifyPassword(password, store.adminPassword)) {
    throw new Error("Nieprawidłowe hasło administratora.");
  }

  return { configured: true };
}

async function changeNamingStandardAdminPassword(currentPassword, nextPassword, options = {}) {
  if (typeof nextPassword !== "string" || nextPassword.trim().length < 4) {
    throw new Error("Nowe hasło administratora musi mieć co najmniej 4 znaki.");
  }

  const { store, localStorePath, sharedPath } = await ensureStandardStore(options.projectsRoot);
  if (store.adminPassword && !verifyPassword(currentPassword, store.adminPassword)) {
    throw new Error("Nieprawidłowe obecne hasło administratora.");
  }

  store.adminPassword = hashPassword(nextPassword);
  store.publishedAt = new Date().toISOString();
  await writeJsonFile(localStorePath, store);
  if (sharedPath) {
    await writeJsonFile(sharedPath, store);
  }

  return { configured: true };
}

async function chooseWorkbookOutputPath(versionLabel) {
  const selected = await dialog.showSaveDialog({
    title: "Gdzie zapisać standard nazewnictwa?",
    defaultPath: `Standard nazewnictwa ${versionLabel}.xlsx`,
    filters: [{ name: "Excel", extensions: ["xlsx"] }],
  });

  if (selected.canceled || !selected.filePath) {
    return null;
  }

  return selected.filePath;
}

async function exportNamingStandardWorkbook(options = {}) {
  const versionKey = normalizeVersionKey(options.versionKey ?? DEFAULT_RUNTIME_VERSION);
  const { store } = await ensureStandardStore(options.projectsRoot);
  const standard = store.standards[versionKey];
  const outputPath = await chooseWorkbookOutputPath(standard.versionLabel);
  if (!outputPath) {
    return { saved: false, workbookPath: null };
  }

  const tempDataPath = path.join(app.getPath("temp"), `znajdek-standard-export-${Date.now()}.json`);
  const scriptPath = path.join(__dirname, "..", "..", "scripts", "export-naming-standard-workbook.ps1");
  await fs.writeFile(
    tempDataPath,
    JSON.stringify(
      {
        versionKey,
        standard,
        changeLog: store.changeLog,
      },
      null,
      2,
    ),
    "utf8",
  );

  try {
    await execFileAsync("powershell.exe", [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      scriptPath,
      "-OutputPath",
      outputPath,
      "-DataPath",
      tempDataPath,
    ]);
  } finally {
    await fs.rm(tempDataPath, { force: true });
  }

  return { saved: true, workbookPath: outputPath };
}

async function ensureNamingStandardFile() {
  const { localStorePath } = await ensureStandardStore();
  return localStorePath;
}

module.exports = {
  EDITABLE_SECTION_KEYS,
  SECTION_KEYS,
  buildProjectedValues,
  changeNamingStandardAdminPassword,
  ensureNamingStandardFile,
  exportNamingStandardWorkbook,
  getBundledNamingStandard,
  getNamingStandardBackupsPath,
  getNamingStandardPath,
  getSharedStandardStorePath,
  getStandardStorePath,
  listNamingStandardVersions,
  loadNamingStandard,
  publishNamingStandard,
  saveNamingStandard,
  sanitizeNamingStandardData,
  sanitizeStandardStore,
  setNamingStandardAdminPassword,
  verifyNamingStandardAdminPassword,
};
