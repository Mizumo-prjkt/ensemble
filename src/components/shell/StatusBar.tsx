import type { McpStatusDto } from "../../types/ipc";
import { ContextualPillPopover } from "../ui/ContextualPillPopover";
import { Icon } from "../ui/Icon";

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
  onOpenMcpSettings,
  onOpenPlugins,
}: StatusBarProps) {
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

  const mcpLabel = mcpStatus.running ? `MCP :${mcpStatus.port}` : "MCP Offline";
  const mcpStatusText = mcpStatus.running
    ? `Listening on ${mcpStatus.endpoint}`
    : "Embedded MCP server is stopped";
  const mcpStatusSubtext = mcpStatus.running
    ? mcpStatus.connectedClients > 0
      ? `${mcpStatus.connectedClients} active client ${mcpStatus.connectedClients === 1 ? "connection" : "connections"}`
      : "No external AI clients connected"
    : "Enable MCP in Settings to connect local assistants.";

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
          statusTone={mcpStatus.running ? "success" : "neutral"}
          title="Local Agents & MCP"
          statusIcon={mcpStatus.running ? "check_circle" : "hub"}
          statusText={mcpStatusText}
          statusSubtext={mcpStatusSubtext}
          ariaLabel={`MCP server status: ${mcpLabel}`}
          actions={[
            {
              id: "copy-mcp-endpoint",
              label: "Copy MCP Endpoint",
              icon: "content_copy",
              onSelect: onCopyMcpEndpoint,
            },
            {
              id: "toggle-mcp-server",
              label: mcpStatus.running ? "Stop MCP Server" : "Start MCP Server",
              icon: mcpStatus.running ? "stop_circle" : "play_circle",
              onSelect: () => onToggleMcpServer(!mcpStatus.running),
            },
            {
              id: "open-mcp-settings",
              label: "AI & MCP Settings",
              icon: "tune",
              onSelect: onOpenMcpSettings,
            },
          ]}
        />
      </div>
    </footer>
  );
}
