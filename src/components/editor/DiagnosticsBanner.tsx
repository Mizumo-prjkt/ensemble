import { useEffect, useMemo, useRef, useState } from "react";
import type { DiagnosticItemDto } from "../../types/ipc";

export interface DiagnosticsBannerProps {
  open: boolean;
  htmlIssues: DiagnosticItemDto[];
  cssIssues: DiagnosticItemDto[];
  onClose: () => void;
  onJumpToLine: (target: "html" | "css", line: number, col?: number) => void;
}

type DiagnosticsFilter = "all" | "html" | "css";

interface TaggedDiagnostic {
  source: "html" | "css";
  item: DiagnosticItemDto;
}

export function DiagnosticsBanner({
  open,
  htmlIssues,
  cssIssues,
  onClose,
  onJumpToLine,
}: DiagnosticsBannerProps) {
  const popupRef = useRef<HTMLElement | null>(null);
  const [filter, setFilter] = useState<DiagnosticsFilter>("all");

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (popupRef.current?.contains(target)) return;
      if (target.closest(".titlebar__diag-chip")) return;
      onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [open, onClose]);

  const combined: TaggedDiagnostic[] = useMemo(
    () => [
      ...htmlIssues.map((item) => ({ source: "html" as const, item })),
      ...cssIssues.map((item) => ({ source: "css" as const, item })),
    ],
    [htmlIssues, cssIssues],
  );

  const visibleIssues = useMemo(() => {
    if (filter === "html") return combined.filter((d) => d.source === "html");
    if (filter === "css") return combined.filter((d) => d.source === "css");
    return combined;
  }, [combined, filter]);

  if (!open) return null;

  const errorCount = combined.filter((d) => d.item.severity === "error").length;
  const warningCount = combined.filter((d) => d.item.severity === "warning").length;
  const isClean = combined.length === 0;
  const hasErrors = errorCount > 0;
  const statusClass = isClean ? "is-clean" : hasErrors ? "is-error" : "is-warning";

  const summaryText = isClean
    ? "0 AO3 HTML or Work Skin CSS problems found."
    : `${combined.length} AO3 ${combined.length === 1 ? "issue" : "issues"}: ${
        errorCount > 0 ? `${errorCount} ${errorCount === 1 ? "error" : "errors"}` : ""
      }${errorCount > 0 && warningCount > 0 ? ", " : ""}${
        warningCount > 0
          ? `${warningCount} ${warningCount === 1 ? "warning" : "warnings"}`
          : ""
      }`;

  return (
    <section
      ref={popupRef}
      className={`diagnostics-popup ${statusClass}`}
      role="dialog"
      aria-label="AO3 HTML and Work Skin CSS diagnostics"
    >
      <header className="diagnostics-popup__header">
        <div className="diagnostics-banner-summary">
          <span
            className="material-symbols-rounded diagnostics-status-icon"
            aria-hidden="true"
          >
            {isClean ? "check_circle" : hasErrors ? "error" : "warning"}
          </span>
          <span className="diagnostics-summary-text">{summaryText}</span>
        </div>

        <button
          type="button"
          className="diagnostics-dismiss-btn"
          aria-label="Close diagnostics popup"
          title="Close (Escape)"
          onClick={onClose}
        >
          <span className="material-symbols-rounded" aria-hidden="true">
            close
          </span>
        </button>
      </header>

      <div className="diagnostics-popup__filters" role="tablist" aria-label="Filter diagnostics source">
        <button
          type="button"
          role="tab"
          aria-selected={filter === "all"}
          className={`diagnostics-filter-pill${filter === "all" ? " is-active" : ""}`}
          onClick={() => setFilter("all")}
        >
          All ({combined.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === "html"}
          className={`diagnostics-filter-pill${filter === "html" ? " is-active" : ""}`}
          onClick={() => setFilter("html")}
        >
          HTML ({htmlIssues.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === "css"}
          className={`diagnostics-filter-pill${filter === "css" ? " is-active" : ""}`}
          onClick={() => setFilter("css")}
        >
          Work Skin CSS ({cssIssues.length})
        </button>
      </div>

      {visibleIssues.length === 0 ? (
        <div className="diagnostics-popup__empty">
          <span className="material-symbols-rounded" aria-hidden="true">
            check_circle
          </span>
          <span>
            {filter === "all"
              ? "Chapter HTML and Work Skin CSS match AO3 whitelist rules."
              : filter === "html"
                ? "No HTML issues detected in this chapter."
                : "No Work Skin CSS issues detected."}
          </span>
        </div>
      ) : (
        <ul className="diagnostics-issue-list">
          {visibleIssues.map(({ source, item }, idx) => (
            <li
              key={`${source}-${item.line}-${item.col}-${idx}`}
              className={`diagnostics-issue-row is-${item.severity}`}
            >
              <span
                className="material-symbols-rounded diagnostics-row-icon"
                aria-hidden="true"
              >
                {item.severity === "error" ? "error" : "warning"}
              </span>
              <div className="diagnostics-row-body">
                <div className="diagnostics-row-msg">
                  <span className="diagnostics-source-chip">
                    {source === "html" ? "HTML" : "CSS"}
                  </span>{" "}
                  <strong>
                    {item.severity === "error" ? "Error" : "Warning"} at line {item.line}, col{" "}
                    {item.col}:
                  </strong>{" "}
                  <span>{item.message}</span>
                </div>
                {item.fixHint && <p className="diagnostics-row-hint">{item.fixHint}</p>}
              </div>
              <button
                type="button"
                className="diagnostics-jump-btn"
                onClick={() => {
                  onJumpToLine(source, item.line, item.col);
                  onClose();
                }}
              >
                Jump to line {item.line}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
