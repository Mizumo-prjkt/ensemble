<img src="resources/icon.png" width="100" height="100" align="left" alt="Ensemble logo">

# Ensemble

<p align="left">
  <strong>Local-First AO3 Writing Studio, Work Skin Composer & Narrative Workspace</strong>
</p>

<p align="left">
  Ensemble is a desktop creative writing studio built for Archive of Our Own (AO3) authors using <strong>Tauri v2</strong>, <strong>React 19</strong>, <strong>TypeScript</strong>, and a 7-crate <strong>Rust</strong> backend workspace. It combines a TipTap/ProseMirror rich text editor, CodeMirror 6 Raw HTML and Work Skin CSS editors, live <code>#workskin</code> preview, AO3 HTML sanitization and inline diagnostics, visual lore mapping (<code>.grph</code>), revision snapshots, sandboxed <code>.er</code> plugins, and an embedded Model Context Protocol (MCP) server inside portable <code>.ao3proj</code> Zstandard archives.
</p>

<br clear="left"/>

> [!NOTE]
> Ensemble v1.3.0 has transitioned from its legacy GTK4/Libadwaita and Qt 6 shells to **Tauri v2 + React 19 + TypeScript**, retaining the six UI-agnostic Rust core crates while delivering an Editorial Material 3 desktop interface across Linux, Windows, and macOS.

---

## Key Features

- **Editorial Material 3 Desktop Shell:** Custom 40px frameless Tauri titlebar with edge resize handles, `AO3 Reversi` dark mode, `Paper Light`, `OLED Darker`, `Follow System`, and optional `Material You` wallpaper accent extraction, paired with bundled offline fonts (`Plus Jakarta Sans`, `Literata`, `IBM Plex Mono`, and `Material Symbols Rounded`).
- **Three-Mode Synchronized Editor (Zero State Loss):** Switch freely between **Rich Text** (TipTap/ProseMirror configured with an AO3-safe HTML schema and `span`/`div` Work Skin class support), **Raw HTML** (CodeMirror 6), and **Work Skin CSS** (CodeMirror 6) while preserving scroll position, cursor selection, and undo history.
- **Live AO3 `#workskin` Preview & Diagnostics:** Side-by-side resizable preview with `Default` and `Reversi` toggles, real-time `ensemble-html` AO3 tag/attribute linting, inline squiggles, a collapsible diagnostics banner with `Jump to line`, and one-click sanitized `Copy AO3 HTML`.
- **Material 3 Context Menu (No Native `Inspect Element`):** Custom right-click menu across Rich Text, Raw HTML, Work Skin CSS, and text inputs with a quick formatting strip, `Work Skin Style` apply/remove submenu, clipboard actions, and three switchable menu styles (`Material 3 Expressive`, `Material 3 Compact`, and `Material 3 Tonal`) persisted in Settings.
- **Chapter Management & Undo Recovery:** Collapsible sidebar rail and accordion chapter list with zero-dead-space rows, hover/focus fade-overlay actions (`Rename`, `Move Up`, `Move Down`, `Duplicate`, `Delete`), `Alt+Up`/`Alt+Down` keyboard reordering, memory offloading for large multi-chapter works, and non-blocking Undo toasts on chapter deletion.
- **Direct AO3 Import:** Authenticate with your AO3 session cookie to browse works, drafts, and Work Skins and import multi-chapter works directly into Ensemble.
- **Visual Lore & Narrative Studio (`.grph`):** Manage story entities, chronological timeline events, canon conflicts, and an interactive SVG Lore Graph backed by Ensemble's `.grph` DSL (`\x89GRPH\x01\r\n`).
- **Built-in Revision Snapshots (`history.cmt`):** Record named checkpoints and inspect line-by-line unified diffs directly inside your `.ao3proj` archive without needing Git installed.
- **Sandboxed Scripting Plugins (`.er`):** Extend Ensemble with a pure-Rust (`#![forbid(unsafe_code)]`) AST interpreter enforcing resource limits, declarative UI windows, HTTPS-only mediated networking, and anti-redirect/homograph quarantine.
- **Embedded MCP Server (`ws://127.0.0.1:26303`):** Local WebSocket MCP server and stdio bridge exposing 36 tools and 8 resources for local AI writing and editing assistants (Claude Desktop, Claude Code, Cursor, Antigravity, and local LLMs).
- **Cross-Platform Task Manager & Single Instance:** Inspect live OS/RAM/chapter memory telemetry via `sysinfo` and open `.ao3proj` files cleanly from your file manager without spawning duplicate instances.

