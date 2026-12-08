import { useEffect, useRef, type RefObject } from "react";
import type { ThemePreference } from "../../types/ipc";
import { Icon } from "../ui/Icon";

export interface ThemeSwitcherPopoverProps {
  open: boolean;
  onClose: () => void;
  anchorRef: RefObject<HTMLElement | null>;
  activePreference: ThemePreference;
  onSelectPreference: (preference: ThemePreference) => void;
  materialYouAccentHex?: string;
}

interface ThemeOptionMeta {
  id: ThemePreference;
  label: string;
  hint: string;
  swatchSurface: string;
  swatchAccent: string;
}

const THEME_OPTIONS: ThemeOptionMeta[] = [
  {
    id: "system",
    label: "Follow System",
    hint: "Match OS dark or light mode",
    swatchSurface: "#272325",
    swatchAccent: "#f07a7a",
  },
  {
    id: "paper-light",
    label: "Paper Light",
    hint: "Warm editorial paper",
    swatchSurface: "#faf7f4",
    swatchAccent: "#990000",
  },
  {
    id: "reversi",
    label: "AO3 Reversi",
    hint: "High-contrast dark studio",
    swatchSurface: "#141213",
    swatchAccent: "#990000",
  },
  {
    id: "darker",
    label: "OLED Darker",
    hint: "True black background",
    swatchSurface: "#000000",
    swatchAccent: "#990000",
  },
  {
    id: "material-you",
    label: "Material You",
    hint: "Adaptive wallpaper palette",
    swatchSurface: "#1e1b1c",
    swatchAccent: "#f07a7a",
  },
];

export function ThemeSwitcherPopover({
  open,
  onClose,
  anchorRef,
  activePreference,
  onSelectPreference,
  materialYouAccentHex,
}: ThemeSwitcherPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const frame = requestAnimationFrame(() => {
      const checked = popoverRef.current?.querySelector<HTMLButtonElement>(
        '[role="radio"][aria-checked="true"]',
      );
      const first = popoverRef.current?.querySelector<HTMLButtonElement>('[role="radio"]');
      (checked ?? first)?.focus();
    });

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (popoverRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        anchorRef.current?.focus();
        return;
      }

      if (event.key === "Tab") {
        onClose();
        return;
      }

      const radios = Array.from(
        popoverRef.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [],
      );
      if (radios.length === 0) return;

      const idx = radios.findIndex((el) => el === document.activeElement);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        radios[idx < 0 ? 0 : (idx + 1) % radios.length]?.focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        radios[idx <= 0 ? radios.length - 1 : idx - 1]?.focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        radios[0]?.focus();
      } else if (event.key === "End") {
        event.preventDefault();
        radios[radios.length - 1]?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose, anchorRef]);

  if (!open) return null;

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Theme and surface mode"
      className="theme-switcher-popover"
    >
      <div className="theme-switcher-popover__header">Appearance Theme</div>
      <div className="theme-switcher-popover__group" role="radiogroup" aria-label="Appearance theme">
        {THEME_OPTIONS.map((opt) => {
          const isSelected = opt.id === activePreference;
          const accentColor =
            opt.id === "material-you" && materialYouAccentHex
              ? materialYouAccentHex
              : opt.swatchAccent;

          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              className={`theme-switcher-option${isSelected ? " is-selected" : ""}`}
              onClick={() => {
                onSelectPreference(opt.id);
                onClose();
                anchorRef.current?.focus();
              }}
            >
              <span
                className="theme-switcher-option__swatch"
                aria-hidden="true"
                style={{ backgroundColor: opt.swatchSurface }}
              >
                <span
                  className="theme-switcher-option__swatch-bar"
                  style={{ backgroundColor: accentColor }}
                />
              </span>
              <span className="theme-switcher-option__text">
                <span className="theme-switcher-option__label">{opt.label}</span>
                <span className="theme-switcher-option__hint">{opt.hint}</span>
              </span>
              {isSelected && (
                <Icon
                  name="check_circle"
                  size={16}
                  filled
                  className="theme-switcher-option__check"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
