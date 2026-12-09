import { invoke, Channel } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  readText as readClipboardText,
  writeText as writeClipboardText,
} from "@tauri-apps/plugin-clipboard-manager";
import type {
  AboutInfoDto,
  AgentActivityDto,
  Ao3AuthStatusDto,
  Ao3WorkSkinDto,
  Ao3WorkSummaryDto,
  AppSettingsDto,
  CssLintResponseDto,
  DeletedChapterRestoreDto,
  HelpTopicDto,
  HtmlLintResponseDto,
  LoreWorkspaceDto,
  McpStatusDto,
  PluginExecutionResultDto,
  PluginInfoDto,
  PluginInstallProgressEvent,
  PluginWindowDescriptorDto,
  ProjectMetadataDto,
  SamplePluginCatalogItemDto,
  SnapshotDiffDto,
  SnapshotSummaryDto,
  TaskManagerTelemetryDto,
  ThemeStateDto,
  WorkspaceStateDto,
} from "../types/ipc";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const DEFAULT_CSS = `/* Default work skin - readable typography baseline */
#chapter-content {
  max-width: 45em;
}

#chapter-content p {
  margin: 0 0 1em 0;
  text-indent: 1.5em;
}

#chapter-content p:first-child,
#chapter-content h1 + p,
#chapter-content h2 + p,
#chapter-content blockquote + p,
#chapter-content hr + p {
  text-indent: 0;
}

.notice-card {
  border: 1px solid #888;
  padding: 0.75rem 1rem;
  border-radius: 6px;
  margin: 1rem 0;
}

.whisper {
  opacity: 0.78;
  font-style: italic;
}
`;

// Browser preview fallback state used only when running outside the Tauri WebView
const browserFallbackState: {
  workspace: WorkspaceStateDto;
  deletedStack: { index: number; chapter: { id: string; title: string; html: string } }[];
  snapshots: { hash: string; author: string; date: string; message: string; diffText: string }[];
  settings: AppSettingsDto;
  themeState: ThemeStateDto;
  plugins: PluginInfoDto[];
  catalog: SamplePluginCatalogItemDto[];
  mcpRunning: boolean;
  lore: LoreWorkspaceDto;
  ao3Auth: Ao3AuthStatusDto;
} = {
  workspace: {
    hasProject: false,
    metadata: null,
    chapters: [],
    activeChapterIndex: 0,
    activeChapter: null,
    recentProjects: [
      {
        path: "/home/miku/Documents/Harbor Rain.ao3proj",
        title: "Harbor Rain (Sample Draft)",
        chapterCount: 2,
        totalWords: 1420,
        lastOpened: new Date().toISOString(),
      },
    ],
  },
  deletedStack: [],
  snapshots: [
    {
      hash: "a1b2c3d4e5f6",
      author: "Anonymous <author@ensemble.local>",
      date: new Date().toISOString(),
      message: "Initial project creation",
      diffText: "# Snapshot: a1b2c3d4e5f6\n+ Chapter 1: Pier 4 Boathouse",
    },
  ],
  settings: {
    theme: "reversi",
    skinFlavor: "ensemble",
    gpuAcceleration: true,
    autoFormatHtml: true,
    hoverElementInfo: true,
    highlightErrors: true,
    hoverErrorDetails: true,
    mimicAo3Body: true,
    allowMcpAccess: true,
    allowApiAccess: false,
    localLlmsMcpEnabled: false,
    proseFont: "Literata",
    codeFont: "IBM Plex Mono",
    proseFontSize: 16,
    preserveTabState: true,
    contextMenuStyle: "material-expressive",
    pinnedPluginIds: [],
  },
  themeState: {
    currentTheme: "reversi",
    skinFlavor: "ensemble",
    isDarkMode: true,
    isOledMode: false,
    isAo3Reversi: true,
    isMaterialYou: false,
    wallpaperName: "Default Palette",
    wallpaperStatus: "AO3 Reversi editorial defaults",
    materialYouAccentHex: "#990000",
    tokens: {
      themeAttribute: "reversi",
      surfaceBase: "#141213",
      surfaceContainer: "#1e1b1c",
      surfaceContainerHigh: "#272325",
      surfaceElevated: "#2f2a2c",
      textPrimary: "#efeae6",
      textSecondary: "#b5aca7",
      accentPrimary: "#990000",
      accentPrimaryHover: "#b31b1b",
      accentOnPrimary: "#fff8f7",
      accentText: "#f07a7a",
      accentTonalBg: "#421c1e",
      accentOnTonal: "#ffdad8",
      borderSubtle: "#363032",
      borderOutline: "#786e71",
      focusRing: "#f07a7a",
      statusSuccess: "#6ee7a0",
      statusWarning: "#fbbf4d",
      statusDanger: "#f87171",
      elevationOverlay: "0 8px 24px rgba(0, 0, 0, 0.45)",
    },
    settings: {
      theme: "reversi",
      skinFlavor: "ensemble",
      gpuAcceleration: true,
      autoFormatHtml: true,
      hoverElementInfo: true,
      highlightErrors: true,
      hoverErrorDetails: true,
      mimicAo3Body: true,
      allowMcpAccess: true,
      allowApiAccess: false,
      localLlmsMcpEnabled: false,
      proseFont: "Literata",
      codeFont: "IBM Plex Mono",
      proseFontSize: 16,
      preserveTabState: true,
      contextMenuStyle: "material-expressive",
      pinnedPluginIds: [],
    },
  },
  plugins: [
    {
      id: "dialogue_pace_checker",
      name: "Dialogue Pace Checker",
      version: "1.1.0",
      author: "Ensemble Studio",
      description: "Inspects active chapter paragraph cadence and dialogue ratio.",
      filePath: "plugins/dialogue_pace_checker.er",
      enabled: true,
      quarantined: false,
      quarantineReason: "",
      lastError: "",
      peakMemoryBytes: 42180,
      lastExecMs: 3,
      allowedDomains: [],
      scopes: [
        { label: "Active Chapter", kind: "chapter" },
        { label: "No Network", kind: "sandbox" },
      ],
      toolbarActions: [{ label: "Check Pacing", funcName: "on_check_pacing" }],
      contextMenuActions: [{ label: "Check Selection Pacing", funcName: "on_check_pacing" }],
    },
  ],
  catalog: [
    {
      id: "ao3_https_link_inspector",
      filename: "ao3_https_link_inspector.er",
      name: "AO3 HTTPS Link Inspector",
      version: "1.2.0",
      author: "Ensemble Studio",
      description: "Inspects external URLs for homograph risks and validates archiveofourown.org links.",
      category: "AO3 Export",
      scopes: [
        { label: "HTTPS: archiveofourown.org", kind: "network" },
        { label: "Sandbox UI", kind: "ui" },
      ],
      installed: false,
    },
    {
      id: "scene_break_formatter",
      filename: "scene_break_formatter.er",
      name: "Scene Break Formatter",
      version: "1.0.4",
      author: "Ensemble Studio",
      description: "Standardizes horizontal rules and removes trailing empty paragraphs before AO3 export.",
      category: "Formatting",
      scopes: [
        { label: "Active Chapter", kind: "chapter" },
        { label: "No Network", kind: "sandbox" },
      ],
      installed: false,
    },
    {
      id: "lore_tag_extractor",
      filename: "lore_tag_extractor.er",
      name: "Lore Entity Cross-Reference",
      version: "1.0.2",
      author: "Ensemble Studio",
      description: "Scans active chapter prose for named locations and characters in your Lore workspace.",
      category: "Lore & Notes",
      scopes: [
        { label: "Active Chapter", kind: "chapter" },
        { label: "No Network", kind: "sandbox" },
      ],
      installed: false,
    },
    {
      id: "workskin_palette_helper",
      filename: "workskin_palette_helper.er",
      name: "Work Skin Palette Helper",
      version: "1.1.0",
      author: "Ensemble Studio",
      description: "Generates AO3-compliant CSS block and inline callout classes without inline styles.",
      category: "Work Skins",
      scopes: [
        { label: "Work Skin CSS", kind: "chapter" },
        { label: "No Network", kind: "sandbox" },
      ],
      installed: false,
    },
  ],
  mcpRunning: true,
  lore: {
    entities: [
      {
        id: "ent-1",
        name: "Pier 4 Boathouse",
        category: "Location",
        description: "Weathered timber boathouse at the edge of the north harbor.",
        tags: ["harbor", "setting"],
        associatedCharacters: ["Rowan", "Maren"],
        chaptersReferenced: [1],
      },
    ],
    historyEvents: [
      {
        id: "hist-1",
        title: "The Autumn Storm",
        eraOrDate: "Three years prior",
        summary: "Flooded the lower dock and forced the beacon tower offline.",
        impact: "Establishes why Pier 4 remains unlit at night.",
        involvedEntities: ["Pier 4 Boathouse"],
        storyChapter: 1,
      },
    ],
    conflicts: [],
    graph: {
      title: "Harbor Topology",
      nodes: [
        {
          id: "pier4",
          label: "Pier 4 Boathouse",
          nodeType: "location",
          x: 80,
          y: 90,
          width: 180,
          height: 76,
          shape: "rounded",
          color: "#990000",
          loreId: "ent-1",
          notes: "Primary meeting point in Chapter 1.",
        },
        {
          id: "beacon",
          label: "North Beacon",
          nodeType: "concept",
          x: 360,
          y: 90,
          width: 170,
          height: 76,
          shape: "rounded",
          color: "#157347",
          loreId: "",
          notes: "Decommissioned lighthouse.",
        },
      ],
      connectors: [
        {
          id: "conn_pier4_beacon",
          fromId: "pier4",
          toId: "beacon",
          label: "overlooks",
          style: "->",
        },
      ],
      rawDsl: 'graph "Harbor Topology"\nnode pier4 [label="Pier 4 Boathouse", pos(80, 90)]\nnode beacon [label="North Beacon", pos(360, 90)]\npier4 -> beacon [label="overlooks"]',
    },
  },
  ao3Auth: {
    authenticated: false,
    username: "",
    pseuds: [],
  },
};

