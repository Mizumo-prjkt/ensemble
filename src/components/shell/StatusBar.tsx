import { useEffect, useState } from "react";
import type { McpAccessMode, McpStatusDto } from "../../types/ipc";
import { Button } from "../ui/Button";
import { ContextualPillPopover } from "../ui/ContextualPillPopover";
import { Icon } from "../ui/Icon";

function formatAccessMode(mode: McpAccessMode): string {
  switch (mode) {
    case "ask-before-write":
      return "Ask before write";
    case "always-allow":
      return "Always allow";
    case "read-only":
      return "Read-only";
  }
}

function formatGrantCountdown(seconds: number | null): string {
  if (seconds === null || seconds === undefined) return "Session";
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, "0")} left`;
}

export type SaveStatusKind = "saved" | "dirty" | "saving" | "error";

export interface StatusBarProps {
  chapterWords: number;
  totalWords: number;
  saveStatus: SaveStatusKind;
  saveStatusDetail?: string;
  cursorLine: number;
  cursorCol: number;
  activePluginCount: number;
  mcpStatus: McpStatusDto;
  onCopyMcpEndpoint: () => void;
  onToggleMcpServer: (enabled: boolean) => void;
  onRevokeMcpGrant: (grantId?: string) => void;
  onReviewPendingApproval: (requestId: string) => void;
  onOpenMcpSettings: () => void;
  onOpenPlugins?: () => void;
}

export function StatusBar({
  chapterWords,
  totalWords,
  saveStatus,
  saveStatusDetail,
  cursorLine,
  cursorCol,
  activePluginCount,
  mcpStatus,
  onCopyMcpEndpoint,
  onToggleMcpServer,
  onRevokeMcpGrant,
  onReviewPendingApproval,
  onOpenMcpSettings,
  onOpenPlugins,
}: StatusBarProps) {
  const [elapsedSinceStatus, setElapsedSinceStatus] = useState(0);

  useEffect(() => {
    setElapsedSinceStatus(0);
    if (mcpStatus.activeGrants.length === 0) return;
    const timer = window.setInterval(() => {
      setElapsedSinceStatus((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mcpStatus]);
  const saveIcon =
    saveStatus === "saved"
      ? "check_circle"
      : saveStatus === "saving"
        ? "sync"
        : saveStatus === "error"
          ? "error"
          : "edit";

  const saveLabel =
    saveStatus === "saved"
      ? "Saved"
      : saveStatus === "saving"
        ? "Saving..."
        : saveStatus === "error"
          ? saveStatusDetail || "Save failed"
          : "Unsaved changes";

  const mcpEnabled = mcpStatus.running && mcpStatus.allowMcpAccess;
  const pendingCount = mcpStatus.pendingApprovals.length;
  const mcpLabel = !mcpEnabled
    ? "MCP Off"
    : pendingCount > 0
      ? `MCP (${pendingCount} pending)`
      : mcpStatus.httpEnabled
        ? `MCP IPC + :${mcpStatus.port}`
        : "MCP Local IPC";
  const mcpStatusText = mcpEnabled
    ? `${formatAccessMode(mcpStatus.accessMode)} · ${mcpStatus.httpEnabled ? mcpStatus.endpoint : mcpStatus.ipcPath || "Local OS IPC"}`
    : mcpStatus.running
      ? "MCP access is turned off in Settings"
      : "Embedded MCP server is stopped";
  const mcpStatusSubtext = mcpEnabled
    ? mcpStatus.connectedClients > 0
      ? `${mcpStatus.connectedClients} active client ${mcpStatus.connectedClients === 1 ? "session" : "sessions"}`
      : "No external AI clients connected"
    : "Enable MCP access in Settings to connect local assistants.";

  return (
    <footer className="statusbar">
      <div className="statusbar__left">
        <span className="statusbar__metric">
          Ch: {chapterWords.toLocaleString()} {chapterWords === 1 ? "word" : "words"}
        </span>
        <span className="statusbar__sep" aria-hidden="true" />
        <span className="statusbar__metric">
          Total: {totalWords.toLocaleString()} {totalWords === 1 ? "word" : "words"}
        </span>
        <span className="statusbar__sep" aria-hidden="true" />
        <span className={`statusbar__save is-${saveStatus}`}>
          <Icon name={saveIcon} size={14} />
          <span>{saveLabel}</span>
        </span>
      </div>

      <div className="statusbar__right">
        <span className="statusbar__cursor">
          Ln {cursorLine}, Col {cursorCol}
        </span>
        <span className="statusbar__sep" aria-hidden="true" />
        {onOpenPlugins ? (
          <button type="button" className="statusbar__plugin-btn" onClick={onOpenPlugins}>
            <Icon name="extension" size={14} />
            <span>
              {activePluginCount} {activePluginCount === 1 ? "Plugin" : "Plugins"}
            </span>
          </button>
        ) : (
          <span className="statusbar__metric">
            <Icon name="extension" size={14} />
            <span>
              {activePluginCount} {activePluginCount === 1 ? "Plugin" : "Plugins"}
            </span>
          </span>
        )}
        <span className="statusbar__sep" aria-hidden="true" />
        <ContextualPillPopover
          compact
          placement="top"
          align="right"
          icon="hub"
          label={mcpLabel}
          statusTone={!mcpEnabled ? "neutral" : pendingCount > 0 ? "warning" : "success"}
          title="Local Agents & MCP"
          statusIcon={!mcpEnabled ? "hub" : pendingCount > 0 ? "warning" : "check_circle"}
          statusText={mcpStatusText}
          statusSubtext={mcpStatusSubtext}
          ariaLabel={`MCP server status: ${mcpLabel}`}
          actions={[
            ...(pendingCount > 0
              ? [
                  {
                    id: "review-pending-mcp",
                    label: `Review Pending Action (${pendingCount})`,
                    icon: "fact_check",
                    onSelect: () => onReviewPendingApproval(mcpStatus.pendingApprovals[0].requestId),
                  },
                ]
              : []),
            {
              id: "copy-mcp-endpoint",
              label: mcpStatus.httpEnabled ? "Copy HTTP Endpoint" : "Copy IPC Socket Path",
              icon: "content_copy",
              onSelect: onCopyMcpEndpoint,
            },
            {
              id: "toggle-mcp-server",
              label: mcpEnabled ? "Disable MCP Access" : "Enable MCP Access",
              icon: mcpEnabled ? "stop_circle" : "play_circle",
              onSelect: () => onToggleMcpServer(!mcpEnabled),
            },
            {
              id: "open-mcp-settings",
              label: "AI & MCP Settings",
              icon: "tune",
              onSelect: onOpenMcpSettings,
            },
          ]}
          footer={
            mcpStatus.activeGrants.length > 0 ? (
              <div className="mcp-grants-list">
                <div className="mcp-grants-list__heading">
                  <span>Active approval grants ({mcpStatus.activeGrants.length})</span>
                </div>
                {mcpStatus.activeGrants.map((grant) => {
                  const remaining =
                    grant.remainingSeconds !== null
                      ? Math.max(0, grant.remainingSeconds - elapsedSinceStatus)
                      : null;
                  return (
                    <div key={grant.id} className="mcp-grants-list__item">
                      <div className="mcp-grants-list__info">
                        <span className="mcp-grants-list__label">{grant.plainLabel}</span>
                        <span className="mcp-grants-list__ttl">
                          {grant.agentName} · {formatGrantCountdown(remaining)}
                        </span>
                      </div>
                      <Button
                        variant="outlined"
                        size="sm"
                        className="m3-btn--elevated-outline"
                        onClick={() => onRevokeMcpGrant(grant.id)}
                      >
                        Revoke
                      </Button>
                    </div>
                  );
                })}
                {mcpStatus.activeGrants.length > 1 && (
                  <Button
                    variant="outlined"
                    size="sm"
                    icon="block"
                    className="m3-btn--elevated-outline mcp-grants-list__revoke-all"
                    onClick={() => onRevokeMcpGrant()}
                  >
                    Revoke all grants
                  </Button>
                )}
              </div>
            ) : undefined
          }
        />
      </div>
    </footer>
  );
}