---

## Architecture

Ensemble separates domain logic into six pure Rust crates, linked into a dedicated Tauri v2 shell crate and a React 19 + TypeScript web frontend:

| Component | Responsibility |
|---|---|
| [`crates/ensemble-core`](crates/ensemble-core) | `.ao3proj` Zstandard container, `ProjectSerializer`, chapter offloading, Lore Graph (`.grph`), diff engine, and app paths |
| [`crates/ensemble-html`](crates/ensemble-html) | AO3 tag whitelist, `Ao3HtmlSanitizer`, `HtmlLinter`, `CssLinter`, `HtmlFormatter`, and `SpellChecker` |
| [`crates/ensemble-theme`](crates/ensemble-theme) | `ThemeManager`, `AppTheme` (`Light`, `Dark`, `Darker`, `Ao3Reversi`), `SkinFlavor`, and Material You wallpaper color extraction |
| [`crates/ensemble-plugin-engine`](crates/ensemble-plugin-engine) | `#![forbid(unsafe_code)]` `.er` lexer, parser, AST evaluator, `ResourceGuard`, and HTTPS domain quarantine |
| [`crates/ensemble-net`](crates/ensemble-net) | Authenticated AO3 client, HTML work/skin parser, session management, and update checker |
| [`crates/ensemble-mcp`](crates/ensemble-mcp) | Embedded WebSocket MCP server (`ws://127.0.0.1:26303`), 36 tools, 8 resources, stdio bridge, and client config installer |
| [`crates/ensemble-tauri`](crates/ensemble-tauri) | Tauri v2 desktop entrypoint, IPC commands, scoped ACL capabilities, CLI flags, single-instance lock, and `sysinfo` telemetry |
| [`src/`](src) | React 19 + TypeScript + Vite Editorial Material 3 UI, TipTap rich text editor, CodeMirror 6 code editors, and bundled fonts/icons |

---

## Sandboxed Scripting Plugins (`.er`)

Ensemble runs third-party `.er` scripts inside a pure-Rust sandbox (`#![forbid(unsafe_code)]`):

- **No Native Shared Libraries:** Pure Rust lexer, parser, and tree-walking AST interpreter with zero native `.dll`/`.so` loading.
- **Resource Quotas (`ResourceGuard`):** Enforces memory caps, AST step/execution watchdogs, and call-stack depth limits so scripts cannot freeze the editor.
- **Declarative Plugin UI:** Plugins define dialog windows (`ui.create_window`, labels, inputs, textareas, and buttons) rendered natively inside Ensemble's Material 3 modal host.
- **Strict HTTPS & Quarantine:** Network requests require `https://` on explicitly allowed domains. Insecure `http://`, redirects, or Unicode homograph spoofing attempts immediately quarantine and disable the plugin.

---

## Model Context Protocol (MCP) Integration

Ensemble runs an embedded localhost MCP WebSocket server at `ws://127.0.0.1:26303` with a stdio bridge for desktop AI tools. See [ENSEMBLE_MCP_MANUAL.md](ENSEMBLE_MCP_MANUAL.md) for the full tool reference.

```bash
# Export MCP server configuration and manual into supported local agent directories
ensemble --send-mcp-manual-to-agents

# Check embedded MCP server reachability
ensemble --mcp-status

# Run as a stdio JSON-RPC bridge connected to the active Ensemble window
ensemble --mcp-bridge
```

---

## Keyboard Shortcuts