function countWordsHtml(html: string): number {
  const plain = html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").trim();
  if (!plain) return 0;
  return plain.split(/\s+/).length;
}

function createSampleBrowserProject(title = "Harbor Rain", sample = false): WorkspaceStateDto {
  const ch1Html = sample
    ? "<p>Rain tapped against the boathouse shutters while the tide pulled back from Pier 4.</p><p>Maren checked the brass lantern once more before stepping onto the wet planks.</p>"
    : "<p></p>";
  const chapters = sample
    ? [
        {
          id: crypto.randomUUID(),
          title: "Chapter 1: Pier 4 Boathouse",
          order: 0,
          wordCount: countWordsHtml(ch1Html),
          unloaded: false,
          dirty: false,
        },
        {
          id: crypto.randomUUID(),
          title: "Chapter 2: Low Tide",
          order: 1,
          wordCount: 11,
          unloaded: false,
          dirty: false,
        },
      ]
    : [
        {
          id: crypto.randomUUID(),
          title: "Chapter 1",
          order: 0,
          wordCount: 0,
          unloaded: false,
          dirty: false,
        },
      ];

  const totalWords = chapters.reduce((acc, c) => acc + c.wordCount, 0);
  browserFallbackState.workspace = {
    hasProject: true,
    metadata: {
      title,
      author: "Anonymous",
      rating: "Not Rated",
      archiveWarnings: [],
      categories: [],
      fandoms: sample ? ["Original Work"] : [],
      relationships: [],
      characters: sample ? ["Maren", "Rowan"] : [],
      tags: sample ? ["Sample Draft"] : [],
      createdDate: new Date().toISOString(),
      modifiedDate: new Date().toISOString(),
      lastModifiedBy: "user",
      filePath: sample ? "/home/miku/Documents/Harbor Rain.ao3proj" : "",
      dirty: false,
      isLegacyFormat: false,
      workSkinCss: DEFAULT_CSS,
      totalWords,
    },
    chapters,
    activeChapterIndex: 0,
    activeChapter: {
      id: chapters[0].id,
      index: 0,
      title: chapters[0].title,
      html: ch1Html,
      wordCount: chapters[0].wordCount,
    },
    recentProjects: browserFallbackState.workspace.recentProjects,
  };
  return structuredClone(browserFallbackState.workspace);
}

