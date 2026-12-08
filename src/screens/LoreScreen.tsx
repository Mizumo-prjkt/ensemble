import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { api } from "../lib/tauri";
import type {
  LoreGraphConnectorDto,
  LoreGraphNodeDto,
  LoreWorkspaceDto,
} from "../types/ipc";
import { Button } from "../components/ui/Button";
import { Icon } from "../components/ui/Icon";
import { SelectField, type SelectOption } from "../components/ui/SelectField";
import { EmptyStateCard, ErrorStateCard, LoadingStateCard } from "../components/ui/StateCards";

export interface LoreScreenProps {
  hasProject: boolean;
  projectTitle?: string;
  onBack: () => void;
  onWorkspaceDirty?: () => void;
}

type LoreTabId = "entities" | "timeline" | "conflicts" | "graph";

const LORE_TABS: { id: LoreTabId; label: string; icon: string }[] = [
  { id: "entities", label: "Entities", icon: "category" },
  { id: "timeline", label: "Timeline", icon: "timeline" },
  { id: "conflicts", label: "Conflicts", icon: "warning" },
  { id: "graph", label: "Lore Graph", icon: "account_tree" },
];

const ENTITY_CATEGORY_OPTIONS: SelectOption[] = [
  { value: "Location", label: "Location" },
  { value: "Character", label: "Character" },
  { value: "Faction", label: "Faction" },
  { value: "Item", label: "Item" },
  { value: "Concept", label: "Concept" },
  { value: "Event", label: "Event" },
];

function computeConnectorEndpoints(
  fromNode: LoreGraphNodeDto,
  toNode: LoreGraphNodeDto,
): { x1: number; y1: number; x2: number; y2: number; mx: number; my: number } {
  const cx1 = fromNode.x + fromNode.width / 2;
  const cy1 = fromNode.y + fromNode.height / 2;
  const cx2 = toNode.x + toNode.width / 2;
  const cy2 = toNode.y + toNode.height / 2;

  const dx = cx2 - cx1;
  const dy = cy2 - cy1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;

  const padStart = Math.min(fromNode.width, fromNode.height) * 0.42;
  const padEnd = Math.min(toNode.width, toNode.height) * 0.46;

  const x1 = cx1 + ux * padStart;
  const y1 = cy1 + uy * padStart;
  const x2 = cx2 - ux * padEnd;
  const y2 = cy2 - uy * padEnd;

  return {
    x1,
    y1,
    x2,
    y2,
    mx: (x1 + x2) / 2,
    my: (y1 + y2) / 2,
  };
}

