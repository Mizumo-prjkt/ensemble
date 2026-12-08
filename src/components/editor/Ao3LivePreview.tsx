import { useMemo, useState } from "react";

export type Ao3PreviewTheme = "default" | "reversi";

export interface Ao3LivePreviewProps {
  chapterTitle: string;
  chapterHtml: string;
  workSkinCss: string;
  initialPreviewTheme?: Ao3PreviewTheme;
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildAo3PreviewSrcDoc(
  chapterTitle: string,
  chapterHtml: string,
  workSkinCss: string,
  previewTheme: Ao3PreviewTheme,
): string {
  const safeWorkSkin = workSkinCss.replace(/<\/style/gi, "<\\/style");
  const safeChapterHtml = chapterHtml
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  const hasVisibleBody = safeChapterHtml.replace(/<[^>]*>/g, "").trim().length > 0;
  const bodyContent = hasVisibleBody
    ? safeChapterHtml
    : '<p class="preview-empty-hint">Start drafting your chapter to inspect live AO3 typography and Work Skin rules.</p>';

  return `<!DOCTYPE html>
<html lang="en" data-ao3-preview="${previewTheme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AO3 Preview</title>
<style>
@layer ao3-base, workskin, reversi-override;

@layer ao3-base {
  :root {
    --ao3-bg: #ffffff;
    --ao3-fg: #2a2a2a;
    --ao3-muted: #595959;
    --ao3-border: #d4d4d4;
    --ao3-heading: #1a1a1a;
    --ao3-link: #990000;
    --ao3-code-bg: #f3f3f3;
  }

  html, body {
    margin: 0;
    padding: 0;
    background-color: var(--ao3-bg);
    color: var(--ao3-fg);
    font-family: "Lucida Grande", "Lucida Sans Unicode", Verdana, Helvetica, sans-serif;
    font-size: 16px;
    line-height: 1.55;
  }

  #workskin {
    box-sizing: border-box;
    max-width: 52rem;
    margin: 0 auto;
    padding: 1.5rem 2rem 2.5rem;
    background-color: var(--ao3-bg);
    color: var(--ao3-fg);
    min-height: 100vh;
  }

  #workskin *, #workskin *::before, #workskin *::after {
    box-sizing: border-box;
  }

  #chapter-title {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 1.5rem;
    font-weight: 700;
    color: var(--ao3-heading);
    margin: 0 0 1.25rem 0;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid var(--ao3-border);
  }

  #chapter-content {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 1rem;
    line-height: 1.65;
  }

  #chapter-content p {
    margin: 0 0 0.9em 0;
  }

  #chapter-content h1,
  #chapter-content h2,
  #chapter-content h3,
  #chapter-content h4,
  #chapter-content h5,
  #chapter-content h6 {
    color: var(--ao3-heading);
    margin: 1.35em 0 0.5em 0;
    line-height: 1.3;
  }

  #chapter-content a {
    color: var(--ao3-link);
    text-decoration: underline;
  }

  #chapter-content blockquote {
    margin: 1em 1.75em;
    padding-left: 1em;
    border-left: 3px solid var(--ao3-border);
    font-style: italic;
  }

  #chapter-content hr {
    border: 0;
    border-top: 1px solid var(--ao3-border);
    margin: 1.5em auto;
    width: 45%;
  }

  #chapter-content pre {
    white-space: pre-wrap;
    font-family: monospace;
    background: var(--ao3-code-bg);
    padding: 0.75em;
    border-radius: 4px;
  }

  #chapter-content img {
    max-width: 100%;
    height: auto;
  }

  #workskin span[class*="box"],
  #workskin span[class*="-box"],
  #workskin span[class*="card"] {
    display: inline-block;
    width: 100%;
  }

  .preview-empty-hint {
    color: var(--ao3-muted);
    font-style: italic;
  }
}

@layer workskin {
${safeWorkSkin}
}

@layer reversi-override {
  :root[data-ao3-preview="reversi"] {
    --ao3-bg: #272727;
    --ao3-fg: #eaeaea;
    --ao3-muted: #b8b8b8;
    --ao3-border: #4a4a4a;
    --ao3-heading: #ffffff;
    --ao3-link: #f07a7a;
    --ao3-code-bg: #1e1e1e;
  }
}
</style>
</head>
<body>
<div id="workskin">
  <h2 id="chapter-title">${escapeHtmlText(chapterTitle || "Untitled Chapter")}</h2>
  <div id="chapter-content">${bodyContent}</div>
</div>
</body>
</html>`;
}

export function Ao3LivePreview({
  chapterTitle,
  chapterHtml,
  workSkinCss,
  initialPreviewTheme = "reversi",
}: Ao3LivePreviewProps) {
  const [previewTheme, setPreviewTheme] =
    useState<Ao3PreviewTheme>(initialPreviewTheme);

  const srcDoc = useMemo(
    () =>
      buildAo3PreviewSrcDoc(
        chapterTitle,
        chapterHtml,
        workSkinCss,
        previewTheme,
      ),
    [chapterTitle, chapterHtml, workSkinCss, previewTheme],
  );

  return (
    <aside className="ao3-preview-pane" aria-label="AO3 Live Preview">
      <div className="ao3-preview-header">
        <div className="ao3-preview-note">
          <span className="material-symbols-rounded" aria-hidden="true">
            info
          </span>
          <span>
            <strong>Preview Note:</strong> Rendered inside{" "}
            <code>#workskin</code> with active AO3 Work Skin.
          </span>
        </div>

        <div
          className="ao3-preview-theme-toggle"
          role="radiogroup"
          aria-label="AO3 preview color theme"
        >
          <button
            type="button"
            role="radio"
            aria-checked={previewTheme === "default"}
            className={`ao3-preview-theme-btn${
              previewTheme === "default" ? " is-active" : ""
            }`}
            onClick={() => setPreviewTheme("default")}
          >
            <span className="material-symbols-rounded" aria-hidden="true">
              light_mode
            </span>
            <span>Default</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={previewTheme === "reversi"}
            className={`ao3-preview-theme-btn${
              previewTheme === "reversi" ? " is-active" : ""
            }`}
            onClick={() => setPreviewTheme("reversi")}
          >
            <span className="material-symbols-rounded" aria-hidden="true">
              dark_mode
            </span>
            <span>Reversi</span>
          </button>
        </div>
      </div>

      <div className="ao3-preview-frame-wrap">
        <iframe
          className="ao3-preview-iframe"
          title="AO3 Live Work Skin Preview"
          sandbox=""
          srcDoc={srcDoc}
        />
      </div>
    </aside>
  );
}
