import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/tauri";
import type { TaskManagerTelemetryDto } from "../../types/ipc";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { M3ProgressBar } from "../ui/M3ProgressBar";
import { ModalDialog } from "../ui/ModalDialog";
import { EmptyStateCard, ErrorStateCard, LoadingStateCard } from "../ui/StateCards";
import { SwitchControl } from "../ui/SwitchControl";

export interface TaskManagerModalProps {
  open: boolean;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const scaled = bytes / Math.pow(1024, idx);
  return `${scaled >= 10 || idx === 0 ? scaled.toFixed(0) : scaled.toFixed(1)} ${units[idx]}`;
}

export function TaskManagerModal({ open, onClose }: TaskManagerModalProps) {
  const [telemetry, setTelemetry] = useState<TaskManagerTelemetryDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [autoRefresh, setAutoRefresh] = useState(true);

  const fetchTelemetry = useCallback(async () => {
    setLoading(true);
    try {
      const next = await api.getTaskManagerTelemetry();
      setTelemetry(next);
      setError("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : String(err || "Could not read system and process telemetry."),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void fetchTelemetry();
  }, [open, fetchTelemetry]);

  useEffect(() => {
    if (!open || !autoRefresh) return;
    const timer = window.setInterval(() => {
      void fetchTelemetry();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [open, autoRefresh, fetchTelemetry]);

  const systemRamPercent =
    telemetry && telemetry.totalMemoryBytes > 0
      ? Math.min(100, Math.round((telemetry.usedMemoryBytes / telemetry.totalMemoryBytes) * 100))
      : 0;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Task Manager & Telemetry"
      subtitle="Live host CPU/memory telemetry, chapter offloading stats, and Ensemble processes"
      icon="monitoring"
      size="lg"
      headerActions={
        <Button
          variant="outlined"
          size="sm"
          icon="refresh"
          onClick={() => void fetchTelemetry()}
          disabled={loading}
        >
          Refresh
        </Button>
      }
      footer={
        <div className="task-mgr-footer">
          <SwitchControl
            label="Auto-refresh (2s)"
            checked={autoRefresh}
            onChange={setAutoRefresh}
            className="task-mgr-footer__switch"
          />
          <Button variant="outlined" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      {loading && !telemetry ? (
        <LoadingStateCard
          title="Collecting system telemetry..."
          detail="Reading host CPU, memory, and active project footprint."
        />
      ) : error && !telemetry ? (
        <ErrorStateCard
          title="Could not read telemetry"
          cause={error}
          onRetry={() => void fetchTelemetry()}
        />
      ) : telemetry ? (
        <div className="task-mgr">
          {error && (
            <div className="modal-alert is-error" role="alert">
              <Icon name="error" size={18} />
              <span>{error}</span>
            </div>
          )}

          <section className="task-mgr-section" aria-label="System and runtime overview">
            <h3 className="task-mgr-section__title">Host System & Runtime</h3>
            <div className="telemetry-stat-grid">
              <div className="telemetry-stat-card">
                <span className="telemetry-stat-card__label">Operating System</span>
                <strong className="telemetry-stat-card__value">{telemetry.osName}</strong>
                <span className="telemetry-stat-card__hint">Ensemble v{telemetry.appVersion}</span>
              </div>
              <div className="telemetry-stat-card">
                <span className="telemetry-stat-card__label">Logical CPUs</span>
                <strong className="telemetry-stat-card__value">{telemetry.cpuCount} cores</strong>
                <span className="telemetry-stat-card__hint">Host thread capacity</span>
              </div>
              <div className="telemetry-stat-card">
                <span className="telemetry-stat-card__label">Ensemble Footprint</span>
                <strong className="telemetry-stat-card__value">
                  {formatBytes(telemetry.processMemoryBytes)}
                </strong>
                <span className="telemetry-stat-card__hint">
                  {telemetry.processes.length} active{" "}
                  {telemetry.processes.length === 1 ? "process" : "processes"}
                </span>
              </div>
              <div className="telemetry-stat-card">
                <span className="telemetry-stat-card__label">System RAM Used</span>
                <strong className="telemetry-stat-card__value">
                  {formatBytes(telemetry.usedMemoryBytes)} / {formatBytes(telemetry.totalMemoryBytes)}
                </strong>
                <div className="telemetry-stat-card__progress">
                  <M3ProgressBar
                    variant="linear"
                    styleMode="flat"
                    value={systemRamPercent}
                    label="Host memory usage"
                    showPercentage
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="task-mgr-section" aria-label="Project memory breakdown">
            <h3 className="task-mgr-section__title">Active Project Memory Breakdown</h3>
            <div className="telemetry-kv-grid">
              <div className="telemetry-kv">
                <span className="telemetry-kv__label">Loaded Chapters</span>
                <span className="telemetry-kv__value">{telemetry.loadedChapters}</span>
              </div>
              <div className="telemetry-kv">
                <span className="telemetry-kv__label">Offloaded Chapters</span>
                <span className="telemetry-kv__value">{telemetry.offloadedChapters}</span>
              </div>
              <div className="telemetry-kv">
                <span className="telemetry-kv__label">Autosaved Dirty Chapters</span>
                <span className="telemetry-kv__value">{telemetry.autosavedDirtyChapters}</span>
              </div>
              <div className="telemetry-kv">
                <span className="telemetry-kv__label">Active Chapter RAM</span>
                <span className="telemetry-kv__value">
                  {formatBytes(telemetry.activeChapterRamBytes)}
                </span>
              </div>
              <div className="telemetry-kv">
                <span className="telemetry-kv__label">Offloaded Disk Cache</span>
                <span className="telemetry-kv__value">
                  {formatBytes(telemetry.offloadedDiskBytes)}
                </span>
              </div>
              <div className="telemetry-kv">
                <span className="telemetry-kv__label">Work Skin CSS</span>
                <span className="telemetry-kv__value">
                  {formatBytes(telemetry.workSkinCssBytes)}
                </span>
              </div>
              <div className="telemetry-kv">
                <span className="telemetry-kv__label">Metadata & Snapshots</span>
                <span className="telemetry-kv__value">
                  {formatBytes(telemetry.metadataAndSnapshotsBytes)}
                </span>
              </div>
              <div className="telemetry-kv">
                <span className="telemetry-kv__label">Lore & Agentic Data</span>
                <span className="telemetry-kv__value">
                  {formatBytes(telemetry.loreAndAgenticBytes)}
                </span>
              </div>
            </div>
          </section>

          <section className="task-mgr-section" aria-label="Process table">
            <h3 className="task-mgr-section__title">Processes</h3>
            {telemetry.processes.length === 0 ? (
              <EmptyStateCard
                icon="memory"
                title="No process entries reported"
                description="The OS telemetry sampler did not return active child processes."
                compact
              />
            ) : (
              <div className="telemetry-table-wrap">
                <table className="telemetry-table">
                  <thead>
                    <tr>
                      <th scope="col">PID</th>
                      <th scope="col">Process</th>
                      <th scope="col">Status</th>
                      <th scope="col" className="is-numeric">
                        CPU %
                      </th>
                      <th scope="col" className="is-numeric">
                        Memory
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {telemetry.processes.map((proc) => (
                      <tr key={proc.pid}>
                        <td className="is-mono">{proc.pid}</td>
                        <td>{proc.name}</td>
                        <td>
                          <span className="status-pill">{proc.status}</span>
                        </td>
                        <td className="is-numeric is-mono">{proc.cpuPercent.toFixed(1)}%</td>
                        <td className="is-numeric is-mono">{formatBytes(proc.memoryBytes)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </ModalDialog>
  );
}
