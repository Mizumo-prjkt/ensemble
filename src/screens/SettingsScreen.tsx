import { useId, useMemo, useState } from "react";
import { Button } from "../components/ui/Button";
import { Icon } from "../components/ui/Icon";
import type { PopoverMenuItem } from "../components/ui/PopoverMenu";
import { SelectField, type SelectOption } from "../components/ui/SelectField";
import { SplitPillButton } from "../components/ui/SplitPillButton";
import { EmptyStateCard } from "../components/ui/StateCards";
import { SwitchControl } from "../components/ui/SwitchControl";
import type { AppSettingsDto, ContextMenuStyle, McpStatusDto, ThemeStateDto } from "../types/ipc";

export interface SettingsScreenProps {
  themeState: ThemeStateDto;
  mcpStatus: McpStatusDto;
  hasActiveProject: boolean;
  onBackToEditor: () => void;
  onSetTheme: (theme: string) => void;
  onSetSkinFlavor: (flavor: string) => void;
  onUpdateSettings: (settings: AppSettingsDto) => void;
  onResetDefaults: () => void;
  onRescanWallpaper: () => void;
  onToggleMcp: (enabled: boolean) => void;
  onInstallMcpConfigs: () => void;
  onCopyMcpEndpoint: () => void;
  onOpenPlugins?: () => void;
  onOpenMarketplace?: () => void;
  showHeaderBack?: boolean;
}

type SettingsCategoryId =
  | "appearance"
  | "editor"
  | "preview"
  | "mcp"
  | "plugins"
  | "shortcuts";

interface CategoryMeta {
  id: SettingsCategoryId;
  label: string;
  icon: string;
  keywords: string;
}

const CATEGORIES: CategoryMeta[] = [
  {
    id: "appearance",
    label: "Appearance & Theme",
    icon: "palette",
    keywords: "theme surface reversi paper light oled darker follow system material you wallpaper accent context menu style",
  },
  {
    id: "editor",
    label: "Editor & Linting",
    icon: "edit_note",
    keywords: "font literata georgia plus jakarta sans ibm plex mono monospace size html format lint tag errors hover scroll cursor tab",
  },
  {
    id: "preview",
    label: "AO3 Preview & Skins",
    icon: "visibility",
    keywords: "ao3 workskin body preview gpu hardware acceleration rendering",
  },
  {
    id: "mcp",
    label: "AI & MCP Server",
    icon: "hub",
    keywords: "mcp websocket endpoint 26303 client config llm bridge workspace access reset defaults",
  },
  {
    id: "plugins",
    label: "Plugins & Security",
    icon: "shield",
    keywords: "plugins sandbox er forbid unsafe code domain quarantine memory cap api access marketplace",
  },
  {
    id: "shortcuts",
    label: "Keyboard Shortcuts",
    icon: "keyboard",
    keywords: "keyboard shortcuts hotkeys ctrl save open new find replace preview preferences help",
  },
];

interface ThemeCardOption {
  id: "system" | "paper-light" | "reversi" | "darker";
  label: string;
  description: string;
  previewBg: string;
  previewSurface: string;
  previewAccent: string;
  previewText: string;
  isSplitPreview?: boolean;
}

const THEME_CARDS: ThemeCardOption[] = [
  {
    id: "system",
    label: "Follow System",
    description: "Matches your OS dark or light mode.",
    previewBg: "#1e1b1c",
    previewSurface: "#faf7f4",
    previewAccent: "#990000",
    previewText: "#efeae6",
    isSplitPreview: true,
  },
  {
    id: "paper-light",
    label: "Paper Light",
    description: "Warm editorial paper for daylight drafting.",
    previewBg: "#faf7f4",
    previewSurface: "#f1ebe5",
    previewAccent: "#990000",
    previewText: "#1d191a",
  },
  {
    id: "reversi",
    label: "AO3 Reversi",
    description: "Signature dark charcoal studio with lifted crimson.",
    previewBg: "#141213",
    previewSurface: "#1e1b1c",
    previewAccent: "#f07a7a",
    previewText: "#efeae6",
  },
  {
    id: "darker",
    label: "OLED Darker",
    description: "True black canvas for low-light focus.",
    previewBg: "#000000",
    previewSurface: "#0c0b0d",
    previewAccent: "#f07a7a",
    previewText: "#f5f1ee",
  },
];

