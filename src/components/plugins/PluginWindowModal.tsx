import { useEffect, useId, useMemo, useState } from "react";
import { api, isTauriRuntime } from "../../lib/tauri";
import type {
  PluginExecutionResultDto,
  PluginWidgetDescriptorDto,
  PluginWindowDescriptorDto,
} from "../../types/ipc";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { M3LoadingIndicator } from "../ui/M3LoadingIndicator";
import { ModalDialog } from "../ui/ModalDialog";
import "../../styles/plugins.css";

export interface PluginWindowModalProps {
  windowData: PluginWindowDescriptorDto | null;
  open?: boolean;
  onClose: () => void;
  onWindowUpdate?: (nextWindow: PluginWindowDescriptorDto | null) => void;
  onExecutionResult?: (result: PluginExecutionResultDto) => void;
  onNotify?: (message: string, tone?: "info" | "success" | "warning" | "danger") => void;
}

interface FeedbackNotice {
  tone: "info" | "success" | "warning" | "danger";
  text: string;
}

function buildInitialValues(widgets: PluginWidgetDescriptorDto[]): Record<string, string> {
  const next: Record<string, string> = {};
  for (const widget of widgets) {
    if (widget.kind === "input" || widget.kind === "textarea") {
      next[widget.id] = widget.value ?? "";
    }
  }
  return next;
}

