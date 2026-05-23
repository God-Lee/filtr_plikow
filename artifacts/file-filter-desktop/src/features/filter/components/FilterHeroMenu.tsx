import { useEffect, useRef, useState } from "react";

type HeroMenuItem = {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
};

type HeroMenuProps = {
  expandedAriaLabel: string;
  collapsedAriaLabel: string;
  items: HeroMenuItem[];
};

type FilterHeroMenuProps = {
  canExportReport: boolean;
  canExportProjectProfile: boolean;
  compactMode: boolean;
  exportLabel: string;
  exportProjectProfileLabel: string;
  onChooseRoot: () => void;
  onExportReport: () => void;
  onExportProjectProfile: () => void;
  onToggleCompactMode: () => void;
};

type DecodingHeroMenuProps = {
  dictionaryPath: string;
  onEditDictionary: () => void;
  onRefreshDictionary: () => void;
  onManageTemplates: () => void;
};

type StandardHeroMenuProps = {
  isAdminMode: boolean;
  onToggleAdminMode: () => void;
};

function HeroMenu({ expandedAriaLabel, collapsedAriaLabel, items }: HeroMenuProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, []);

  return (
    <div className={`filter-hero-menu ${open ? "open" : ""}`} ref={menuRef}>
      <button
        type="button"
        className="filter-hero-menu-trigger"
        aria-label={open ? expandedAriaLabel : collapsedAriaLabel}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span />
        <span />
        <span />
      </button>

      {open ? (
        <div className="filter-hero-menu-popover">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              className="filter-hero-menu-item"
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              disabled={item.disabled}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function FilterHeroMenu({
  canExportReport,
  canExportProjectProfile,
  compactMode,
  exportLabel,
  exportProjectProfileLabel,
  onChooseRoot,
  onExportReport,
  onExportProjectProfile,
  onToggleCompactMode,
}: FilterHeroMenuProps) {
  return (
    <HeroMenu
      expandedAriaLabel="Zwiń menu filtra"
      collapsedAriaLabel="Rozwiń menu filtra"
      items={[
        { label: "Wybierz folder źródłowy", onSelect: onChooseRoot },
        {
          label: exportProjectProfileLabel,
          onSelect: onExportProjectProfile,
          disabled: !canExportProjectProfile,
        },
        { label: exportLabel, onSelect: onExportReport, disabled: !canExportReport },
        {
          label: compactMode ? "Wyłącz tryb kompaktowy" : "Włącz tryb kompaktowy",
          onSelect: onToggleCompactMode,
        },
      ]}
    />
  );
}

export function DecodingHeroMenu({
  dictionaryPath,
  onEditDictionary,
  onRefreshDictionary,
  onManageTemplates,
}: DecodingHeroMenuProps) {
  return (
    <HeroMenu
      expandedAriaLabel="Zwiń menu odkodowania"
      collapsedAriaLabel="Rozwiń menu odkodowania"
      items={[
        { label: "Edytuj słownik", onSelect: onEditDictionary, disabled: !dictionaryPath },
        { label: "Odśwież słownik", onSelect: onRefreshDictionary },
        { label: "Menedżer szablonów", onSelect: onManageTemplates },
      ]}
    />
  );
}

export function StandardHeroMenu({ isAdminMode, onToggleAdminMode }: StandardHeroMenuProps) {
  return (
    <HeroMenu
      expandedAriaLabel="Zwiń menu standardu"
      collapsedAriaLabel="Rozwiń menu standardu"
      items={[
        {
          label: isAdminMode ? "Wyłącz tryb administratora" : "Włącz tryb administratora",
          onSelect: onToggleAdminMode,
        },
      ]}
    />
  );
}