const MENU_STYLE_OPTIONS: SelectOption[] = [
  { value: "material-expressive", label: "Material 3 Expressive (Default)" },
  { value: "material-compact", label: "Material 3 Compact" },
  { value: "material-tonal", label: "Material 3 Tonal" },
];

const PROSE_FONT_OPTIONS: SelectOption[] = [
  { value: "Literata", label: "Literata", description: "Editorial serif tuned for long-form prose" },
  { value: "Georgia", label: "Georgia", description: "Classic system reading serif" },
  { value: "Plus Jakarta Sans", label: "Plus Jakarta Sans", description: "Clean geometric sans-serif" },
];

const CODE_FONT_OPTIONS: SelectOption[] = [
  { value: "IBM Plex Mono", label: "IBM Plex Mono", description: "Crisp monospace for HTML tags and CSS" },
  { value: "monospace", label: "System Monospace", description: "Default platform fixed-width font" },
];

const FONT_SIZE_OPTIONS: SelectOption[] = [
  { value: "14", label: "14 px", description: "Compact manuscript measure" },
  { value: "15", label: "15 px", description: "Slightly tighter reading size" },
  { value: "16", label: "16 px", description: "Default editorial prose size" },
  { value: "18", label: "18 px", description: "Comfortable large print" },
  { value: "20", label: "20 px", description: "High-visibility drafting size" },
];

interface ShortcutEntry {
  action: string;
  scope: string;
  keys: string;
}

const KEYBOARD_SHORTCUTS: ShortcutEntry[] = [
  { action: "New Project", scope: "Global", keys: "Ctrl+N" },
  { action: "Open Project", scope: "Global", keys: "Ctrl+O" },
  { action: "Save Project", scope: "Editor", keys: "Ctrl+S" },
  { action: "Save Project As", scope: "Editor", keys: "Ctrl+Shift+S" },
  { action: "Toggle AO3 Live Preview", scope: "Editor", keys: "Ctrl+P" },
  { action: "Find in Chapter", scope: "Editor", keys: "Ctrl+F" },
  { action: "Find and Replace", scope: "Editor", keys: "Ctrl+R" },
  { action: "Switch to Rich Text Mode", scope: "Editor", keys: "Ctrl+1" },
  { action: "Switch to Raw HTML Mode", scope: "Editor", keys: "Ctrl+2" },
  { action: "Switch to Work Skin CSS", scope: "Editor", keys: "Ctrl+3" },
  { action: "Open Settings & Preferences", scope: "Global", keys: "Ctrl+," },
  { action: "Open Help Guide", scope: "Global", keys: "F1" },
  { action: "Close Active Menu or Dialog", scope: "Global", keys: "Esc" },
];

function resolveSelectedThemeCard(themeState: ThemeStateDto): ThemeCardOption["id"] {
  const pref = themeState.settings.theme.toLowerCase();
  if (pref === "system") return "system";
  const current = themeState.currentTheme.toLowerCase();
  if (current === "paper-light" || current === "light" || !themeState.isDarkMode) return "paper-light";
  if (current === "darker" || themeState.isOledMode) return "darker";
  return "reversi";
}

function matchesFilter(query: string, ...fields: string[]): boolean {
  if (!query) return true;
  const hay = fields.join(" ").toLowerCase();
  return query
    .split(/\s+/)
    .filter(Boolean)
    .every((token) => hay.includes(token));
}