const browserChapterHtmlMap = new Map<string, string>();

function syncBrowserActiveChapterCache(): void {
  const active = browserFallbackState.workspace.activeChapter;
  if (active) {
    browserChapterHtmlMap.set(active.id, active.html);
  }
}

export async function openProjectDialog(): Promise<string | null> {
  if (isTauriRuntime()) {
    const selected = await openDialog({
      multiple: false,
      filters: [
        { name: "Ensemble Projects", extensions: ["ao3proj", "json"] },
        { name: "All Files", extensions: ["*"] },
      ],
    });
    return typeof selected === "string" ? selected : null;
  }
  return "/home/miku/Documents/Harbor Rain.ao3proj";
}

export async function saveProjectDialog(defaultName?: string): Promise<string | null> {
  if (isTauriRuntime()) {
    const selected = await saveDialog({
      defaultPath: defaultName ? `${defaultName}.ao3proj` : "Untitled Work.ao3proj",
      filters: [{ name: "Ensemble Project", extensions: ["ao3proj"] }],
    });
    return selected;
  }
  return `/home/miku/Documents/${defaultName || "Untitled Work"}.ao3proj`;
}

export async function openPluginFileDialog(): Promise<string | null> {
  if (isTauriRuntime()) {
    const selected = await openDialog({
      multiple: false,
      filters: [{ name: "Ensemble Plugin (.er)", extensions: ["er"] }],
    });
    return typeof selected === "string" ? selected : null;
  }
  return null;
}

export async function copyToClipboard(text: string): Promise<void> {
  if (isTauriRuntime()) {
    await writeClipboardText(text);
    return;
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
  }
}

export async function readFromClipboard(): Promise<string> {
  if (isTauriRuntime()) {
    try {
      return (await readClipboardText()) ?? "";
    } catch {
      return "";
    }
  }
  if (navigator.clipboard && navigator.clipboard.readText) {
    try {
      return await navigator.clipboard.readText();
    } catch {
      return "";
    }
  }
  return "";
}

