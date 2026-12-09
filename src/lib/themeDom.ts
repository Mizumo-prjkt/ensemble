import type { ThemePreference, ThemeStateDto } from "../types/ipc";

const TOKEN_CSS_VAR_KEYS: [keyof ThemeStateDto["tokens"], string][] = [
  ["surfaceBase", "--color-surface-base"],
  ["surfaceContainer", "--color-surface-container"],
  ["surfaceContainerHigh", "--color-surface-container-high"],
  ["surfaceElevated", "--color-surface-elevated"],
  ["textPrimary", "--color-text-primary"],
  ["textSecondary", "--color-text-secondary"],
  ["accentPrimary", "--color-accent-primary"],
  ["accentPrimaryHover", "--color-accent-primary-hover"],
  ["accentOnPrimary", "--color-accent-on-primary"],
  ["accentText", "--color-accent-text"],
  ["accentTonalBg", "--color-accent-tonal-bg"],
  ["accentOnTonal", "--color-accent-on-tonal"],
  ["borderSubtle", "--color-border-subtle"],
  ["borderOutline", "--color-border-outline"],
  ["focusRing", "--color-focus-ring"],
  ["statusSuccess", "--color-status-success"],
  ["statusWarning", "--color-status-warning"],
  ["statusDanger", "--color-status-danger"],
  ["elevationOverlay", "--elevation-overlay"],
];

export function applyDocumentTheme(
  themeState: ThemeStateDto,
  pref: ThemePreference,
): void {
  const root = document.documentElement;
  let attr = themeState.tokens.themeAttribute || "reversi";

  if (
    pref === "system" &&
    typeof window !== "undefined" &&
    window.matchMedia
  ) {
    const prefersDark = window.matchMedia(
      "(prefers-color-scheme: dark)",
    ).matches;
    attr = prefersDark ? "reversi" : "paper-light";
  }

  root.setAttribute("data-theme", attr);
  root.setAttribute(
    "data-menu-style",
    themeState.settings.contextMenuStyle || "material-expressive",
  );

  if (themeState.isMaterialYou) {
    for (const [key, cssVar] of TOKEN_CSS_VAR_KEYS) {
      root.style.setProperty(cssVar, themeState.tokens[key]);
    }
  } else {
    for (const [, cssVar] of TOKEN_CSS_VAR_KEYS) {
      root.style.removeProperty(cssVar);
    }
  }

  const sizePx = Math.min(
    24,
    Math.max(12, themeState.settings.proseFontSize || 16),
  );
  root.style.setProperty("--prose-font-size", `${sizePx}px`);
  root.style.setProperty("--prose-line-height", `${Math.round(sizePx * 1.625)}px`);
}

export function derivePreferenceFromTheme(
  themeState: ThemeStateDto,
): ThemePreference {
  if (themeState.isMaterialYou) return "material-you";
  if (themeState.isOledMode) return "darker";
  if (!themeState.isDarkMode) return "paper-light";
  return "reversi";
}
