import { useEffect, useMemo, useRef, useState } from "react";

export interface WorkSkinClassItem {
  name: string;
  description: string;
  source: "workskin" | "preset";
}

export interface WorkSkinClassPickerProps {
  open: boolean;
  workSkinCss: string;
  onSelectClass: (className: string, mode: "span" | "div") => void;
  onAddCustomClass?: (className: string, mode: "span" | "div") => void;
  onClose: (reason?: "escape" | "select" | "outside") => void;
}

const DEFAULT_WORKSKIN_PRESETS: WorkSkinClassItem[] = [
  {
    name: "notice-card",
    description: "Bordered callout box for letters, signs, or system notices",
    source: "preset",
  },
  {
    name: "whisper",
    description: "Muted italic inline treatment for quiet dialogue or asides",
    source: "preset",
  },
  {
    name: "letter-block",
    description: "Indented correspondence block for handwritten notes",
    source: "preset",
  },
  {
    name: "redacted",
    description: "Concealed text span for censored records or log entries",
    source: "preset",
  },
  {
    name: "chapter-epigraph",
    description: "Centered opening quotation with balanced margins",
    source: "preset",
  },
  {
    name: "align-center",
    description: "Center-aligned inline or block text segment",
    source: "preset",
  },
];

function parseWorkSkinClasses(cssText: string): WorkSkinClassItem[] {
  const seen = new Map<string, WorkSkinClassItem>();
  const lines = cssText.split("\n");

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const matches = line.matchAll(/\.([a-zA-Z_-][a-zA-Z0-9_-]*)/g);
    for (const match of matches) {
      const className = match[1];
      if (!className || seen.has(className)) continue;

      let description = "Defined in project Work Skin CSS";
      const prevLine = i > 0 ? lines[i - 1].trim() : "";
      const commentMatch = prevLine.match(/^\/\*\s*(.+?)\s*\*\/$/);
      if (commentMatch?.[1]) {
        description = commentMatch[1];
      }

      const preset = DEFAULT_WORKSKIN_PRESETS.find((p) => p.name === className);
      seen.set(className, {
        name: className,
        description: commentMatch?.[1] ?? preset?.description ?? description,
        source: "workskin",
      });
    }
  }

  for (const preset of DEFAULT_WORKSKIN_PRESETS) {
    if (!seen.has(preset.name)) {
      seen.set(preset.name, preset);
    }
  }

  return Array.from(seen.values());
}