export function SettingsScreen({
  themeState,
  mcpStatus,
  hasActiveProject,
  onBackToEditor,
  onSetTheme,
  onSetSkinFlavor,
  onUpdateSettings,
  onResetDefaults,
  onRescanWallpaper,
  onToggleMcp,
  onInstallMcpConfigs,
  onCopyMcpEndpoint,
  onOpenPlugins,
  onOpenMarketplace,
  showHeaderBack = true,
}: SettingsScreenProps) {
  const searchInputId = useId();
  const [activeCategory, setActiveCategory] = useState<SettingsCategoryId>("appearance");
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedEndpoint, setCopiedEndpoint] = useState(false);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;
  const activeThemeCard = resolveSelectedThemeCard(themeState);

  const updateSetting = <K extends keyof AppSettingsDto>(key: K, value: AppSettingsDto[K]) => {
    onUpdateSettings({
      ...themeState.settings,
      [key]: value,
    });
  };

  const handleCopyEndpoint = () => {
    onCopyMcpEndpoint();
    setCopiedEndpoint(true);
    window.setTimeout(() => setCopiedEndpoint(false), 1800);
  };

  const resetMenuItems: PopoverMenuItem[] = [
    {
      id: "reset-all",
      label: "Reset All Preferences",
      icon: "restart_alt",
      danger: true,
      onSelect: onResetDefaults,
    },
    {
      id: "reset-theme",
      label: "Reset Theme to AO3 Reversi",
      icon: "palette",
      onSelect: () => {
        onSetTheme("reversi");
        onSetSkinFlavor("ensemble");
      },
    },
    {
      id: "reset-typography",
      label: "Reset Typography Defaults",
      icon: "title",
      onSelect: () => {
        onUpdateSettings({
          ...themeState.settings,
          proseFont: "Literata",
          codeFont: "IBM Plex Mono",
          proseFontSize: 16,
        });
      },
    },
  ];

  // Filter visibility helpers for live search across all sections
  const showAppearanceTheme = isSearching
    ? matchesFilter(
        normalizedQuery,
        "theme surface mode follow system paper light ao3 reversi oled darker appearance",
      )
    : activeCategory === "appearance";

  const showMaterialYou = isSearching
    ? matchesFilter(
        normalizedQuery,
        "material you wallpaper accent color rescan dynamic palette",
        themeState.wallpaperName,
        themeState.wallpaperStatus,
      )
    : activeCategory === "appearance";

  const showTypography = isSearching
    ? matchesFilter(
        normalizedQuery,
        "manuscript typography font prose literata georgia plus jakarta sans code html css ibm plex mono monospace size",
      )
    : activeCategory === "editor";

  const showEditorSwitches = isSearching
    ? matchesFilter(
        normalizedQuery,
        "auto-format ao3 html save highlight tag errors inline hover element info preserve scroll cursor mode tabs",
      )
    : activeCategory === "editor";

  const showPreviewSkins = isSearching
    ? matchesFilter(
        normalizedQuery,
        "ao3 preview workskin body mimic gpu hardware acceleration rendering",
      )
    : activeCategory === "preview";

  const showMcpServer = isSearching
    ? matchesFilter(
        normalizedQuery,
        "ai embedded mcp server websocket endpoint 26303 workspace access local llm bridge install client config reset defaults",
        mcpStatus.endpoint,
      )
    : activeCategory === "mcp";

  const showPluginsSecurity = isSearching
    ? matchesFilter(
        normalizedQuery,
        "plugins security sandbox er forbid unsafe code domain quarantine memory cap api access marketplace",
      )
    : activeCategory === "plugins";

  const filteredShortcuts = useMemo(() => {
    if (!isSearching) return KEYBOARD_SHORTCUTS;
    return KEYBOARD_SHORTCUTS.filter((item) =>
      matchesFilter(normalizedQuery, item.action, item.scope, item.keys, "keyboard shortcut"),
    );
  }, [isSearching, normalizedQuery]);

  const showShortcuts = isSearching
    ? filteredShortcuts.length > 0
    : activeCategory === "shortcuts";

  const hasAnySearchMatch =
    showAppearanceTheme ||
    showMaterialYou ||
    showTypography ||
    showEditorSwitches ||
    showPreviewSkins ||
    showMcpServer ||
    showPluginsSecurity ||
    showShortcuts;

  const proseFontValue = PROSE_FONT_OPTIONS.some((o) => o.value === themeState.settings.proseFont)
    ? themeState.settings.proseFont
    : "Literata";

  const codeFontValue = CODE_FONT_OPTIONS.some((o) => o.value === themeState.settings.codeFont)
    ? themeState.settings.codeFont
    : "IBM Plex Mono";

  const fontSizeValue = FONT_SIZE_OPTIONS.some(
    (o) => o.value === String(themeState.settings.proseFontSize),
  )
    ? String(themeState.settings.proseFontSize)
    : "16";

  return (
    <div className="settings-screen">
      <header className="settings-topbar">
        <div className="settings-topbar__left">
          {showHeaderBack && (
            <Button variant="tonal" size="sm" icon="arrow_back" onClick={onBackToEditor}>
              {hasActiveProject ? "Back to Editor" : "Back to Welcome"}
            </Button>
          )}
          <div className="settings-topbar__titles">
            <h1 className="settings-topbar__heading">Settings & Preferences</h1>
          </div>
        </div>

        <div className="settings-search">
          <label htmlFor={searchInputId} className="settings-search__label">
            Search settings
          </label>
          <div className="settings-search__box">
            <Icon name="search" size={16} className="settings-search__icon" />
            <input
              id={searchInputId}
              type="search"
              className="settings-search__input"
              placeholder="Search settings..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="settings-search__clear"
                aria-label="Clear settings search"
                onClick={() => setSearchQuery("")}
              >
                <Icon name="close" size={14} />
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="settings-layout">
        <nav className="settings-rail" aria-label="Settings categories">
          <ul className="settings-rail__list">
            {CATEGORIES.map((cat) => {
              const isActive = !isSearching && activeCategory === cat.id;
              return (
                <li key={cat.id}>
                  <button
                    type="button"
                    aria-current={isActive ? "page" : undefined}
                    className={`settings-rail__item${isActive ? " is-active" : ""}`}
                    onClick={() => {
                      setSearchQuery("");
                      setActiveCategory(cat.id);
                    }}
                  >
                    {isActive && <span className="settings-rail__bar" aria-hidden="true" />}
                    <Icon name={cat.icon} size={18} filled={isActive} />
                    <span className="settings-rail__label">{cat.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <main className="settings-content" aria-label="Settings panels">
          <div className="settings-content__inner">
            {isSearching && (
              <div className="settings-search-banner" role="status" aria-live="polite">
                <span>
                  Showing settings matching <strong>"{searchQuery.trim()}"</strong>
                </span>
                <Button variant="text" size="sm" onClick={() => setSearchQuery("")}>
                  Clear filter
                </Button>
              </div>
            )}

            {isSearching && !hasAnySearchMatch && (
              <EmptyStateCard
                icon="search"
                title={`No settings match "${searchQuery.trim()}"`}
                description="Try searching for theme, font, Work Skin, MCP, sandbox, or shortcut keys."
                actionLabel="Clear filter"
                onAction={() => setSearchQuery("")}
              />
            )}

            {showAppearanceTheme && (
              <section className="settings-card" aria-labelledby="settings-heading-theme">
                <div className="settings-card__header">
                  <div>
                    <h2 id="settings-heading-theme" className="settings-card__title">
                      Theme & Surface Mode
                    </h2>
                    <p className="settings-card__subtitle">
                      Applies Editorial Material 3 tokens across the shell, toolbars, and manuscript canvas.
                    </p>
                  </div>
                </div>

                <div
                  className="theme-preview-grid"
                  role="radiogroup"
                  aria-label="Theme and surface mode"
                >
                  {THEME_CARDS.map((card) => {
                    const isSelected = activeThemeCard === card.id;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        className={`theme-preview-card${isSelected ? " is-selected" : ""}`}
                        onClick={() => onSetTheme(card.id)}
                      >
                        <div
                          className="theme-preview-card__swatch"
                          aria-hidden="true"
                          style={{ backgroundColor: card.previewBg }}
                        >
                          {card.isSplitPreview ? (
                            <div className="theme-preview-card__split">
                              <span
                                className="theme-preview-card__split-half"
                                style={{ backgroundColor: "#141213" }}
                              />
                              <span
                                className="theme-preview-card__split-half"
                                style={{ backgroundColor: "#faf7f4" }}
                              />
                            </div>
                          ) : null}
                          <span
                            className="theme-preview-card__mini-bar"
                            style={{ backgroundColor: card.previewSurface }}
                          >
                            <span
                              className="theme-preview-card__mini-dot"
                              style={{ backgroundColor: card.previewAccent }}
                            />
                          </span>
                          <span className="theme-preview-card__mini-lines">
                            <span
                              className="theme-preview-card__mini-line is-wide"
                              style={{ backgroundColor: card.previewText }}
                            />
                            <span
                              className="theme-preview-card__mini-line is-short"
                              style={{ backgroundColor: card.previewAccent }}
                            />
                          </span>
                        </div>

                        <div className="theme-preview-card__meta">
                          <span className="theme-preview-card__title-row">
                            <span className="theme-preview-card__title">{card.label}</span>
                            {isSelected && (
                              <Icon
                                name="check_circle"
                                size={16}
                                filled
                                className="theme-preview-card__check"
                              />
                            )}
                          </span>
                          <span className="theme-preview-card__desc">{card.description}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {showAppearanceTheme && (
              <section className="settings-card" aria-labelledby="settings-heading-menustyle">
                <div className="settings-card__header">
                  <div>
                    <h2 id="settings-heading-menustyle" className="settings-card__title">
                      Context Menu & Popover Style
                    </h2>
                    <p className="settings-card__subtitle">
                      Replaces the native browser context menu (and disables Inspect Element) with an Editorial Material 3 menu across editors and inputs.
                    </p>
                  </div>
                </div>

                <SelectField
                  label="Menu Density & Surface"
                  value={themeState.settings.contextMenuStyle || "material-expressive"}
                  options={MENU_STYLE_OPTIONS}
                  helperText="You can also switch menu styles directly from any right-click Menu Style submenu."
                  onChange={(val) => updateSetting("contextMenuStyle", val as ContextMenuStyle)}
                />
              </section>
            )}

            {showMaterialYou && (
              <section className="settings-card" aria-labelledby="settings-heading-materialyou">
                <div className="settings-card__header">
                  <div>
                    <h2 id="settings-heading-materialyou" className="settings-card__title">
                      Material You Wallpaper Accent
                    </h2>
                    <p className="settings-card__subtitle">
                      Extracts an adaptive accent color from your desktop wallpaper. Selecting Material You switches away from AO3 Reversi to neutral dark or light surfaces.
                    </p>
                  </div>
                </div>

                <SwitchControl
                  label="Use Material You Wallpaper Accent"
                  description="Adapt tonal surface highlights from your active desktop background."
                  checked={themeState.isMaterialYou}
                  onChange={(checked) => onSetSkinFlavor(checked ? "materialyou" : "ensemble")}
                />

                <div className="settings-wallpaper-row">
                  <div className="settings-wallpaper-info">
                    <span
                      className="settings-wallpaper-swatch"
                      aria-hidden="true"
                      style={{ backgroundColor: themeState.materialYouAccentHex || "#990000" }}
                    />
                    <div className="settings-wallpaper-text">
                      <span className="settings-wallpaper-name">
                        {themeState.wallpaperName || "Default Palette"}
                      </span>
                      <span className="settings-wallpaper-status">
                        {themeState.wallpaperStatus || "AO3 Reversi editorial defaults"}
                      </span>
                    </div>
                  </div>
                  <Button
                    variant="outlined"
                    size="sm"
                    icon="refresh"
                    onClick={onRescanWallpaper}
                  >
                    Rescan Wallpaper
                  </Button>
                </div>
              </section>
            )}

            {showTypography && (
              <section className="settings-card" aria-labelledby="settings-heading-typography">
                <div className="settings-card__header">
                  <div>
                    <h2 id="settings-heading-typography" className="settings-card__title">
                      Manuscript Typography
                    </h2>
                    <p className="settings-card__subtitle">
                      Controls fonts and scale for the Rich Text canvas and Raw HTML / Work Skin CSS panes.
                    </p>
                  </div>
                </div>

                <div className="settings-fields-grid">
                  <SelectField
                    label="Manuscript Prose Font"
                    value={proseFontValue}
                    options={PROSE_FONT_OPTIONS}
                    onChange={(val) => updateSetting("proseFont", val)}
                    helperText="Used in Rich Text drafting and chapter headings."
                  />
                  <SelectField
                    label="HTML / CSS Code Font"
                    value={codeFontValue}
                    options={CODE_FONT_OPTIONS}
                    onChange={(val) => updateSetting("codeFont", val)}
                    helperText="Used in Raw HTML and Work Skin CSS tabs."
                  />
                  <SelectField
                    label="Prose Font Size"
                    value={fontSizeValue}
                    options={FONT_SIZE_OPTIONS}
                    onChange={(val) => updateSetting("proseFontSize", Number(val))}
                    helperText="Applies to manuscript body copy in Rich Text."
                  />
                </div>
              </section>
            )}

            {showEditorSwitches && (
              <section className="settings-card" aria-labelledby="settings-heading-editor-behavior">
                <div className="settings-card__header">
                  <div>
                    <h2 id="settings-heading-editor-behavior" className="settings-card__title">
                      HTML Formatting & Linting
                    </h2>
                    <p className="settings-card__subtitle">
                      Keep markup compliant with AO3 tag rules and preserve drafting context between mode switches.
                    </p>
                  </div>
                </div>

                <div className="settings-switch-list">
                  <SwitchControl
                    label="Auto-Format AO3 HTML on Save"
                    description="Normalize indentation and paragraph breaks before writing .ao3proj archives."
                    checked={themeState.settings.autoFormatHtml}
                    onChange={(checked) => updateSetting("autoFormatHtml", checked)}
                  />
                  <SwitchControl
                    label="Highlight AO3 Tag Errors Inline"
                    description="Underline disallowed attributes, inline styles, and unclosed tags in Raw HTML."
                    checked={themeState.settings.highlightErrors}
                    onChange={(checked) => updateSetting("highlightErrors", checked)}
                  />
                  <SwitchControl
                    label="Show Hover Element Info"
                    description="Display AO3 tag allowance and Work Skin class details on hover."
                    checked={themeState.settings.hoverElementInfo}
                    onChange={(checked) => updateSetting("hoverElementInfo", checked)}
                  />
                  <SwitchControl
                    label="Preserve Scroll & Cursor Across Mode Tabs"
                    description="Retain scroll position, selection, and undo history when switching between Rich Text, Raw HTML, and Work Skin CSS."
                    checked={themeState.settings.preserveTabState}
                    onChange={(checked) => updateSetting("preserveTabState", checked)}
                  />
                </div>
              </section>
            )}

            {showPreviewSkins && (
              <section className="settings-card" aria-labelledby="settings-heading-preview">
                <div className="settings-card__header">
                  <div>
                    <h2 id="settings-heading-preview" className="settings-card__title">
                      AO3 Preview & Rendering
                    </h2>
                    <p className="settings-card__subtitle">
                      Configure how the live #workskin preview mirrors Archive of Our Own stylesheets.
                    </p>
                  </div>
                </div>

                <div className="settings-switch-list">
                  <SwitchControl
                    label="Mimic AO3 #workskin Body"
                    description="Scope live preview rules to AO3's userstuff and #workskin container defaults."
                    checked={themeState.settings.mimicAo3Body}
                    onChange={(checked) => updateSetting("mimicAo3Body", checked)}
                  />
                  <SwitchControl
                    label="GPU Hardware Acceleration"
                    description="Use WebView hardware compositing for smoother scrolling in long multi-chapter works."
                    checked={themeState.settings.gpuAcceleration}
                    onChange={(checked) => updateSetting("gpuAcceleration", checked)}
                  />
                </div>
              </section>
            )}

            {showMcpServer && (
              <section className="settings-card" aria-labelledby="settings-heading-mcp">
                <div className="settings-card__header">
                  <div>
                    <h2 id="settings-heading-mcp" className="settings-card__title">
                      AI & Embedded MCP Server
                    </h2>
                    <p className="settings-card__subtitle">
                      Expose live project chapters, AO3 lint checks, and Lore Graph tools over local WebSocket IPC.
                    </p>
                  </div>
                </div>

                <div className="settings-mcp-endpoint-box">
                  <div className="settings-mcp-endpoint-box__info">
                    <span className="settings-mcp-endpoint-box__status">
                      <Icon
                        name={mcpStatus.running ? "check_circle" : "pause_circle"}
                        size={16}
                        className={
                          mcpStatus.running
                            ? "settings-mcp-status-icon is-online"
                            : "settings-mcp-status-icon is-offline"
                        }
                      />
                      <span>
                        {mcpStatus.running
                          ? `Listening (${mcpStatus.connectedClients} ${mcpStatus.connectedClients === 1 ? "client" : "clients"} connected)`
                          : "Embedded MCP server is stopped"}
                      </span>
                    </span>
                    <code className="settings-mcp-endpoint-box__code">{mcpStatus.endpoint}</code>
                    {mcpStatus.discoveryFilePath && (
                      <span className="settings-mcp-endpoint-box__discovery">
                        Discovery file: <code>{mcpStatus.discoveryFilePath}</code>
                      </span>
                    )}
                  </div>
                  <Button
                    variant="outlined"
                    size="sm"
                    icon={copiedEndpoint ? "check" : "content_copy"}
                    onClick={handleCopyEndpoint}
                  >
                    {copiedEndpoint ? "Copied" : "Copy Endpoint"}
                  </Button>
                </div>

                <div className="settings-switch-list">
                  <SwitchControl
                    label="Enable Embedded MCP Server"
                    description={`Run the local WebSocket MCP server on port ${mcpStatus.port}.`}
                    checked={mcpStatus.running}
                    onChange={onToggleMcp}
                  />
                  <SwitchControl
                    label="Allow MCP Workspace Access"
                    description="Permit connected local agents to read and edit open chapters, Work Skins, and Lore Graph entries."
                    checked={themeState.settings.allowMcpAccess}
                    onChange={(checked) => updateSetting("allowMcpAccess", checked)}
                  />
                  <SwitchControl
                    label="Allow Local LLM MCP Bridge"
                    description="Advertise Ensemble's discovery profile to local LLM clients on this machine."
                    checked={themeState.settings.localLlmsMcpEnabled}
                    onChange={(checked) => updateSetting("localLlmsMcpEnabled", checked)}
                  />
                </div>

                <div className="settings-actions-row">
                  <Button variant="tonal" icon="hub" onClick={onInstallMcpConfigs}>
                    Install MCP Client Config
                  </Button>
                  <SplitPillButton
                    label="Reset Defaults"
                    icon="restart_alt"
                    variant="outlined"
                    align="right"
                    onPrimaryClick={onResetDefaults}
                    items={resetMenuItems}
                    footer="Restores factory AO3 Reversi studio defaults."
                  />
                </div>
              </section>
            )}

            {showPluginsSecurity && (
              <section className="settings-card" aria-labelledby="settings-heading-plugins">
                <div className="settings-card__header">
                  <div>
                    <h2 id="settings-heading-plugins" className="settings-card__title">
                      Plugins & Security Sandbox
                    </h2>
                    <p className="settings-card__subtitle">
                      Ensemble executes .er plugins inside a memory-capped, #![forbid(unsafe_code)] AST interpreter with explicit HTTPS domain quarantine.
                    </p>
                  </div>
                </div>

                <div className="settings-security-well">
                  <Icon name="shield" size={18} className="settings-security-well__icon" />
                  <div className="settings-security-well__body">
                    <div className="settings-security-well__title">
                      Zero native code execution, 64 MB per-plugin memory cap
                    </div>
                    <p className="settings-security-well__desc">
                      Plugins cannot access arbitrary filesystem paths or undeclared hosts. Outbound network calls outside a plugin's allowlist are quarantined automatically.
                    </p>
                  </div>
                </div>

                <div className="settings-switch-list">
                  <SwitchControl
                    label="Allow Plugin API Access"
                    description="Allow enabled .er plugins to read active chapter HTML and register toolbar actions."
                    checked={themeState.settings.allowApiAccess}
                    onChange={(checked) => updateSetting("allowApiAccess", checked)}
                  />
                </div>

                {(onOpenPlugins || onOpenMarketplace) && (
                  <div className="settings-actions-row">
                    {onOpenPlugins && (
                      <Button variant="tonal" icon="extension" onClick={onOpenPlugins}>
                        Manage Installed Plugins
                      </Button>
                    )}
                    {onOpenMarketplace && (
                      <Button variant="outlined" icon="science" onClick={onOpenMarketplace}>
                        Browse Sample Plugins
                      </Button>
                    )}
                  </div>
                )}
              </section>
            )}

            {showShortcuts && (
              <section className="settings-card" aria-labelledby="settings-heading-shortcuts">
                <div className="settings-card__header">
                  <div>
                    <h2 id="settings-heading-shortcuts" className="settings-card__title">
                      Keyboard Shortcuts
                    </h2>
                    <p className="settings-card__subtitle">
                      Core navigation and drafting bindings across the Tauri desktop shell.
                    </p>
                  </div>
                </div>

                <div className="settings-shortcuts-wrap">
                  <table className="settings-shortcuts-table">
                    <thead>
                      <tr>
                        <th scope="col">Action</th>
                        <th scope="col">Scope</th>
                        <th scope="col" className="is-right">
                          Shortcut
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredShortcuts.map((item) => (
                        <tr key={item.action}>
                          <td>{item.action}</td>
                          <td>
                            <span className="settings-shortcut-scope">{item.scope}</span>
                          </td>
                          <td className="is-right">
                            <kbd className="settings-shortcut-kbd">{item.keys}</kbd>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
