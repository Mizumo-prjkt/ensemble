import type { DiagnosticItemDto } from "../../types/ipc";

export interface DiagnosticsBannerProps {
  issues: DiagnosticItemDto[];
  summaryText?: string;
  expanded: boolean;
  onToggleExpand: () => void;
  onJumpToLine: (line: number, col?: number) => void;
  onDismiss?: () => void;
}

export function DiagnosticsBanner({
  issues,
  summaryText,
  expanded,
  onToggleExpand,
  onJumpToLine,
  onDismiss,
}: DiagnosticsBannerProps) {
  const errorCount = issues.filter((item) => item.severity === "error").length;
  const warningCount = issues.filter(
    (item) => item.severity === "warning",
  ).length;

  const isClean = issues.length === 0;
  const hasErrors = errorCount > 0;

  const defaultSummary = isClean
    ? "0 AO3 HTML/CSS problems found."
    : `${issues.length} AO3 ${issues.length === 1 ? "issue" : "issues"}: ${
        errorCount > 0 ? `${errorCount} ${errorCount === 1 ? "error" : "errors"}` : ""
      }${errorCount > 0 && warningCount > 0 ? ", " : ""}${
        warningCount > 0
          ? `${warningCount} ${warningCount === 1 ? "warning" : "warnings"}`
          : ""
      }${issues[0] ? ` (${issues[0].message})` : ""}`;

  const headline = summaryText && isClean ? summaryText : defaultSummary;
  const statusClass = isClean
    ? "is-clean"
    : hasErrors
      ? "is-error"
      : "is-warning";

  return (
    <section
      className={`diagnostics-banner ${statusClass}`}
      aria-label="AO3 HTML and CSS diagnostics"
    >
      <div className="diagnostics-banner-header">
        <div className="diagnostics-banner-summary">
          <span
            className="material-symbols-rounded diagnostics-status-icon"
            aria-hidden="true"
          >
            {isClean ? "check_circle" : hasErrors ? "error" : "warning"}
          </span>
          <span className="diagnostics-summary-text">{headline}</span>
        </div>

        <div className="diagnostics-banner-actions">
          {issues.length > 0 && (
            <>
              <button
                type="button"
                className="diagnostics-jump-btn"
                onClick={() => onJumpToLine(issues[0].line, issues[0].col)}
              >
                Jump to line {issues[0].line}
              </button>
              <button
                type="button"
                className="diagnostics-expand-btn"
                aria-expanded={expanded}
                aria-label={
                  expanded ? "Collapse diagnostics list" : "Expand diagnostics list"
                }
                onClick={onToggleExpand}
              >
                <span>{expanded ? "Hide details" : "View all"}</span>
                <span className="material-symbols-rounded" aria-hidden="true">
                  {expanded ? "keyboard_arrow_up" : "keyboard_arrow_down"}
                </span>
              </button>
            </>
          )}
          {onDismiss && (
            <button
              type="button"
              className="diagnostics-dismiss-btn"
              aria-label="Dismiss diagnostics banner"
              onClick={onDismiss}
            >
              <span className="material-symbols-rounded" aria-hidden="true">
                close
              </span>
            </button>
          )}
        </div>
      </div>

      {expanded && issues.length > 0 && (
        <ul className="diagnostics-issue-list">
          {issues.map((issue, idx) => (
            <li
              key={`${issue.line}-${issue.col}-${idx}`}
              className={`diagnostics-issue-row is-${issue.severity}`}
            >
              <span
                className="material-symbols-rounded diagnostics-row-icon"
                aria-hidden="true"
              >
                {issue.severity === "error" ? "error" : "warning"}
              </span>
              <div className="diagnostics-row-body">
                <div className="diagnostics-row-msg">
                  <strong>
                    {issue.severity === "error" ? "Error" : "Warning"} at line{" "}
                    {issue.line}, col {issue.col}:
                  </strong>{" "}
                  <span>{issue.message}</span>
                </div>
                {issue.fixHint && (
                  <p className="diagnostics-row-hint">{issue.fixHint}</p>
                )}
              </div>
              <button
                type="button"
                className="diagnostics-jump-btn"
                onClick={() => onJumpToLine(issue.line, issue.col)}
              >
                Jump to line {issue.line}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
