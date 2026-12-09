import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { api } from "../../lib/tauri";
import type {
  PluginExecutionResultDto,
  PluginWidgetDescriptorDto,
  PluginWindowDescriptorDto,
} from "../../types/ipc";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { M3LoadingIndicator } from "../ui/M3LoadingIndicator";
import "../../styles/plugins.css";

export interface PluginFloatingSession {
  window: PluginWindowDescriptorDto;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  minimized: boolean;
  pinned: boolean;
}

export interface PluginWindowsLayerProps {
  sessions: PluginFloatingSession[];
  onCloseSession: (pluginId: string) => void;
  onFocusSession: (pluginId: string) => void;
  onMinimizeSession: (pluginId: string, minimized: boolean) => void;
  onTogglePinSession: (pluginId: string, pinned: boolean) => void;
  onMoveSession: (pluginId: string, x: number, y: number) => void;
  onResizeSession: (pluginId: string, width: number, height: number) => void;
  onUpdateSessionWindow: (
    pluginId: string,
    nextWindow: PluginWindowDescriptorDto,
  ) => void;
  onExecutionResult?: (result: PluginExecutionResultDto) => void;
  onNotify?: (
    message: string,
    tone?: "info" | "success" | "warning" | "danger",
  ) => void;
}

export interface PluginWindowModalProps {
  windowData: PluginWindowDescriptorDto | null;
  open?: boolean;
  onClose: () => void;
  onWindowUpdate?: (nextWindow: PluginWindowDescriptorDto | null) => void;
  onExecutionResult?: (result: PluginExecutionResultDto) => void;
  onNotify?: (
    message: string,
    tone?: "info" | "success" | "warning" | "danger",
  ) => void;
}

interface FeedbackNotice {
  tone: "info" | "success" | "warning" | "danger";
  text: string;
}