function formatWidgetFallbackLabel(id: string): string {
  return id
    .replace(/^(inp|txt|lbl|btn)_/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function PluginWindowModal({
  windowData,
  open,
  onClose,
  onWindowUpdate,
  onExecutionResult,
  onNotify,
}: PluginWindowModalProps) {
  const formIdPrefix = useId();
  const [localWindow, setLocalWindow] = useState<PluginWindowDescriptorDto | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busyWidgetId, setBusyWidgetId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackNotice | null>(null);
  const [logs, setLogs] = useState<string[]>([]);

  const effectiveWindow = localWindow ?? windowData;
  const isOpen = open ?? Boolean(effectiveWindow && effectiveWindow.visible);

  useEffect(() => {
    setLocalWindow(null);
    setFeedback(null);
    setLogs([]);
    setBusyWidgetId(null);
    if (windowData) {
      setValues(buildInitialValues(windowData.widgets));
    } else {
      setValues({});
    }
  }, [windowData]);

  const widgets = effectiveWindow?.widgets ?? [];
  const buttonWidgets = useMemo(
    () => widgets.filter((w) => w.kind === "button"),
    [widgets],
  );
  const fieldWidgets = useMemo(
    () => widgets.filter((w) => w.kind !== "button"),
    [widgets],
  );

  const handleFieldChange = (widgetId: string, nextValue: string) => {
    setValues((prev) => ({ ...prev, [widgetId]: nextValue }));
  };

  const handleButtonClick = async (widget: PluginWidgetDescriptorDto) => {
    if (!effectiveWindow || !widget.callback || busyWidgetId) return;
    setBusyWidgetId(widget.id);
    setFeedback(null);

    try {
      const result = await api.triggerPluginWidgetCallback(
        effectiveWindow.pluginId,
        widget.id,
        widget.callback,
        values,
      );

      onExecutionResult?.(result);

      if (result.logs.length > 0) {
        setLogs(result.logs);
      }

      if (result.quarantines.length > 0) {
        const q = result.quarantines[0];
        const msg = `${q.pluginName} quarantined: ${q.reason} (${q.targetUrl})`;
        setFeedback({ tone: "danger", text: msg });
        onNotify?.(msg, "danger");
      } else if (result.errors.length > 0) {
        const msg = result.errors.join(" ");
        setFeedback({ tone: "danger", text: msg });
        onNotify?.(msg, "danger");
      } else if (result.toastMessage) {
        setFeedback({ tone: "success", text: result.toastMessage });
        onNotify?.(result.toastMessage, "success");
      } else if (result.statusMessage) {
        setFeedback({ tone: "info", text: result.statusMessage });
        onNotify?.(result.statusMessage, "info");
      }

      if (result.openWindow) {
        setLocalWindow(result.openWindow);
        setValues((prev) => ({
          ...prev,
          ...buildInitialValues(result.openWindow?.widgets ?? []),
        }));
        onWindowUpdate?.(result.openWindow);
      } else if (isTauriRuntime()) {
        onWindowUpdate?.(null);
        onClose();
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setFeedback({ tone: "danger", text: message });
      onNotify?.(message, "danger");
    } finally {
      setBusyWidgetId(null);
    }
  };

  if (!effectiveWindow) return null;

  return (
    <ModalDialog
      open={isOpen}
      onClose={onClose}
      title={effectiveWindow.title || "Sandboxed Plugin"}
      subtitle={`Plugin ID: ${effectiveWindow.pluginId} · AST Sandbox UI`}
      icon="extension"
      size="md"
      className="plugin-window-modal"
      footer={
        <div className="plugin-window-modal__footer">
          <span className="plugin-window-modal__sandbox-tag">
            <Icon name="verified_user" size={14} />
            <span>Sandboxed .er UI · #![forbid(unsafe_code)]</span>
          </span>
          <div className="plugin-window-modal__footer-actions">
            {busyWidgetId && (
              <M3LoadingIndicator size="compact" contained={false} label="Running..." />
            )}
            <Button variant="outlined" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      }
    >
      <div className="plugin-window-modal__body">
        {feedback && (
          <div
            className={`plugin-window-modal__notice is-${feedback.tone}`}
            role={feedback.tone === "danger" ? "alert" : "status"}
          >
            <Icon
              name={
                feedback.tone === "danger"
                  ? "error"
                  : feedback.tone === "warning"
                    ? "warning"
                    : feedback.tone === "success"
                      ? "check_circle"
                      : "info"
              }
              size={16}
            />
            <span>{feedback.text}</span>
          </div>
        )}

        {fieldWidgets.length === 0 && buttonWidgets.length === 0 ? (
          <p className="plugin-window-modal__empty">
            This plugin window currently has no active controls.
          </p>
        ) : (
          <div className="plugin-window-modal__widgets">
            {fieldWidgets.map((widget) => {
              const fieldId = `${formIdPrefix}-${widget.id}`;
              if (widget.kind === "label") {
                return (
                  <p key={widget.id} className="plugin-window-modal__label-widget">
                    {widget.text}
                  </p>
                );
              }

              if (widget.kind === "input") {
                return (
                  <div key={widget.id} className="plugin-window-modal__field">
                    <label htmlFor={fieldId} className="plugin-window-modal__field-label">
                      {widget.text || formatWidgetFallbackLabel(widget.id)}
                    </label>
                    <input
                      id={fieldId}
                      type="text"
                      className="plugin-window-modal__input"
                      value={values[widget.id] ?? ""}
                      onChange={(e) => handleFieldChange(widget.id, e.target.value)}
                      disabled={busyWidgetId !== null}
                    />
                  </div>
                );
              }

              if (widget.kind === "textarea") {
                return (
                  <div key={widget.id} className="plugin-window-modal__field">
                    <label htmlFor={fieldId} className="plugin-window-modal__field-label">
                      {widget.text || formatWidgetFallbackLabel(widget.id)}
                    </label>
                    <textarea
                      id={fieldId}
                      rows={5}
                      className="plugin-window-modal__textarea"
                      value={values[widget.id] ?? ""}
                      onChange={(e) => handleFieldChange(widget.id, e.target.value)}
                      disabled={busyWidgetId !== null}
                    />
                  </div>
                );
              }

              return null;
            })}

            {buttonWidgets.length > 0 && (
              <div className="plugin-window-modal__actions">
                {buttonWidgets.map((widget, index) => (
                  <Button
                    key={widget.id}
                    variant={index === 0 ? "primary" : "tonal"}
                    size="md"
                    disabled={busyWidgetId !== null || !widget.callback}
                    onClick={() => void handleButtonClick(widget)}
                  >
                    {busyWidgetId === widget.id ? "Running..." : widget.text || "Run Action"}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}

        {logs.length > 0 && (
          <div className="plugin-window-modal__logs" aria-label="Plugin execution logs">
            <div className="plugin-window-modal__logs-title">Sandbox Log</div>
            <ul className="plugin-window-modal__logs-list">
              {logs.map((entry, idx) => (
                <li key={`${idx}-${entry}`}>{entry}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