export function WorkSkinClassPicker({
  open,
  workSkinCss,
  onSelectClass,
  onAddCustomClass,
  onClose,
}: WorkSkinClassPickerProps) {
  const [mode, setMode] = useState<"span" | "div">("span");
  const [filterQuery, setFilterQuery] = useState("");
  const [addingCustom, setAddingCustom] = useState(false);
  const [customClassName, setCustomClassName] = useState("");
  const [customError, setCustomError] = useState("");

  const popoverRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const customInputRef = useRef<HTMLInputElement | null>(null);

  const allClasses = useMemo(
    () => parseWorkSkinClasses(workSkinCss),
    [workSkinCss],
  );

  const filteredClasses = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return allClasses;
    return allClasses.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q),
    );
  }, [allClasses, filterQuery]);

  useEffect(() => {
    if (!open) {
      setAddingCustom(false);
      setCustomClassName("");
      setCustomError("");
      return;
    }

    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 0);

    const handlePointerDown = (event: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(event.target as globalThis.Node)
      ) {
        onClose("outside");
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose("escape");
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (addingCustom) {
      customInputRef.current?.focus();
    }
  }, [addingCustom]);

  if (!open) return null;

  const handleCreateCustom = () => {
    const sanitized = customClassName
      .trim()
      .replace(/^\.+/, "")
      .replace(/\s+/g, "-");
    if (!sanitized) {
      setCustomError("Enter a CSS class name such as letter-note.");
      return;
    }
    if (!/^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(sanitized)) {
      setCustomError(
        "Use letters, numbers, hyphens, or underscores starting with a letter.",
      );
      return;
    }
    setCustomError("");
    onAddCustomClass?.(sanitized, mode);
    onSelectClass(sanitized, mode);
    setAddingCustom(false);
    setCustomClassName("");
    onClose("select");
  };

  return (
    <div
      ref={popoverRef}
      className="workskin-picker-popover"
      role="dialog"
      aria-label="Work Skin CSS class picker"
    >
      <div className="workskin-picker-header">
        <div
          className="workskin-mode-switch"
          role="radiogroup"
          aria-label="HTML wrapper element"
        >
          <button
            type="button"
            role="radio"
            aria-checked={mode === "span"}
            className={`workskin-mode-btn${mode === "span" ? " is-active" : ""}`}
            onClick={() => setMode("span")}
          >
            <code>&lt;span&gt;</code> Inline
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mode === "div"}
            className={`workskin-mode-btn${mode === "div" ? " is-active" : ""}`}
            onClick={() => setMode("div")}
          >
            <code>&lt;div&gt;</code> Block
          </button>
        </div>

        <div className="workskin-search-field">
          <label htmlFor="workskin-filter-input" className="sr-only">
            Filter CSS classes
          </label>
          <span className="material-symbols-rounded workskin-search-icon" aria-hidden="true">
            search
          </span>
          <input
            ref={searchInputRef}
            id="workskin-filter-input"
            type="text"
            className="workskin-search-input"
            placeholder="Filter CSS classes..."
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
          />
          {filterQuery && (
            <button
              type="button"
              className="workskin-clear-search"
              aria-label="Clear CSS class filter"
              onClick={() => {
                setFilterQuery("");
                searchInputRef.current?.focus();
              }}
            >
              <span className="material-symbols-rounded" aria-hidden="true">
                close
              </span>
            </button>
          )}
        </div>
      </div>

      <div className="workskin-class-list" role="listbox" aria-label="Available Work Skin classes">
        {filteredClasses.length === 0 ? (
          <div className="workskin-empty-state">
            <p className="workskin-empty-text">
              No CSS classes match "{filterQuery}".
            </p>
            <button
              type="button"
              className="editor-btn-text"
              onClick={() => {
                setAddingCustom(true);
                setCustomClassName(filterQuery.trim().replace(/\s+/g, "-"));
              }}
            >
              Create .{filterQuery.trim().replace(/\s+/g, "-")}
            </button>
          </div>
        ) : (
          filteredClasses.map((item) => (
            <button
              key={item.name}
              type="button"
              role="option"
              aria-selected="false"
              className="workskin-class-row"
              onClick={() => {
                onSelectClass(item.name, mode);
                onClose("select");
              }}
            >
              <div className="workskin-class-top">
                <code className="workskin-class-name">.{item.name}</code>
                <span className="workskin-class-source">
                  {item.source === "workskin" ? "Work Skin" : "Default"}
                </span>
              </div>
              <span className="workskin-class-desc">{item.description}</span>
            </button>
          ))
        )}
      </div>

      <div className="workskin-picker-footer">
        {addingCustom ? (
          <div className="workskin-custom-creator">
            <label htmlFor="custom-workskin-class" className="workskin-custom-label">
              Custom CSS class name
            </label>
            <input
              ref={customInputRef}
              id="custom-workskin-class"
              type="text"
              className={`workskin-custom-input${customError ? " is-error" : ""}`}
              placeholder="e.g. dispatch-box"
              value={customClassName}
              onChange={(e) => {
                setCustomClassName(e.target.value);
                if (customError) setCustomError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleCreateCustom();
                }
              }}
            />
            {customError && (
              <p className="workskin-custom-error" role="alert">
                <span className="material-symbols-rounded" aria-hidden="true">
                  error
                </span>
                <span>{customError}</span>
              </p>
            )}
            <div className="workskin-custom-actions">
              <button
                type="button"
                className="editor-btn-text"
                onClick={() => {
                  setAddingCustom(false);
                  setCustomError("");
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="editor-btn-tonal"
                onClick={handleCreateCustom}
              >
                Apply &lt;{mode}&gt;
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="workskin-add-btn"
            onClick={() => setAddingCustom(true)}
          >
            <span className="material-symbols-rounded" aria-hidden="true">
              add
            </span>
            <span>Add custom class</span>
          </button>
        )}
      </div>
    </div>
  );
}