function buildInitialValues(
  widgets: PluginWidgetDescriptorDto[],
): Record<string, string> {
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

interface FloatingPluginCardProps {
  session: PluginFloatingSession;
  isTopmost: boolean;
  onClose: (pluginId: string) => void;
  onFocus: (pluginId: string) => void;
  onMinimize: (pluginId: string, minimized: boolean) => void;
  onTogglePin: (pluginId: string, pinned: boolean) => void;
  onMove: (pluginId: string, x: number, y: number) => void;
  onResize: (pluginId: string, width: number, height: number) => void;
  onUpdateWindow: (
    pluginId: string,
    nextWindow: PluginWindowDescriptorDto,
  ) => void;
  onExecutionResult?: (result: PluginExecutionResultDto) => void;
  onNotify?: (
    message: string,
    tone?: "info" | "success" | "warning" | "danger",
  ) => void;
}

function FloatingPluginCard({
  session,
  isTopmost,
  onClose,
  onFocus,
  onMinimize,
  onTogglePin,
  onMove,
  onResize,
  onUpdateWindow,
  onExecutionResult,
  onNotify,
}: FloatingPluginCardProps) {
  const formIdPrefix = useId();
  const effectiveWindow = session.window;
  const pluginId = effectiveWindow.pluginId;

  const [values, setValues] = useState<Record<string, string>>(() =>
    buildInitialValues(effectiveWindow.widgets),
  );
  const [busyWidgetId, setBusyWidgetId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackNotice | null>(null);
  const [logs, setLogs] = useState<string[]>([]);

  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setValues((prev) => ({
      ...prev,
      ...buildInitialValues(effectiveWindow.widgets),
    }));
  }, [effectiveWindow.widgets]);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  const widgets = effectiveWindow.widgets ?? [];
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

  const handleTitlebarPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("button")) return;
    event.preventDefault();
    onFocus(pluginId);

    const startX = event.clientX;
    const startY = event.clientY;
    const origX = session.x;
    const origY = session.y;

    const onPointerMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      const maxX = Math.max(24, window.innerWidth - 180);
      const maxY = Math.max(48, window.innerHeight - 72);
      const nextX = Math.min(maxX, Math.max(8, Math.round(origX + dx)));
      const nextY = Math.min(maxY, Math.max(44, Math.round(origY + dy)));
      onMove(pluginId, nextX, nextY);
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", cleanup);
      dragCleanupRef.current = null;
    };

    dragCleanupRef.current?.();
    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", cleanup);
  };

  const handleResizePointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    onFocus(pluginId);

    const startX = event.clientX;
    const startY = event.clientY;
    const origW = session.width;
    const origH = session.height;

    const onPointerMove = (moveEvent: PointerEvent) => {
      const maxW = Math.min(780, window.innerWidth - session.x - 12);
      const maxH = Math.min(720, window.innerHeight - session.y - 36);
      const nextW = Math.min(
        Math.max(320, maxW),
        Math.max(320, Math.round(origW + (moveEvent.clientX - startX))),
      );
      const nextH = Math.min(
        Math.max(220, maxH),
        Math.max(220, Math.round(origH + (moveEvent.clientY - startY))),
      );
      onResize(pluginId, nextW, nextH);
    };

    const cleanup = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", cleanup);
      dragCleanupRef.current = null;
    };

    dragCleanupRef.current?.();
    dragCleanupRef.current = cleanup;
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", cleanup);
  };

  const handleButtonClick = async (widget: PluginWidgetDescriptorDto) => {
    if (!widget.callback || busyWidgetId) return;
    setBusyWidgetId(widget.id);
    setFeedback(null);

    try {
      const result = await api.triggerPluginWidgetCallback(
        pluginId,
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
        if (!result.openWindow.visible) {
          if (!session.pinned) {
            onClose(pluginId);
          }
        } else {
          setValues((prev) => ({
            ...prev,
            ...buildInitialValues(result.openWindow?.widgets ?? []),
          }));
          onUpdateWindow(pluginId, result.openWindow);
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setFeedback({ tone: "danger", text: message });
      onNotify?.(message, "danger");
    } finally {
      setBusyWidgetId(null);
    }
  };

  return (
    <section
      className={`plugin-floating-window${isTopmost ? " is-focused" : ""}${session.minimized ? " is-minimized" : ""}`}
      role="dialog"
      aria-modal="false"
      aria-label={effectiveWindow.title || "Sandboxed Plugin"}
      style={{
        left: `${session.x}px`,
        top: `${session.y}px`,
        width: `${session.width}px`,
        height: session.minimized ? "auto" : `${session.height}px`,
        zIndex: session.zIndex,
      }}
      onPointerDown={() => onFocus(pluginId)}
    >
      <header
        className="plugin-floating-titlebar"
        onPointerDown={handleTitlebarPointerDown}
        onDoubleClick={(e) => {
          if (!(e.target as HTMLElement)?.closest("button")) {
            onMinimize(pluginId, !session.minimized);
          }
        }}
      >
        <div className="plugin-floating-titlebar__left">
          <Icon name="extension" size={16} />
          <div className="plugin-floating-titlebar__titles">
            <h3 className="plugin-floating-titlebar__title">
              {effectiveWindow.title || "Sandboxed Plugin"}
            </h3>
            <span className="plugin-floating-titlebar__sub">{pluginId}</span>
          </div>
        </div>

        <div className="plugin-floating-titlebar__controls">
          <button
            type="button"
            className={`plugin-floating-win-btn${session.pinned ? " is-pinned" : ""}`}
            aria-label={
              session.pinned
                ? `Unpin ${effectiveWindow.title}`
                : `Pin ${effectiveWindow.title} to keep open`
            }
            aria-pressed={session.pinned}
            title={
              session.pinned
                ? "Unpin window (allow closing)"
                : "Pin window (prevent accidental close)"
            }
            onClick={() => onTogglePin(pluginId, !session.pinned)}
          >
            <Icon name="push_pin" size={14} filled={session.pinned} />
          </button>
          <button
            type="button"
            className="plugin-floating-win-btn"
            aria-label={
              session.minimized
                ? `Expand ${effectiveWindow.title}`
                : `Collapse ${effectiveWindow.title} to titlebar`
            }
            aria-expanded={!session.minimized}
            title={session.minimized ? "Expand window" : "Collapse to titlebar"}
            onClick={() => onMinimize(pluginId, !session.minimized)}
          >
            <Icon name={session.minimized ? "expand_more" : "remove"} size={15} />
          </button>
          <button
            type="button"
            className="plugin-floating-win-btn is-close"
            aria-label={`Close ${effectiveWindow.title}`}
            title={
              session.pinned
                ? "Unpin window before closing"
                : "Close plugin window"
            }
            disabled={session.pinned}
            onClick={() => onClose(pluginId)}
          >
            <Icon name="close" size={15} />
          </button>
        </div>
      </header>

      {!session.minimized && (
        <>
          <div className="plugin-floating-body">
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
                  <p
                    key={widget.id}
                    className="plugin-window-modal__label-widget"
                  >
                    {widget.text}
                  </p>
                );
              }

              if (widget.kind === "input") {
                return (
                  <div key={widget.id} className="plugin-window-modal__field">
                    <label
                      htmlFor={fieldId}
                      className="plugin-window-modal__field-label"
                    >
                      {widget.text || formatWidgetFallbackLabel(widget.id)}
                    </label>
                    <input
                      id={fieldId}
                      type="text"
                      className="plugin-window-modal__input"
                      value={values[widget.id] ?? ""}
                      onChange={(e) =>
                        handleFieldChange(widget.id, e.target.value)
                      }
                      disabled={busyWidgetId !== null}
                    />
                  </div>
                );
              }

              if (widget.kind === "textarea") {
                return (
                  <div key={widget.id} className="plugin-window-modal__field">
                    <label
                      htmlFor={fieldId}
                      className="plugin-window-modal__field-label"
                    >
                      {widget.text || formatWidgetFallbackLabel(widget.id)}
                    </label>
                    <textarea
                      id={fieldId}
                      rows={4}
                      className="plugin-window-modal__textarea"
                      value={values[widget.id] ?? ""}
                      onChange={(e) =>
                        handleFieldChange(widget.id, e.target.value)
                      }
                      disabled={busyWidgetId !== null}
                    />
                  </div>
                );
              }

              return null;
            })}

            {buttonWidgets.length > 0 && (
              <div className="plugin-window-modal__actions">
                {buttonWidgets.map((btn) => (
                  <Button
                    key={btn.id}
                    variant="primary"
                    size="sm"
                    icon="play_arrow"
                    disabled={busyWidgetId !== null || !btn.callback}
                    onClick={() => void handleButtonClick(btn)}
                  >
                    {busyWidgetId === btn.id
                      ? "Running..."
                      : btn.text || formatWidgetFallbackLabel(btn.id)}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}

        {logs.length > 0 && (
          <div className="plugin-window-modal__logs">
            <div className="plugin-window-modal__logs-title">Sandbox Log</div>
            <ul className="plugin-window-modal__logs-list">
              {logs.map((entry, idx) => (
                <li key={`${idx}-${entry}`}>{entry}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <footer className="plugin-floating-footer">
        <span className="plugin-window-modal__sandbox-tag">
          <Icon name="verified_user" size={14} />
          <span>AST Sandbox · #![forbid(unsafe_code)]</span>
        </span>
        {busyWidgetId && (
          <M3LoadingIndicator
            size="compact"
            contained={false}
            label="Running..."
          />
        )}
      </footer>

      <div
        className="plugin-floating-resize-handle"
        aria-hidden="true"
        onPointerDown={handleResizePointerDown}
      />
        </>
      )}
    </section>
  );
}

export function PluginWindowsLayer({
  sessions,
  onCloseSession,
  onFocusSession,
  onMinimizeSession,
  onTogglePinSession,
  onMoveSession,
  onResizeSession,
  onUpdateSessionWindow,
  onExecutionResult,
  onNotify,
}: PluginWindowsLayerProps) {
  if (sessions.length === 0) return null;

  const topZ = sessions.reduce(
    (max, s) => (s.zIndex > max ? s.zIndex : max),
    0,
  );

  return (
    <div className="plugin-floating-layer" aria-live="off">
      {sessions.map((session) => (
        <FloatingPluginCard
          key={session.window.pluginId}
          session={session}
          isTopmost={session.zIndex === topZ}
          onClose={onCloseSession}
          onFocus={onFocusSession}
          onMinimize={onMinimizeSession}
          onTogglePin={onTogglePinSession}
          onMove={onMoveSession}
          onResize={onResizeSession}
          onUpdateWindow={onUpdateSessionWindow}
          onExecutionResult={onExecutionResult}
          onNotify={onNotify}
        />
      ))}
    </div>
  );
}

export function PluginWindowModal({
  windowData,
  open,
  onClose,
  onWindowUpdate,
  onExecutionResult,
  onNotify,
}: PluginWindowModalProps) {
  const [pos, setPos] = useState({ x: 160, y: 90, width: 440, height: 400 });
  const [minimized, setMinimized] = useState(false);
  const [pinned, setPinned] = useState(false);
  const isOpen = open ?? Boolean(windowData && windowData.visible);

  if (!isOpen || !windowData) return null;

  return (
    <PluginWindowsLayer
      sessions={[
        {
          window: windowData,
          x: pos.x,
          y: pos.y,
          width: pos.width,
          height: pos.height,
          zIndex: 80,
          minimized,
          pinned,
        },
      ]}
      onCloseSession={() => {
        if (!pinned) onClose();
      }}
      onFocusSession={() => {}}
      onMinimizeSession={(_, next) => setMinimized(next)}
      onTogglePinSession={(_, next) => setPinned(next)}
      onMoveSession={(_, x, y) => setPos((p) => ({ ...p, x, y }))}
      onResizeSession={(_, width, height) =>
        setPos((p) => ({ ...p, width, height }))
      }
      onUpdateSessionWindow={(_, nextWin) => onWindowUpdate?.(nextWin)}
      onExecutionResult={onExecutionResult}
      onNotify={onNotify}
    />
  );
}