export function LoreScreen({
  hasProject,
  projectTitle,
  onBack,
  onWorkspaceDirty,
}: LoreScreenProps) {
  const baseId = useId();
  const [activeTab, setActiveTab] = useState<LoreTabId>("entities");

  const [lore, setLore] = useState<LoreWorkspaceDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");

  // Entity form state
  const [entName, setEntName] = useState("");
  const [entCategory, setEntCategory] = useState("Location");
  const [entDescription, setEntDescription] = useState("");
  const [entTags, setEntTags] = useState("");
  const [addingEntity, setAddingEntity] = useState(false);
  const [deletingEntityId, setDeletingEntityId] = useState<string | null>(null);

  // Timeline form state
  const [evTitle, setEvTitle] = useState("");
  const [evEra, setEvEra] = useState("");
  const [evSummary, setEvSummary] = useState("");
  const [evImpact, setEvImpact] = useState("");
  const [addingEvent, setAddingEvent] = useState(false);

  // Lore Graph DSL + interactive SVG canvas state
  const [dslDraft, setDslDraft] = useState("");
  const [applyingDsl, setApplyingDsl] = useState(false);
  const [dslError, setDslError] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const loadLore = useCallback(async () => {
    if (!hasProject) {
      setLore(null);
      return;
    }
    setLoading(true);
    setLoadError("");
    try {
      const data = await api.getLoreWorkspace();
      setLore(data);
      setDslDraft(data.graph.rawDsl);
      setDslError("");
      if (data.graph.nodes.length > 0) {
        setSelectedNodeId((prev) =>
          prev && data.graph.nodes.some((n) => n.id === prev) ? prev : data.graph.nodes[0].id,
        );
      } else {
        setSelectedNodeId(null);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : String(err || "Could not load Lore workspace."),
      );
    } finally {
      setLoading(false);
    }
  }, [hasProject]);

  useEffect(() => {
    void loadLore();
  }, [loadLore]);

  const handleTabKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const idx = LORE_TABS.findIndex((t) => t.id === activeTab);
    if (event.key === "ArrowRight") {
      event.preventDefault();
      setActiveTab(LORE_TABS[(idx + 1) % LORE_TABS.length].id);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      setActiveTab(LORE_TABS[(idx - 1 + LORE_TABS.length) % LORE_TABS.length].id);
    }
  };

  const handleAddEntity = async (event: FormEvent) => {
    event.preventDefault();
    if (addingEntity) return;
    const trimmedName = entName.trim();
    if (!trimmedName) {
      setActionError("Entity name cannot be empty.");
      return;
    }

    setAddingEntity(true);
    setActionError("");
    try {
      const tags = entTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const updated = await api.addLoreEntity(
        trimmedName,
        entCategory,
        entDescription.trim(),
        tags,
      );
      setLore(updated);
      setEntName("");
      setEntDescription("");
      setEntTags("");
      onWorkspaceDirty?.();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : String(err || "Could not add lore entity."),
      );
    } finally {
      setAddingEntity(false);
    }
  };

  const handleDeleteEntity = async (id: string) => {
    if (deletingEntityId) return;
    setDeletingEntityId(id);
    setActionError("");
    try {
      const updated = await api.deleteLoreEntity(id);
      setLore(updated);
      onWorkspaceDirty?.();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : String(err || "Could not delete lore entity."),
      );
    } finally {
      setDeletingEntityId(null);
    }
  };

  const handleAddEvent = async (event: FormEvent) => {
    event.preventDefault();
    if (addingEvent) return;
    const trimmedTitle = evTitle.trim();
    if (!trimmedTitle) {
      setActionError("Timeline event title cannot be empty.");
      return;
    }

    setAddingEvent(true);
    setActionError("");
    try {
      const updated = await api.addLoreHistoryEvent(
        trimmedTitle,
        evEra.trim(),
        evSummary.trim(),
        evImpact.trim(),
      );
      setLore(updated);
      setEvTitle("");
      setEvEra("");
      setEvSummary("");
      setEvImpact("");
      onWorkspaceDirty?.();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : String(err || "Could not add timeline event."),
      );
    } finally {
      setAddingEvent(false);
    }
  };

  const handleApplyDsl = async () => {
    if (applyingDsl) return;
    setApplyingDsl(true);
    setDslError("");
    try {
      const updated = await api.updateLoreGraphDsl(dslDraft);
      setLore(updated);
      setDslDraft(updated.graph.rawDsl);
      if (updated.graph.nodes.length > 0) {
        setSelectedNodeId((prev) =>
          prev && updated.graph.nodes.some((n) => n.id === prev)
            ? prev
            : updated.graph.nodes[0].id,
        );
      } else {
        setSelectedNodeId(null);
      }
      onWorkspaceDirty?.();
    } catch (err) {
      setDslError(
        err instanceof Error ? err.message : String(err || "Could not parse .grph DSL."),
      );
    } finally {
      setApplyingDsl(false);
    }
  };

  const graphNodesById = useMemo(() => {
    const map = new Map<string, LoreGraphNodeDto>();
    lore?.graph.nodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [lore?.graph.nodes]);

  const svgViewBox = useMemo(() => {
    const nodes = lore?.graph.nodes ?? [];
    if (nodes.length === 0) {
      return { minX: 0, minY: 0, width: 720, height: 420 };
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    nodes.forEach((n) => {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    });
    const pad = 64;
    const baseW = Math.max(640, maxX - minX + pad * 2);
    const baseH = Math.max(380, maxY - minY + pad * 2);
    const scaledW = baseW / zoom;
    const scaledH = baseH / zoom;
    const cx = minX - pad + baseW / 2;
    const cy = minY - pad + baseH / 2;
    return {
      minX: cx - scaledW / 2,
      minY: cy - scaledH / 2,
      width: scaledW,
      height: scaledH,
    };
  }, [lore?.graph.nodes, zoom]);

  const selectedNode = selectedNodeId ? graphNodesById.get(selectedNodeId) ?? null : null;

  return (
    <section className="lore-screen" aria-label="Lore and Notes workspace">
      <header className="lore-screen__header">
        <div className="lore-screen__header-left">
          <Button variant="text" size="sm" icon="arrow_back" onClick={onBack}>
            Back to Editor
          </Button>
          <span className="lore-screen__divider" aria-hidden="true" />
          <div className="lore-screen__title-group">
            <Icon name="account_tree" size={20} className="lore-screen__icon" />
            <div>
              <h1 className="lore-screen__title">Lore & Notes</h1>
              {projectTitle && (
                <p className="lore-screen__subtitle">{projectTitle}</p>
              )}
            </div>
          </div>
        </div>

        <div
          className="editor-mode-track"
          role="tablist"
          aria-label="Lore sections"
          onKeyDown={handleTabKeyDown}
        >
          {LORE_TABS.map((tab) => {
            const isSelected = activeTab === tab.id;
            const badgeCount =
              tab.id === "entities"
                ? lore?.entities.length
                : tab.id === "timeline"
                  ? lore?.historyEvents.length
                  : tab.id === "conflicts"
                    ? lore?.conflicts.length
                    : lore?.graph.nodes.length;

            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`${baseId}-tab-${tab.id}`}
                aria-selected={isSelected}
                aria-controls={`${baseId}-panel-${tab.id}`}
                className={`editor-mode-tab${isSelected ? " is-active" : ""}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <Icon name={tab.icon} size={15} />
                <span>{tab.label}</span>
                {lore && badgeCount !== undefined && (
                  <span className="lore-tab-count">{badgeCount}</span>
                )}
              </button>
            );
          })}
        </div>
      </header>

      <div className="lore-screen__body">
        {!hasProject ? (
          <div className="lore-screen__center-state">
            <EmptyStateCard
              icon="folder_off"
              title="No active project open"
              description="Open or create a project to manage Lore entities, timeline events, conflicts, and the Lore Graph."
              actionLabel="Back to Editor"
              actionIcon="arrow_back"
              onAction={onBack}
            />
          </div>
        ) : loading && !lore ? (
          <div className="lore-screen__center-state">
            <LoadingStateCard
              title="Loading Lore workspace..."
              detail="Reading entities, timeline events, continuity checks, and .grph topology."
            />
          </div>
        ) : loadError && !lore ? (
          <div className="lore-screen__center-state">
            <ErrorStateCard
              title="Could not load Lore workspace"
              cause={loadError}
              onRetry={() => void loadLore()}
            />
          </div>
        ) : lore ? (
          <>
            {actionError && (
              <div className="modal-alert is-error lore-screen__alert" role="alert">
                <Icon name="error" size={18} />
                <span>{actionError}</span>
              </div>
            )}

            {activeTab === "entities" && (
              <div
                id={`${baseId}-panel-entities`}
                role="tabpanel"
                aria-labelledby={`${baseId}-tab-entities`}
                className="lore-two-col"
              >
                <div className="lore-list-col">
                  <div className="lore-col-header">
                    <h2 className="lore-col-header__title">
                      Worldbuilding Entities ({lore.entities.length})
                    </h2>
                  </div>

                  {lore.entities.length === 0 ? (
                    <EmptyStateCard
                      icon="category"
                      title="No lore entities yet"
                      description="Add characters, locations, factions, or items using the form on the right."
                    />
                  ) : (
                    <div className="lore-card-list" role="list">
                      {lore.entities.map((entity) => (
                        <article key={entity.id} className="lore-card" role="listitem">
                          <div className="lore-card__header">
                            <div className="lore-card__title-group">
                              <h3 className="lore-card__title">{entity.name}</h3>
                              <span className="status-pill">{entity.category}</span>
                            </div>
                            <Button
                              variant="icon"
                              size="sm"
                              icon="delete"
                              aria-label={`Delete ${entity.name}`}
                              disabled={deletingEntityId === entity.id}
                              onClick={() => void handleDeleteEntity(entity.id)}
                            />
                          </div>
                          {entity.description && (
                            <p className="lore-card__body">{entity.description}</p>
                          )}
                          {(entity.tags.length > 0 || entity.chaptersReferenced.length > 0) && (
                            <div className="lore-card__footer">
                              {entity.tags.map((tag) => (
                                <span key={tag} className="tag-chip">
                                  {tag}
                                </span>
                              ))}
                              {entity.chaptersReferenced.map((ch) => (
                                <span key={ch} className="tag-chip is-muted">
                                  Ch. {ch}
                                </span>
                              ))}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </div>

                <aside className="lore-form-col" aria-label="Add lore entity">
                  <form className="lore-panel-form" onSubmit={handleAddEntity}>
                    <h2 className="lore-panel-form__title">Add Lore Entity</h2>

                    <div className="form-field">
                      <label htmlFor={`${baseId}-ent-name`} className="form-field__label">
                        Entity Name
                      </label>
                      <input
                        id={`${baseId}-ent-name`}
                        type="text"
                        className="form-input"
                        value={entName}
                        onChange={(e) => setEntName(e.target.value)}
                        placeholder="Pier 4 Boathouse"
                        disabled={addingEntity}
                      />
                    </div>

                    <SelectField
                      id={`${baseId}-ent-cat`}
                      label="Category"
                      value={entCategory}
                      options={ENTITY_CATEGORY_OPTIONS}
                      onChange={setEntCategory}
                      disabled={addingEntity}
                    />

                    <div className="form-field">
                      <label htmlFor={`${baseId}-ent-desc`} className="form-field__label">
                        Description
                      </label>
                      <textarea
                        id={`${baseId}-ent-desc`}
                        rows={4}
                        className="form-textarea"
                        value={entDescription}
                        onChange={(e) => setEntDescription(e.target.value)}
                        placeholder="Key lore details, appearance, or role in the story"
                        disabled={addingEntity}
                      />
                    </div>

                    <div className="form-field">
                      <label htmlFor={`${baseId}-ent-tags`} className="form-field__label">
                        Tags (comma-separated)
                      </label>
                      <input
                        id={`${baseId}-ent-tags`}
                        type="text"
                        className="form-input"
                        value={entTags}
                        onChange={(e) => setEntTags(e.target.value)}
                        placeholder="harbor, setting, act-1"
                        disabled={addingEntity}
                      />
                    </div>

                    <Button
                      type="submit"
                      variant="primary"
                      icon="add"
                      disabled={addingEntity}
                      fullWidth
                    >
                      {addingEntity ? "Adding Entity..." : "Add Entity"}
                    </Button>
                  </form>
                </aside>
              </div>
            )}

            {activeTab === "timeline" && (
              <div
                id={`${baseId}-panel-timeline`}
                role="tabpanel"
                aria-labelledby={`${baseId}-tab-timeline`}
                className="lore-two-col"
              >
                <div className="lore-list-col">
                  <div className="lore-col-header">
                    <h2 className="lore-col-header__title">
                      Story Timeline ({lore.historyEvents.length})
                    </h2>
                  </div>

                  {lore.historyEvents.length === 0 ? (
                    <EmptyStateCard
                      icon="timeline"
                      title="No timeline events recorded"
                      description="Add backstory milestones or plot events to keep story chronology consistent."
                    />
                  ) : (
                    <div className="lore-card-list" role="list">
                      {lore.historyEvents.map((ev) => (
                        <article key={ev.id} className="lore-card" role="listitem">
                          <div className="lore-card__header">
                            <div className="lore-card__title-group">
                              <h3 className="lore-card__title">{ev.title}</h3>
                              {ev.eraOrDate && (
                                <span className="status-pill">{ev.eraOrDate}</span>
                              )}
                            </div>
                            <span className="tag-chip is-muted">Chapter {ev.storyChapter}</span>
                          </div>
                          {ev.summary && <p className="lore-card__body">{ev.summary}</p>}
                          {ev.impact && (
                            <p className="lore-card__impact">
                              <strong>Story impact:</strong> {ev.impact}
                            </p>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </div>

                <aside className="lore-form-col" aria-label="Add timeline event">
                  <form className="lore-panel-form" onSubmit={handleAddEvent}>
                    <h2 className="lore-panel-form__title">Add Timeline Event</h2>

                    <div className="form-field">
                      <label htmlFor={`${baseId}-ev-title`} className="form-field__label">
                        Event Title
                      </label>
                      <input
                        id={`${baseId}-ev-title`}
                        type="text"
                        className="form-input"
                        value={evTitle}
                        onChange={(e) => setEvTitle(e.target.value)}
                        placeholder="The Autumn Storm"
                        disabled={addingEvent}
                      />
                    </div>

                    <div className="form-field">
                      <label htmlFor={`${baseId}-ev-era`} className="form-field__label">
                        Era / Date
                      </label>
                      <input
                        id={`${baseId}-ev-era`}
                        type="text"
                        className="form-input"
                        value={evEra}
                        onChange={(e) => setEvEra(e.target.value)}
                        placeholder="Three years prior"
                        disabled={addingEvent}
                      />
                    </div>

                    <div className="form-field">
                      <label htmlFor={`${baseId}-ev-summary`} className="form-field__label">
                        Summary
                      </label>
                      <textarea
                        id={`${baseId}-ev-summary`}
                        rows={3}
                        className="form-textarea"
                        value={evSummary}
                        onChange={(e) => setEvSummary(e.target.value)}
                        placeholder="What happened during this event?"
                        disabled={addingEvent}
                      />
                    </div>

                    <div className="form-field">
                      <label htmlFor={`${baseId}-ev-impact`} className="form-field__label">
                        Impact on Plot
                      </label>
                      <textarea
                        id={`${baseId}-ev-impact`}
                        rows={3}
                        className="form-textarea"
                        value={evImpact}
                        onChange={(e) => setEvImpact(e.target.value)}
                        placeholder="How does this shape current character motivations or constraints?"
                        disabled={addingEvent}
                      />
                    </div>

                    <Button
                      type="submit"
                      variant="primary"
                      icon="add"
                      disabled={addingEvent}
                      fullWidth
                    >
                      {addingEvent ? "Adding Event..." : "Add Event"}
                    </Button>
                  </form>
                </aside>
              </div>
            )}

            {activeTab === "conflicts" && (
              <div
                id={`${baseId}-panel-conflicts`}
                role="tabpanel"
                aria-labelledby={`${baseId}-tab-conflicts`}
                className="lore-conflicts-pane"
              >
                <div className="lore-col-header">
                  <h2 className="lore-col-header__title">
                    Continuity Conflicts ({lore.conflicts.length})
                  </h2>
                </div>

                {lore.conflicts.length === 0 ? (
                  <EmptyStateCard
                    icon="verified"
                    title="No continuity conflicts"
                    description="No continuity conflicts recorded yet."
                  />
                ) : (
                  <div className="lore-card-list" role="list">
                    {lore.conflicts.map((conflict) => {
                      const sevLower = conflict.severity.toLowerCase();
                      const sevTone =
                        sevLower.includes("high") || sevLower.includes("err")
                          ? "is-danger"
                          : sevLower.includes("warn") || sevLower.includes("med")
                            ? "is-warning"
                            : "";
                      return (
                        <article key={conflict.id} className="lore-card" role="listitem">
                          <div className="lore-card__header">
                            <div className="lore-card__title-group">
                              <Icon
                                name={sevTone === "is-danger" ? "error" : "warning"}
                                size={18}
                                className={`lore-conflict-icon ${sevTone}`}
                              />
                              <h3 className="lore-card__title">{conflict.title}</h3>
                            </div>
                            <div className="lore-card__badges">
                              <span className={`status-pill ${sevTone}`}>{conflict.severity}</span>
                              <span className="status-pill">{conflict.status}</span>
                            </div>
                          </div>
                          <p className="lore-card__body">{conflict.description}</p>
                          <div className="lore-card__footer">
                            <span className="tag-chip is-muted">
                              Chapter {conflict.chapterA} vs Chapter {conflict.chapterB}
                            </span>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeTab === "graph" && (
              <div
                id={`${baseId}-panel-graph`}
                role="tabpanel"
                aria-labelledby={`${baseId}-tab-graph`}
                className="lore-graph-split"
              >
                <div className="lore-graph-canvas-pane">
                  <div className="lore-graph-toolbar">
                    <div className="lore-graph-toolbar__meta">
                      <h2 className="lore-col-header__title">
                        {lore.graph.title || "Lore Graph"}
                      </h2>
                      <span className="lore-graph-toolbar__counts">
                        {lore.graph.nodes.length}{" "}
                        {lore.graph.nodes.length === 1 ? "node" : "nodes"},{" "}
                        {lore.graph.connectors.length}{" "}
                        {lore.graph.connectors.length === 1 ? "edge" : "edges"}
                      </span>
                    </div>
                    <div className="lore-graph-toolbar__controls">
                      <Button
                        variant="icon"
                        size="sm"
                        icon="zoom_out"
                        aria-label="Zoom out graph"
                        onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
                      />
                      <span className="lore-graph-zoom-pct">{Math.round(zoom * 100)}%</span>
                      <Button
                        variant="icon"
                        size="sm"
                        icon="zoom_in"
                        aria-label="Zoom in graph"
                        onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
                      />
                      <Button
                        variant="outlined"
                        size="sm"
                        onClick={() => setZoom(1)}
                      >
                        Reset View
                      </Button>
                    </div>
                  </div>

                  {lore.graph.nodes.length === 0 ? (
                    <EmptyStateCard
                      icon="account_tree"
                      title="Lore Graph is empty"
                      description="Define nodes and edges in the .grph DSL editor on the right, then click Apply Graph DSL."
                    />
                  ) : (
                    <div className="lore-svg-stage">
                      <svg
                        className="lore-svg"
                        viewBox={`${svgViewBox.minX} ${svgViewBox.minY} ${svgViewBox.width} ${svgViewBox.height}`}
                        role="img"
                        aria-label={`Interactive Lore Graph: ${lore.graph.title}`}
                      >
                        <defs>
                          <marker
                            id={`${baseId}-arrow`}
                            viewBox="0 0 10 10"
                            refX="9"
                            refY="5"
                            markerWidth="7"
                            markerHeight="7"
                            orient="auto-start-reverse"
                          >
                            <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--color-border-outline)" />
                          </marker>
                        </defs>

                        {lore.graph.connectors.map((conn: LoreGraphConnectorDto, idx) => {
                          const fromNode = graphNodesById.get(conn.fromId);
                          const toNode = graphNodesById.get(conn.toId);
                          if (!fromNode || !toNode) return null;
                          const pts = computeConnectorEndpoints(fromNode, toNode);
                          const hasEndArrow = conn.style.includes("->");
                          const hasStartArrow = conn.style.startsWith("<");
                          const isBroken = conn.style === "-x";

                          return (
                            <g key={`${conn.fromId}-${conn.toId}-${idx}`} className="lore-svg-edge">
                              <line
                                x1={pts.x1}
                                y1={pts.y1}
                                x2={pts.x2}
                                y2={pts.y2}
                                stroke={
                                  isBroken
                                    ? "var(--color-status-danger)"
                                    : "var(--color-border-outline)"
                                }
                                strokeWidth={2}
                                strokeDasharray={isBroken ? "5 4" : undefined}
                                markerEnd={hasEndArrow ? `url(#${baseId}-arrow)` : undefined}
                                markerStart={hasStartArrow ? `url(#${baseId}-arrow)` : undefined}
                              />
                              {conn.label && (
                                <g transform={`translate(${pts.mx}, ${pts.my})`}>
                                  <rect
                                    x={-Math.max(28, conn.label.length * 3.6 + 8)}
                                    y={-10}
                                    width={Math.max(56, conn.label.length * 7.2 + 16)}
                                    height={20}
                                    rx={6}
                                    fill="var(--color-surface-elevated)"
                                    stroke="var(--color-border-subtle)"
                                  />
                                  <text
                                    x={0}
                                    y={4}
                                    textAnchor="middle"
                                    className="lore-svg-edge__label"
                                  >
                                    {conn.label}
                                  </text>
                                </g>
                              )}
                            </g>
                          );
                        })}

                        {lore.graph.nodes.map((node) => {
                          const isSelected = node.id === selectedNodeId;
                          const accent = /^#[0-9a-fA-F]{3,8}$/.test(node.color)
                            ? node.color
                            : "var(--color-accent-primary)";
                          return (
                            <g
                              key={node.id}
                              transform={`translate(${node.x}, ${node.y})`}
                              className={`lore-svg-node${isSelected ? " is-selected" : ""}`}
                              role="button"
                              tabIndex={0}
                              aria-label={`${node.label} (${node.nodeType})`}
                              aria-pressed={isSelected}
                              onClick={() => setSelectedNodeId(node.id)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setSelectedNodeId(node.id);
                                }
                              }}
                            >
                              <rect
                                x={0}
                                y={0}
                                width={node.width}
                                height={node.height}
                                rx={10}
                                fill="var(--color-surface-elevated)"
                                stroke={
                                  isSelected
                                    ? "var(--color-focus-ring)"
                                    : "var(--color-border-outline)"
                                }
                                strokeWidth={isSelected ? 2.5 : 1.25}
                              />
                              <rect
                                x={0}
                                y={0}
                                width={6}
                                height={node.height}
                                rx={3}
                                fill={accent}
                              />
                              <text x={16} y={24} className="lore-svg-node__type">
                                {node.nodeType.toUpperCase()}
                              </text>
                              <text x={16} y={46} className="lore-svg-node__label">
                                {node.label.length > 22
                                  ? `${node.label.slice(0, 21)}...`
                                  : node.label}
                              </text>
                              <text x={16} y={64} className="lore-svg-node__id">
                                #{node.id}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  )}

                  {selectedNode && (
                    <div className="lore-node-inspector" aria-live="polite">
                      <div className="lore-node-inspector__top">
                        <strong>{selectedNode.label}</strong>
                        <span className="status-pill">{selectedNode.nodeType}</span>
                        <span className="lore-node-inspector__coords">
                          pos({Math.round(selectedNode.x)}, {Math.round(selectedNode.y)})
                        </span>
                      </div>
                      <p className="lore-node-inspector__notes">
                        {selectedNode.notes || "No notes recorded for this node."}
                      </p>
                    </div>
                  )}
                </div>

                <aside className="lore-dsl-pane" aria-label="Lore Graph DSL editor">
                  <div className="lore-dsl-pane__header">
                    <label htmlFor={`${baseId}-grph-dsl`} className="form-field__label">
                      Lore Graph DSL (.grph)
                    </label>
                    <div className="lore-dsl-pane__actions">
                      <Button
                        variant="outlined"
                        size="sm"
                        onClick={() => {
                          setDslDraft(lore.graph.rawDsl);
                          setDslError("");
                        }}
                        disabled={applyingDsl}
                      >
                        Revert
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        icon="play_arrow"
                        onClick={() => void handleApplyDsl()}
                        disabled={applyingDsl}
                      >
                        {applyingDsl ? "Applying..." : "Apply Graph DSL"}
                      </Button>
                    </div>
                  </div>

                  {dslError && (
                    <div className="modal-alert is-error" role="alert">
                      <Icon name="error" size={18} />
                      <span>{dslError}</span>
                    </div>
                  )}

                  <textarea
                    id={`${baseId}-grph-dsl`}
                    className="lore-dsl-textarea"
                    value={dslDraft}
                    onChange={(e) => setDslDraft(e.target.value)}
                    spellCheck={false}
                    aria-describedby={`${baseId}-grph-help`}
                  />

                  <p id={`${baseId}-grph-help`} className="form-field__helper">
                    Syntax: <code>node id [label=&quot;Name&quot;, type=&quot;location&quot;, pos(80, 90)]</code> and{" "}
                    <code>from_id -&gt; to_id [label=&quot;relation&quot;]</code>.
                  </p>
                </aside>
              </div>
            )}
          </>
        ) : null}
      </div>
    </section>
  );
}