| Shortcut | Action | Scope |
|---|---|---|
| `Ctrl+N` | New Project | Global |
| `Ctrl+O` | Open Project (`.ao3proj`) | Global |
| `Ctrl+S` | Save Project | Global |
| `Ctrl+Shift+S` | Save Project As | Global |
| `Ctrl+P` | Toggle Side-by-Side AO3 Live Preview | Editor |
| `Ctrl+1` / `Ctrl+2` / `Ctrl+3` | Switch to Rich Text / Raw HTML / Work Skin CSS | Editor |
| `Ctrl+F` | Find in Chapter | Editor |
| `Ctrl+R` | Find and Replace | Editor |
| `Ctrl+B` / `Ctrl+I` / `Ctrl+U` | Bold / Italic / Underline | Rich Text |
| `Alt+Up` / `Alt+Down` | Move Focused Chapter Up / Down | Chapter Sidebar |
| `Ctrl+,` | Open Settings & Preferences | Global |
| `F1` | Open Help Guide | Global |
| `Esc` | Close Active Menu, Popover, or Dialog | Global |

---

## Do I Need to Know Git?

No. You do not need Git installed, a GitHub account, or terminal commands to use Ensemble's revision history.

Every `.ao3proj` archive stores its own internal snapshot ledger (`history.cmt`) and unified diffs (`history/`). Open **Snapshots** from the workspace sidebar or application menu at any time to save a checkpoint with a note and inspect line-by-line additions and removals. If you already use Git, `.ao3proj` files and the MCP history tools (`get_project_history`, `add_history_commit`) work cleanly alongside external workflows.

---

## Project File Format (`.ao3proj`)

Stories are stored in a portable Zstandard-compressed (`.ao3proj`) archive:

- `manifest.json`: Project schema, chapter index, and revision metadata.
- `metadata.xml`: AO3 rating, archive warnings, categories, fandoms, relationships, characters, and freeform tags.
- `chapters/`: Individual chapter HTML files (1-based indexing with memory offloading for inactive chapters).
- `workskin.css`: Custom AO3 Work Skin stylesheet.
- `history.cmt` & `history/`: Snapshot commit log and unified diffs.
- `lore/`: Narrative graph (`.grph`), entities, timeline events, conflicts, and story plans.
- `agentic-datas/`: Shared and per-agent AI workspace memory.

---

## System Requirements & Building from Source

### Prerequisites
- **Rust:** Stable toolchain (`rustup.rs`, Rust 1.80+)
- **Node.js & pnpm:** Node.js 20+ and `pnpm`
- **Linux system libraries:**
  - **Arch Linux:** `sudo pacman -S rust cargo pkgconf webkit2gtk-4.1 gtk3 librsvg openssl`
  - **Debian / Ubuntu (22.04 / 24.04+):** `sudo apt install cargo rustc pkg-config libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libssl-dev`
  - **Fedora:** `sudo dnf install cargo rust pkgconfig webkit2gtk4.1-devel gtk3-devel librsvg2-devel openssl-devel`
- **Windows:** MSVC Build Tools (`x86_64-pc-windows-msvc`) and Microsoft Edge WebView2 Runtime (preinstalled on Windows 10/11).

### Development & Build Commands

```bash
# 1. Clone the repository
git clone https://github.com/Mizumo-prjkt/ensemble.git
cd ensemble

# 2. Install frontend dependencies (includes @tauri-apps/cli)
pnpm install

# 3. Launch Ensemble in Tauri v2 dev mode (hot-reloading Vite + Rust backend)
(cd crates/ensemble-tauri && pnpm exec tauri dev)

# 4. Build a debug binary without OS installers
(cd crates/ensemble-tauri && pnpm exec tauri build --debug --no-bundle)

# 5. Build a production release with native installers
(cd crates/ensemble-tauri && pnpm exec tauri build)

# 6. Build and package a standalone Linux AppImage (builds dist/ + embeds assets via custom-protocol)
./build.sh appimage release --cli

# 7. Run typechecks, Rust Clippy, and all workspace tests
pnpm typecheck && pnpm build
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

---

## Repository, License & Legal Notice

- **Repository:** [https://github.com/Mizumo-prjkt/ensemble](https://github.com/Mizumo-prjkt/ensemble)
- **License:** MIT License ([LICENSE](LICENSE))
- **Code of Conduct:** [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
- **Security Policy:** [SECURITY.md](SECURITY.md)

Ensemble is an independent open-source project and is not affiliated with, endorsed by, or associated with Archive of Our Own (AO3) or the Organization for Transformative Works (OTW). AO3 and OTW are registered trademarks of the Organization for Transformative Works.
