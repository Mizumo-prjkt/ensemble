import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { api, copyToClipboard } from "../../lib/tauri";
import type { SnapshotDiffDto, SnapshotSummaryDto } from "../../types/ipc";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { ModalDialog } from "../ui/ModalDialog";
import { EmptyStateCard, ErrorStateCard, LoadingStateCard } from "../ui/StateCards";

export interface SnapshotsModalProps {
  open: boolean;
  onClose: () => void;
  hasProject: boolean;
  onSnapshotCreated?: (snapshot: SnapshotSummaryDto) => void;
}

type DiffLineKind = "add" | "del" | "hunk" | "meta" | "context";

function classifyDiffLine(line: string): DiffLineKind {
  if (line.startsWith("@@")) return "hunk";
  if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff ") || line.startsWith("#")) {
    return "meta";
  }
  if (line.startsWith("+")) return "add";
  if (line.startsWith("-")) return "del";
  return "context";
}

function formatSnapshotDate(iso: string): string {
  if (!iso) return "Unknown date";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function SnapshotsModal({
  open,
  onClose,
  hasProject,
  onSnapshotCreated,
}: SnapshotsModalProps) {
  const messageInputId = useId();

  const [snapshots, setSnapshots] = useState<SnapshotSummaryDto[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState("");

  const [selectedHash, setSelectedHash] = useState<string | null>(null);
  const [diff, setDiff] = useState<SnapshotDiffDto | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [diffError, setDiffError] = useState("");

  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [copiedDiff, setCopiedDiff] = useState(false);

  const loadDiff = useCallback(async (hash: string) => {
    setSelectedHash(hash);
    setLoadingDiff(true);
    setDiffError("");
    try {
      const result = await api.getSnapshotDiff(hash);
      setDiff(result);
    } catch (err) {
      setDiff(null);
      setDiffError(
        err instanceof Error ? err.message : String(err || "Could not load snapshot diff."),
      );
    } finally {
      setLoadingDiff(false);
    }
  }, []);

  const loadSnapshots = useCallback(async () => {
    if (!hasProject) {
      setSnapshots([]);
      setSelectedHash(null);
      setDiff(null);
      return;
    }
    setLoadingList(true);
    setListError("");
    try {
      const items = await api.listSnapshots();
      setSnapshots(items);
      if (items.length > 0) {
        const currentStillExists = selectedHash && items.some((item) => item.hash === selectedHash);
        const nextHash = currentStillExists ? selectedHash : items[0].hash;
        if (nextHash) {
          void loadDiff(nextHash);
        }
      } else {
        setSelectedHash(null);
        setDiff(null);
      }
    } catch (err) {
      setListError(
        err instanceof Error ? err.message : String(err || "Could not load project snapshots."),
      );
    } finally {
      setLoadingList(false);
    }
  }, [hasProject, loadDiff, selectedHash]);

  useEffect(() => {
    if (!open) return;
    setCreateError("");
    setCopiedDiff(false);
    void loadSnapshots();
    // Load when modal opens or project presence changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hasProject]);

  const handleCreateSnapshot = async (event: FormEvent) => {
    event.preventDefault();
    if (!hasProject || creating) return;

    setCreating(true);
    setCreateError("");
    try {
      const created = await api.createSnapshot(message.trim() || "Manual snapshot");
      setMessage("");
      setSnapshots((prev) => [created, ...prev.filter((item) => item.hash !== created.hash)]);
      onSnapshotCreated?.(created);
      await loadDiff(created.hash);
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : String(err || "Could not create snapshot."),
      );
    } finally {
      setCreating(false);
    }
  };

  const handleCopyDiff = async () => {
    if (!diff?.diffText) return;
    try {
      await copyToClipboard(diff.diffText);
      setCopiedDiff(true);
      window.setTimeout(() => setCopiedDiff(false), 1800);
    } catch {
      // Clipboard failure stays non-blocking
    }
  };

  const diffLines = diff?.diffText ? diff.diffText.split("\n") : [];

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Snapshots & History"
      subtitle="Capture named story checkpoints and inspect unified revision diffs"
      icon="history"
      size="xl"
      footer={
        <Button variant="outlined" onClick={onClose}>
          Close
        </Button>
      }
    >
      {!hasProject ? (
        <EmptyStateCard
          icon="history"
          title="No active project open"
          description="Open or create a project to create snapshots and inspect revision history."
        />
      ) : (
        <div className="snapshots-modal">
          <form className="snapshot-create-bar" onSubmit={handleCreateSnapshot}>
            <div className="form-field snapshot-create-bar__field">
              <label htmlFor={messageInputId} className="form-field__label">
                Snapshot Checkpoint Message
              </label>
              <input
                id={messageInputId}
                type="text"
                className="form-input"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Describe this draft milestone (e.g., Before Chapter 3 rewrite)"
                disabled={creating}
              />
            </div>
            <Button
              type="submit"
              variant="primary"
              icon="add_circle"
              disabled={creating}
              className="snapshot-create-bar__cta"
            >
              {creating ? "Creating..." : "Create Snapshot"}
            </Button>
          </form>

          {createError && (
            <div className="modal-alert is-error" role="alert">
              <Icon name="error" size={18} />
              <span>{createError}</span>
            </div>
          )}

          <div className="snapshots-split">
            <section className="snapshots-list-pane" aria-label="Saved snapshots">
              <div className="snapshots-pane-header">
                <h3 className="snapshots-pane-header__title">
                  Saved Checkpoints ({snapshots.length})
                </h3>
                <Button
                  variant="icon"
                  size="sm"
                  icon="refresh"
                  aria-label="Refresh snapshot list"
                  onClick={() => void loadSnapshots()}
                  disabled={loadingList}
                />
              </div>

              {loadingList && snapshots.length === 0 ? (
                <LoadingStateCard title="Loading snapshots..." compact />
              ) : listError ? (
                <ErrorStateCard
                  title="Could not load snapshots"
                  cause={listError}
                  onRetry={() => void loadSnapshots()}
                  compact
                />
              ) : snapshots.length === 0 ? (
                <EmptyStateCard
                  icon="history_toggle_off"
                  title="No snapshots yet"
                  description="No snapshots yet. Save a snapshot before major edits."
                  compact
                />
              ) : (
                <div className="snapshots-list" role="list">
                  {snapshots.map((snap) => {
                    const isActive = snap.hash === selectedHash;
                    return (
                      <button
                        key={snap.hash}
                        type="button"
                        role="listitem"
                        className={`snapshot-item${isActive ? " is-active" : ""}`}
                        aria-current={isActive ? "true" : undefined}
                        onClick={() => void loadDiff(snap.hash)}
                      >
                        <div className="snapshot-item__top">
                          <span className="snapshot-item__message">{snap.message}</span>
                          <span className="snapshot-item__hash">{snap.hash.slice(0, 8)}</span>
                        </div>
                        <div className="snapshot-item__meta">
                          <span>{snap.author || "Anonymous"}</span>
                          <span>{formatSnapshotDate(snap.date)}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="snapshots-diff-pane" aria-label="Unified snapshot diff">
              <div className="snapshots-pane-header">
                <h3 className="snapshots-pane-header__title">
                  {selectedHash ? `Unified Diff (${selectedHash.slice(0, 12)})` : "Unified Diff"}
                </h3>
                {diff && diff.diffText && (
                  <Button
                    variant="outlined"
                    size="sm"
                    icon={copiedDiff ? "check" : "content_copy"}
                    onClick={() => void handleCopyDiff()}
                  >
                    {copiedDiff ? "Copied" : "Copy Diff"}
                  </Button>
                )}
              </div>

              {!selectedHash ? (
                <EmptyStateCard
                  icon="difference"
                  title="Select a snapshot"
                  description="Choose a checkpoint from the list to inspect its unified diff."
                  compact
                />
              ) : loadingDiff ? (
                <LoadingStateCard title="Loading snapshot diff..." compact />
              ) : diffError ? (
                <ErrorStateCard
                  title="Could not load diff"
                  cause={diffError}
                  onRetry={() => void loadDiff(selectedHash)}
                  compact
                />
              ) : diffLines.length === 0 || (diffLines.length === 1 && !diffLines[0].trim()) ? (
                <EmptyStateCard
                  icon="check_circle"
                  title="No line changes stored"
                  description="This checkpoint has no text diff lines recorded."
                  compact
                />
              ) : (
                <div className="snapshot-diff-scroll">
                  <pre className="snapshot-diff" aria-label="Unified diff output">
                    {diffLines.map((line, index) => {
                      const kind = classifyDiffLine(line);
                      return (
                        <div key={index} className={`snapshot-diff__line is-${kind}`}>
                          <span className="snapshot-diff__gutter" aria-hidden="true">
                            {index + 1}
                          </span>
                          <span className="snapshot-diff__text">{line || " "}</span>
                        </div>
                      );
                    })}
                  </pre>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </ModalDialog>
  );
}