export const api = {
  async getWorkspaceState(): Promise<WorkspaceStateDto> {
    if (isTauriRuntime()) return invoke("get_workspace_state");
    return structuredClone(browserFallbackState.workspace);
  },

  async createNewProject(): Promise<WorkspaceStateDto> {
    if (isTauriRuntime()) return invoke("create_new_project");
    browserChapterHtmlMap.clear();
    return createSampleBrowserProject("Untitled Work", false);
  },

  async openProjectFile(path: string): Promise<WorkspaceStateDto> {
    if (isTauriRuntime()) return invoke("open_project_file", { path });
    browserChapterHtmlMap.clear();
    const title = path.split("/").pop()?.replace(/\.ao3proj$/i, "") || "Harbor Rain";
    return createSampleBrowserProject(title, true);
  },

  async saveProject(path?: string): Promise<WorkspaceStateDto> {
    if (isTauriRuntime()) return invoke("save_project", { path: path ?? null });
    if (browserFallbackState.workspace.metadata) {
      browserFallbackState.workspace.metadata.dirty = false;
      if (path) browserFallbackState.workspace.metadata.filePath = path;
      browserFallbackState.workspace.chapters.forEach((c) => {
        c.dirty = false;
      });
    }
    return structuredClone(browserFallbackState.workspace);
  },

  async closeProjectToWelcome(): Promise<WorkspaceStateDto> {
    if (isTauriRuntime()) return invoke("close_project_to_welcome");
    browserFallbackState.workspace = {
      ...browserFallbackState.workspace,
      hasProject: false,
      metadata: null,
      chapters: [],
      activeChapter: null,
    };
    return structuredClone(browserFallbackState.workspace);
  },

  async updateProjectMetadata(metadata: Partial<ProjectMetadataDto>): Promise<WorkspaceStateDto> {
    if (isTauriRuntime()) return invoke("update_project_metadata", { metadata });
    if (browserFallbackState.workspace.metadata) {
      browserFallbackState.workspace.metadata = {
        ...browserFallbackState.workspace.metadata,
        ...metadata,
        dirty: true,
      };
    }
    return structuredClone(browserFallbackState.workspace);
  },

  async updateWorkSkinCss(css: string): Promise<WorkspaceStateDto> {
    if (isTauriRuntime()) return invoke("update_work_skin_css", { css });
    if (browserFallbackState.workspace.metadata) {
      browserFallbackState.workspace.metadata.workSkinCss = css;
      browserFallbackState.workspace.metadata.dirty = true;
    }
    return structuredClone(browserFallbackState.workspace);
  },

  async selectChapter(index: number): Promise<WorkspaceStateDto> {
    if (isTauriRuntime()) return invoke("select_chapter", { index });
    syncBrowserActiveChapterCache();
    const target = browserFallbackState.workspace.chapters[index];
    if (target) {
      const html = browserChapterHtmlMap.get(target.id) ?? "<p>Tide lines crept up the pilings.</p>";
      browserFallbackState.workspace.activeChapterIndex = index;
      browserFallbackState.workspace.activeChapter = {
        id: target.id,
        index,
        title: target.title,
        html,
        wordCount: countWordsHtml(html),
      };
    }
    return structuredClone(browserFallbackState.workspace);
  },

  async addChapter(title: string): Promise<WorkspaceStateDto> {
    if (isTauriRuntime()) return invoke("add_chapter", { title });
    syncBrowserActiveChapterCache();
    const idx = browserFallbackState.workspace.chapters.length;
    const chTitle = title.trim() || `Chapter ${idx + 1}`;
    const id = crypto.randomUUID();
    const html = "<p></p>";
    browserChapterHtmlMap.set(id, html);
    browserFallbackState.workspace.chapters.push({
      id,
      title: chTitle,
      order: idx,
      wordCount: 0,
      unloaded: false,
      dirty: true,
    });
    browserFallbackState.workspace.activeChapterIndex = idx;
    browserFallbackState.workspace.activeChapter = { id, index: idx, title: chTitle, html, wordCount: 0 };
    if (browserFallbackState.workspace.metadata) {
      browserFallbackState.workspace.metadata.dirty = true;
    }
    return structuredClone(browserFallbackState.workspace);
  },

  async renameChapter(index: number, title: string): Promise<WorkspaceStateDto> {
    if (isTauriRuntime()) return invoke("rename_chapter", { index, title });
    const ch = browserFallbackState.workspace.chapters[index];
    if (ch) {
      ch.title = title;
      ch.dirty = true;
      if (browserFallbackState.workspace.activeChapter?.index === index) {
        browserFallbackState.workspace.activeChapter.title = title;
      }
      if (browserFallbackState.workspace.metadata) browserFallbackState.workspace.metadata.dirty = true;
    }
    return structuredClone(browserFallbackState.workspace);
  },

  async updateChapterHtml(index: number, html: string): Promise<WorkspaceStateDto> {
    if (isTauriRuntime()) return invoke("update_chapter_html", { index, html });
    const wc = countWordsHtml(html);
    const ch = browserFallbackState.workspace.chapters[index];
    if (ch) {
      browserChapterHtmlMap.set(ch.id, html);
      ch.wordCount = wc;
      ch.dirty = true;
    }
    if (browserFallbackState.workspace.activeChapter?.index === index) {
      browserFallbackState.workspace.activeChapter.html = html;
      browserFallbackState.workspace.activeChapter.wordCount = wc;
    }
    if (browserFallbackState.workspace.metadata) {
      browserFallbackState.workspace.metadata.dirty = true;
      browserFallbackState.workspace.metadata.totalWords = browserFallbackState.workspace.chapters.reduce(
        (acc, c) => acc + c.wordCount,
        0,
      );
    }
    return structuredClone(browserFallbackState.workspace);
  },

  async deleteChapter(index: number): Promise<WorkspaceStateDto> {
    if (isTauriRuntime()) return invoke("delete_chapter", { index });
    const removed = browserFallbackState.workspace.chapters.splice(index, 1)[0];
    if (removed) {
      browserFallbackState.deletedStack.push({
        index,
        chapter: {
          id: removed.id,
          title: removed.title,
          html: browserChapterHtmlMap.get(removed.id) ?? "<p></p>",
        },
      });
    }
    const nextIdx = Math.min(index, Math.max(0, browserFallbackState.workspace.chapters.length - 1));
    browserFallbackState.workspace.activeChapterIndex = nextIdx;
    const next = browserFallbackState.workspace.chapters[nextIdx];
    browserFallbackState.workspace.activeChapter = next
      ? {
          id: next.id,
          index: nextIdx,
          title: next.title,
          html: browserChapterHtmlMap.get(next.id) ?? "<p></p>",
          wordCount: next.wordCount,
        }
      : null;
    return structuredClone(browserFallbackState.workspace);
  },

  async restoreDeletedChapter(): Promise<DeletedChapterRestoreDto> {
    if (isTauriRuntime()) return invoke("restore_deleted_chapter");
    const entry = browserFallbackState.deletedStack.pop();
    if (!entry) throw new Error("Nothing to undo");
    const insertAt = Math.min(entry.index, browserFallbackState.workspace.chapters.length);
    browserChapterHtmlMap.set(entry.chapter.id, entry.chapter.html);
    const wc = countWordsHtml(entry.chapter.html);
    browserFallbackState.workspace.chapters.splice(insertAt, 0, {
      id: entry.chapter.id,
      title: entry.chapter.title,
      order: insertAt,
      wordCount: wc,
      unloaded: false,
      dirty: true,
    });
    browserFallbackState.workspace.activeChapterIndex = insertAt;
    browserFallbackState.workspace.activeChapter = {
      id: entry.chapter.id,
      index: insertAt,
      title: entry.chapter.title,
      html: entry.chapter.html,
      wordCount: wc,
    };
    return {
      restoredIndex: insertAt,
      title: entry.chapter.title,
      workspace: structuredClone(browserFallbackState.workspace),
    };
  },

  async reorderChapter(fromIndex: number, toIndex: number): Promise<WorkspaceStateDto> {
    if (isTauriRuntime()) return invoke("reorder_chapter", { fromIndex, toIndex });
    const list = browserFallbackState.workspace.chapters;
    if (fromIndex >= 0 && toIndex >= 0 && fromIndex < list.length && toIndex < list.length) {
      const [item] = list.splice(fromIndex, 1);
      list.splice(toIndex, 0, item);
      list.forEach((c, idx) => {
        c.order = idx;
      });
    }
    return structuredClone(browserFallbackState.workspace);
  },

  async duplicateChapter(index: number): Promise<WorkspaceStateDto> {
    if (isTauriRuntime()) return invoke("duplicate_chapter", { index });
    syncBrowserActiveChapterCache();
    const list = browserFallbackState.workspace.chapters;
    const src = list[index];
    if (!src) throw new Error(`Chapter index ${index} is out of bounds`);
    const html = browserChapterHtmlMap.get(src.id) ?? "<p></p>";
    const newId = crypto.randomUUID();
    const newTitle = `${src.title} (Copy)`;
    const insertAt = index + 1;
    browserChapterHtmlMap.set(newId, html);
    list.splice(insertAt, 0, {
      id: newId,
      title: newTitle,
      order: insertAt,
      wordCount: src.wordCount,
      unloaded: false,
      dirty: true,
    });
    list.forEach((c, idx) => {
      c.order = idx;
    });
    browserFallbackState.workspace.activeChapterIndex = insertAt;
    browserFallbackState.workspace.activeChapter = {
      id: newId,
      index: insertAt,
      title: newTitle,
      html,
      wordCount: src.wordCount,
    };
    if (browserFallbackState.workspace.metadata) {
      browserFallbackState.workspace.metadata.dirty = true;
      browserFallbackState.workspace.metadata.totalWords = list.reduce(
        (acc, c) => acc + c.wordCount,
        0,
      );
    }
    return structuredClone(browserFallbackState.workspace);
  },

  async listSnapshots(): Promise<SnapshotSummaryDto[]> {
    if (isTauriRuntime()) return invoke("list_snapshots");
    return browserFallbackState.snapshots.map(({ hash, author, date, message }) => ({
      hash,
      author,
      date,
      message,
    }));
  },

  async createSnapshot(message: string): Promise<SnapshotSummaryDto> {
    if (isTauriRuntime()) return invoke("create_snapshot", { message });
    const hash = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    const entry = {
      hash,
      author: "Anonymous <author@ensemble.local>",
      date: new Date().toISOString(),
      message: message || "Manual snapshot",
      diffText: `# Snapshot: ${hash}\n# Message: ${message || "Manual snapshot"}\n+ Saved current chapter state`,
    };
    browserFallbackState.snapshots.unshift(entry);
    return { hash: entry.hash, author: entry.author, date: entry.date, message: entry.message };
  },

  async getSnapshotDiff(hash: string): Promise<SnapshotDiffDto> {
    if (isTauriRuntime()) return invoke("get_snapshot_diff", { hash });
    const found = browserFallbackState.snapshots.find((s) => s.hash === hash);
    return { hash, diffText: found?.diffText ?? "No diff stored for this snapshot." };
  },

  async lintHtml(html: string): Promise<HtmlLintResponseDto> {
    if (isTauriRuntime()) return invoke("lint_html", { html });
    const issues: HtmlLintResponseDto["issues"] = [];
    const lines = html.split("\n");
    lines.forEach((lineText, idx) => {
      const styleIdx = lineText.search(/\bstyle\s*=/i);
      if (styleIdx >= 0) {
        issues.push({
          startPos: idx * 20 + styleIdx,
          length: 6,
          line: idx + 1,
          col: styleIdx + 1,
          severity: "warning",
          message: "Inline style= attributes are disallowed by AO3. Use Work Skin CSS classes instead.",
          fixHint: "Replace inline style= with a Work Skin CSS class.",
        });
      }
      const scriptIdx = lineText.search(/<\s*script\b/i);
      if (scriptIdx >= 0) {
        issues.push({
          startPos: idx * 20 + scriptIdx,
          length: 7,
          line: idx + 1,
          col: scriptIdx + 1,
          severity: "error",
          message: "<script> tags are blocked by the AO3 security whitelist.",
          fixHint: "Remove the disallowed <script> element.",
        });
      }
    });
    const errorCount = issues.filter((i) => i.severity === "error").length;
    const warningCount = issues.filter((i) => i.severity === "warning").length;
    return {
      issues,
      errorCount,
      warningCount,
      summaryText:
        issues.length === 0 ? "0 Problems" : `${errorCount} Errors, ${warningCount} Warnings`,
      detailLines: issues.map((i) => `Line ${i.line}: ${i.message}`),
    };
  },

  async lintCss(css: string): Promise<CssLintResponseDto> {
    if (isTauriRuntime()) return invoke("lint_css", { css });
    const matches = Array.from(css.matchAll(/\.([a-zA-Z0-9_-]+)/g)).map((m) => m[1]);
    const classNames = Array.from(new Set(matches));
    return {
      issues: [],
      classNames,
      duplicates: [],
      orphanedWarnings: [],
      summaryText: `${classNames.length} Work Skin classes detected`,
    };
  },

  async sanitizeAo3Html(html: string): Promise<string> {
    if (isTauriRuntime()) return invoke("sanitize_ao3_html", { html });
    return html.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/\sstyle\s*=\s*["'][^"']*["']/gi, "");
  },

  async formatHtml(html: string): Promise<string> {
    if (isTauriRuntime()) return invoke("format_html", { html });
    return html.replace(/></g, ">\n<");
  },

  async exportAo3Html(html: string): Promise<string> {
    if (isTauriRuntime()) return invoke("export_ao3_html", { html });
    return api.sanitizeAo3Html(html);
  },

  async generateImageEmbedHtml(url: string, alt: string, width?: number, height?: number): Promise<string> {
    if (isTauriRuntime()) {
      return invoke("generate_image_embed_html", {
        url,
        alt,
        width: width ?? null,
        height: height ?? null,
      });
    }
    const attrs = [`src="${url}"`, `alt="${alt}"`];
    if (width) attrs.push(`width="${width}"`);
    if (height) attrs.push(`height="${height}"`);
    return `<img ${attrs.join(" ")} />`;
  },

  async getThemeState(): Promise<ThemeStateDto> {
    if (isTauriRuntime()) return invoke("get_theme_state");
    return structuredClone(browserFallbackState.themeState);
  },

  async setTheme(theme: string): Promise<ThemeStateDto> {
    if (isTauriRuntime()) return invoke("set_theme", { theme });
    const normalized = theme === "light" || theme === "paper-light" ? "paper-light" : theme === "darker" ? "darker" : "reversi";
    browserFallbackState.settings.theme = normalized;
    browserFallbackState.themeState.currentTheme = normalized;
    browserFallbackState.themeState.isDarkMode = normalized !== "paper-light";
    browserFallbackState.themeState.isOledMode = normalized === "darker";
    browserFallbackState.themeState.isAo3Reversi = normalized === "reversi";
    browserFallbackState.themeState.tokens.themeAttribute = normalized;
    return structuredClone(browserFallbackState.themeState);
  },

  async setSkinFlavor(flavor: string): Promise<ThemeStateDto> {
    if (isTauriRuntime()) return invoke("set_skin_flavor", { flavor });
    browserFallbackState.settings.skinFlavor = flavor;
    browserFallbackState.themeState.skinFlavor = flavor;
    browserFallbackState.themeState.isMaterialYou = flavor === "materialyou";
    return structuredClone(browserFallbackState.themeState);
  },

  async updateAppSettings(settings: AppSettingsDto): Promise<ThemeStateDto> {
    if (isTauriRuntime()) return invoke("update_app_settings", { settings });
    browserFallbackState.settings = { ...settings };
    browserFallbackState.themeState.settings = { ...settings };
    return structuredClone(browserFallbackState.themeState);
  },

  async resetAppSettings(): Promise<ThemeStateDto> {
    if (isTauriRuntime()) return invoke("reset_app_settings");
    return api.setTheme("reversi");
  },

  async rescanWallpaperColor(): Promise<ThemeStateDto> {
    if (isTauriRuntime()) return invoke("rescan_wallpaper_color");
    return structuredClone(browserFallbackState.themeState);
  },

  async listInstalledPlugins(): Promise<PluginInfoDto[]> {
    if (isTauriRuntime()) return invoke("list_installed_plugins");
    return structuredClone(browserFallbackState.plugins);
  },

  async listSamplePluginCatalog(): Promise<SamplePluginCatalogItemDto[]> {
    if (isTauriRuntime()) return invoke("list_sample_plugin_catalog");
    return structuredClone(browserFallbackState.catalog);
  },

  async installSamplePlugin(
    pluginId: string,
    onEvent?: (ev: PluginInstallProgressEvent) => void,
  ): Promise<PluginInfoDto[]> {
    if (isTauriRuntime()) {
      const channel = new Channel<PluginInstallProgressEvent>();
      if (onEvent) channel.onmessage = onEvent;
      return invoke("install_sample_plugin", { pluginId, onProgress: channel });
    }
    const item = browserFallbackState.catalog.find((c) => c.id === pluginId);
    if (item) {
      onEvent?.({ event: "started", data: { pluginId, name: item.name } });
      onEvent?.({ event: "progress", data: { pluginId, percent: 68, stage: "Verifying AST sandbox..." } });
      await new Promise((r) => setTimeout(r, 250));
      item.installed = true;
      if (!browserFallbackState.plugins.some((p) => p.id === item.id)) {
        browserFallbackState.plugins.push({
          id: item.id,
          name: item.name,
          version: item.version,
          author: item.author,
          description: item.description,
          filePath: `plugins/${item.filename}`,
          enabled: true,
          quarantined: false,
          quarantineReason: "",
          lastError: "",
          peakMemoryBytes: 38400,
          lastExecMs: 2,
          allowedDomains: item.scopes.some((s) => s.kind === "network") ? ["archiveofourown.org"] : [],
          scopes: item.scopes,
          toolbarActions: [{ label: `Run ${item.name}`, funcName: "on_launch" }],
          contextMenuActions: [{ label: item.name, funcName: "on_launch" }],
        });
      }
      onEvent?.({ event: "completed", data: { pluginId, success: true, message: "Installed" } });
    }
    return structuredClone(browserFallbackState.plugins);
  },

  async installLocalPlugin(path: string): Promise<PluginInfoDto[]> {
    if (isTauriRuntime()) return invoke("install_local_plugin", { path });
    return structuredClone(browserFallbackState.plugins);
  },

  async togglePluginEnabled(pluginId: string, enabled: boolean): Promise<PluginInfoDto[]> {
    if (isTauriRuntime()) return invoke("toggle_plugin_enabled", { pluginId, enabled });
    const p = browserFallbackState.plugins.find((x) => x.id === pluginId);
    if (p) p.enabled = enabled;
    return structuredClone(browserFallbackState.plugins);
  },

  async uninstallPlugin(pluginId: string): Promise<PluginInfoDto[]> {
    if (isTauriRuntime()) return invoke("uninstall_plugin", { pluginId });
    browserFallbackState.plugins = browserFallbackState.plugins.filter((p) => p.id !== pluginId);
    const cat = browserFallbackState.catalog.find((c) => c.id === pluginId);
    if (cat) cat.installed = false;
    return structuredClone(browserFallbackState.plugins);
  },

  async runPluginAction(
    pluginId: string,
    funcName: string,
    selectedText?: string,
  ): Promise<PluginExecutionResultDto> {
    if (isTauriRuntime()) {
      return invoke("run_plugin_action", {
        pluginId,
        funcName,
        selectedText: selectedText ?? null,
      });
    }
    const p = browserFallbackState.plugins.find((x) => x.id === pluginId);
    return {
      workspaceModified: false,
      statusMessage: `Ran ${p?.name ?? pluginId}`,
      toastMessage: null,
      logs: [`Executed ${funcName} in sandbox`],
      openWindow: {
        pluginId,
        title: p?.name ?? pluginId,
        visible: true,
        widgets: [
          {
            id: "lbl_info",
            kind: "label",
            text: selectedText
              ? `Sandboxed plugin "${p?.name ?? pluginId}" received selection (${selectedText.length} chars).`
              : `Sandboxed plugin "${p?.name ?? pluginId}" executed cleanly.`,
            value: "",
            callback: null,
          },
        ],
      },
      quarantines: [],
      errors: [],
    };
  },

  async triggerPluginWidgetCallback(
    pluginId: string,
    widgetId: string,
    callback: string,
    widgetValues: Record<string, string>,
  ): Promise<PluginExecutionResultDto> {
    if (isTauriRuntime()) {
      return invoke("trigger_plugin_widget_callback", {
        pluginId,
        widgetId,
        callback,
        widgetValues,
      });
    }
    return {
      workspaceModified: false,
      statusMessage: null,
      toastMessage: "Sandbox action completed",
      logs: [],
      openWindow: null,
      quarantines: [],
      errors: [],
    };
  },

  async getPluginWindow(pluginId: string): Promise<PluginWindowDescriptorDto | null> {
    if (isTauriRuntime()) return invoke("get_plugin_window", { pluginId });
    return null;
  },

  async getMarketplaceRepoUrl(): Promise<string> {
    if (isTauriRuntime()) return invoke("get_marketplace_repo_url");
    return "https://plugins.ensemble-ao3.org";
  },

  async setMarketplaceRepoUrl(url: string): Promise<string> {
    if (isTauriRuntime()) return invoke("set_marketplace_repo_url", { url });
    return url;
  },

  async getMcpStatus(): Promise<McpStatusDto> {
    if (isTauriRuntime()) return invoke("get_mcp_status");
    return {
      running: browserFallbackState.mcpRunning,
      port: 26303,
      endpoint: "ws://127.0.0.1:26303",
      connectedClients: 0,
      discoveryFilePath: "~/.config/ensemble/mcp_discovery.json",
    };
  },

  async setMcpEnabled(enabled: boolean): Promise<McpStatusDto> {
    if (isTauriRuntime()) return invoke("set_mcp_enabled", { enabled });
    browserFallbackState.mcpRunning = enabled;
    return api.getMcpStatus();
  },

  async installMcpAgentConfigs(): Promise<{ updatedConfigs: string[]; installedManuals: string[]; errors: string[] }> {
    if (isTauriRuntime()) return invoke("install_mcp_agent_configs");
    return { updatedConfigs: ["Local AI Agents (Preview)"], installedManuals: [], errors: [] };
  },

  async listAgentActivity(): Promise<AgentActivityDto[]> {
    if (isTauriRuntime()) return invoke("list_agent_activity");
    return [];
  },

  async getLoreWorkspace(): Promise<LoreWorkspaceDto> {
    if (isTauriRuntime()) return invoke("get_lore_workspace");
    return structuredClone(browserFallbackState.lore);
  },

  async addLoreEntity(name: string, category: string, description: string, tags: string[]): Promise<LoreWorkspaceDto> {
    if (isTauriRuntime()) return invoke("add_lore_entity", { name, category, description, tags });
    browserFallbackState.lore.entities.push({
      id: `ent-${Date.now()}`,
      name,
      category,
      description,
      tags,
      associatedCharacters: [],
      chaptersReferenced: [],
    });
    return structuredClone(browserFallbackState.lore);
  },

  async deleteLoreEntity(id: string): Promise<LoreWorkspaceDto> {
    if (isTauriRuntime()) return invoke("delete_lore_entity", { id });
    browserFallbackState.lore.entities = browserFallbackState.lore.entities.filter((e) => e.id !== id);
    return structuredClone(browserFallbackState.lore);
  },

  async addLoreHistoryEvent(
    title: string,
    eraOrDate: string,
    summary: string,
    impact: string,
  ): Promise<LoreWorkspaceDto> {
    if (isTauriRuntime()) return invoke("add_lore_history_event", { title, eraOrDate, summary, impact });
    browserFallbackState.lore.historyEvents.push({
      id: `hist-${Date.now()}`,
      title,
      eraOrDate,
      summary,
      impact,
      involvedEntities: [],
      storyChapter: 1,
    });
    return structuredClone(browserFallbackState.lore);
  },

  async updateLoreGraphDsl(dsl: string): Promise<LoreWorkspaceDto> {
    if (isTauriRuntime()) return invoke("update_lore_graph_dsl", { dsl });
    browserFallbackState.lore.graph.rawDsl = dsl;
    return structuredClone(browserFallbackState.lore);
  },

  async upsertLoreGraphNode(payload: {
    id?: string;
    label: string;
    nodeType: string;
    x: number;
    y: number;
    color?: string;
    notes?: string;
    loreId?: string;
  }): Promise<LoreWorkspaceDto> {
    if (isTauriRuntime()) {
      return invoke("upsert_lore_graph_node", {
        id: payload.id ?? null,
        label: payload.label,
        nodeType: payload.nodeType,
        x: payload.x,
        y: payload.y,
        color: payload.color ?? null,
        notes: payload.notes ?? null,
        loreId: payload.loreId ?? null,
      });
    }
    const existingIdx = payload.id
      ? browserFallbackState.lore.graph.nodes.findIndex((n) => n.id === payload.id)
      : -1;
    const node = {
      id: payload.id || `node_${Date.now().toString(36)}`,
      label: payload.label,
      nodeType: payload.nodeType,
      x: Math.round(payload.x),
      y: Math.round(payload.y),
      width: 170,
      height: 75,
      shape: "rounded",
      color: payload.color || "#3b82f6",
      loreId: payload.loreId || "",
      notes: payload.notes || "",
    };
    if (existingIdx >= 0) {
      browserFallbackState.lore.graph.nodes[existingIdx] = {
        ...browserFallbackState.lore.graph.nodes[existingIdx],
        ...node,
      };
    } else {
      browserFallbackState.lore.graph.nodes.push(node);
    }
    return structuredClone(browserFallbackState.lore);
  },

  async moveLoreGraphNode(id: string, x: number, y: number): Promise<LoreWorkspaceDto> {
    if (isTauriRuntime()) return invoke("move_lore_graph_node", { id, x, y });
    const target = browserFallbackState.lore.graph.nodes.find((n) => n.id === id);
    if (target) {
      target.x = Math.round(x);
      target.y = Math.round(y);
    }
    return structuredClone(browserFallbackState.lore);
  },

  async deleteLoreGraphNode(id: string): Promise<LoreWorkspaceDto> {
    if (isTauriRuntime()) return invoke("delete_lore_graph_node", { id });
    browserFallbackState.lore.graph.nodes = browserFallbackState.lore.graph.nodes.filter(
      (n) => n.id !== id,
    );
    browserFallbackState.lore.graph.connectors = browserFallbackState.lore.graph.connectors.filter(
      (c) => c.fromId !== id && c.toId !== id,
    );
    return structuredClone(browserFallbackState.lore);
  },

  async connectLoreGraphNodes(
    fromId: string,
    toId: string,
    arrow = "->",
    label = "related",
  ): Promise<LoreWorkspaceDto> {
    if (isTauriRuntime()) {
      return invoke("connect_lore_graph_nodes", { fromId, toId, arrow, label });
    }
    browserFallbackState.lore.graph.connectors.push({
      id: `conn_${fromId}_${toId}_${Date.now()}`,
      fromId,
      toId,
      label,
      style: arrow,
    });
    return structuredClone(browserFallbackState.lore);
  },

  async deleteLoreGraphConnector(id: string): Promise<LoreWorkspaceDto> {
    if (isTauriRuntime()) return invoke("delete_lore_graph_connector", { id });
    browserFallbackState.lore.graph.connectors = browserFallbackState.lore.graph.connectors.filter(
      (c) => c.id !== id,
    );
    return structuredClone(browserFallbackState.lore);
  },

  async autoLayoutLoreGraph(): Promise<LoreWorkspaceDto> {
    if (isTauriRuntime()) return invoke("auto_layout_lore_graph");
    browserFallbackState.lore.graph.nodes.forEach((n, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      n.x = 60 + col * 240;
      n.y = 80 + row * 130;
    });
    return structuredClone(browserFallbackState.lore);
  },

  async ao3GetAuthStatus(): Promise<Ao3AuthStatusDto> {
    if (isTauriRuntime()) return invoke("ao3_get_auth_status");
    return structuredClone(browserFallbackState.ao3Auth);
  },

  async ao3LoginWithCookie(username: string, cookieHeader: string): Promise<Ao3AuthStatusDto> {
    if (isTauriRuntime()) return invoke("ao3_login_with_cookie", { username, cookieHeader });
    if (!username.trim() || !cookieHeader.trim()) {
      throw new Error("Enter both your AO3 username and session cookie.");
    }
    browserFallbackState.ao3Auth = { authenticated: true, username: username.trim(), pseuds: [username.trim()] };
    return structuredClone(browserFallbackState.ao3Auth);
  },

  async ao3Logout(): Promise<Ao3AuthStatusDto> {
    if (isTauriRuntime()) return invoke("ao3_logout");
    browserFallbackState.ao3Auth = { authenticated: false, username: "", pseuds: [] };
    return structuredClone(browserFallbackState.ao3Auth);
  },

  async ao3FetchWorks(pseud: string, includeDrafts: boolean): Promise<Ao3WorkSummaryDto[]> {
    if (isTauriRuntime()) return invoke("ao3_fetch_works", { pseud, includeDrafts });
    return [
      {
        workId: 10042,
        title: "Harbor Rain (AO3 Copy)",
        author: browserFallbackState.ao3Auth.username || "Author",
        fandoms: ["Original Work"],
        words: 1420,
        chapters: "2/2",
        isDraft: false,
      },
    ];
  },

  async ao3FetchWorkSkins(): Promise<Ao3WorkSkinDto[]> {
    if (isTauriRuntime()) return invoke("ao3_fetch_work_skins");
    return [];
  },

  async ao3ImportWork(workId: number): Promise<WorkspaceStateDto> {
    if (isTauriRuntime()) return invoke("ao3_import_work", { workId });
    return createSampleBrowserProject(`AO3 Work #${workId}`, true);
  },

  async getTaskManagerTelemetry(): Promise<TaskManagerTelemetryDto> {
    if (isTauriRuntime()) return invoke("get_task_manager_telemetry");
    return {
      appVersion: "1.3.0",
      osName: "Linux",
      cpuCount: 8,
      totalMemoryBytes: 16 * 1024 * 1024 * 1024,
      usedMemoryBytes: 5 * 1024 * 1024 * 1024,
      processMemoryBytes: 94 * 1024 * 1024,
      loadedChapters: browserFallbackState.workspace.chapters.length,
      offloadedChapters: 0,
      autosavedDirtyChapters: 0,
      activeChapterRamBytes: 14200,
      offloadedDiskBytes: 0,
      workSkinCssBytes: DEFAULT_CSS.length,
      metadataAndSnapshotsBytes: 2048,
      loreAndAgenticBytes: 512,
      processes: [
        { pid: 4120, name: "ensemble", status: "Running", cpuPercent: 1.2, memoryBytes: 94 * 1024 * 1024 },
      ],
    };
  },

  async getHelpTopics(): Promise<HelpTopicDto[]> {
    if (isTauriRuntime()) return invoke("get_help_topics");
    return [
      {
        id: "getting-started",
        icon: "rocket_launch",
        title: "1. Getting Started & Exporting to AO3",
        summary: "Project archives (.ao3proj), Rich Text and Raw HTML editing, and AO3 clipboard export.",
        contentHtml:
          "<h2>Getting Started</h2><p>Ensemble stores your story, chapters, Work Skin CSS, snapshots, and Lore Graph inside a portable <code>.ao3proj</code> Zstandard archive. Use <strong>Copy AO3 HTML</strong> in the titlebar when ready to paste into Archive of Our Own.</p>",
      },
      {
        id: "work-skins",
        icon: "brush",
        title: "2. AO3 Work Skins & Diagnostics",
        summary: "Using Work Skin CSS classes instead of inline style= attributes.",
        contentHtml:
          "<h2>AO3 Work Skins</h2><p>AO3 strips inline <code>style=</code> attributes. Define classes in the <strong>Work Skin CSS</strong> tab and apply them via the Work Skin Picker in the formatting toolbar.</p>",
      },
      {
        id: "mcp-agents",
        icon: "hub",
        title: "3. Embedded MCP Server & Plugins",
        summary: "Connecting local AI assistants via ws://127.0.0.1:26303 and running sandboxed .er plugins.",
        contentHtml:
          "<h2>Embedded MCP & Plugins</h2><p>Ensemble runs an embedded WebSocket MCP server at <code>ws://127.0.0.1:26303</code> and executes <code>.er</code> plugins inside a strict <code>#![forbid(unsafe_code)]</code> AST sandbox.</p>",
      },
    ];
  },

  async getAboutInfo(): Promise<AboutInfoDto> {
    if (isTauriRuntime()) return invoke("get_about_info");
    return {
      name: "Ensemble",
      version: "1.3.0",
      license: "MIT",
      description: "Local-first AO3 fanfiction writing studio with live Work Skin preview, HTML diagnostics, lore mapping, and embedded MCP.",
      repository: "https://github.com/Mizumo-prjkt/ensemble",
      mcpPort: 26303,
    };
  },

  async onWorkspaceUpdated(cb: () => void): Promise<UnlistenFn> {
    if (isTauriRuntime()) return listen("workspace-updated", () => cb());
    return () => {};
  },

  async onAgentActivity(cb: (ev: AgentActivityDto) => void): Promise<UnlistenFn> {
    if (isTauriRuntime()) return listen<AgentActivityDto>("agent-activity", (e) => cb(e.payload));
    return () => {};
  },

  async onOpenFileRequest(cb: (path: string) => void): Promise<UnlistenFn> {
    if (isTauriRuntime()) return listen<string>("single-instance-open-file", (e) => cb(e.payload));
    return () => {};
  },
};
