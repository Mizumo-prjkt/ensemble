import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { basicSetup } from "codemirror";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { lintGutter, setDiagnostics, type Diagnostic } from "@codemirror/lint";
import {
  SearchCursor,
  SearchQuery,
  findNext,
  findPrevious,
  replaceAll,
  replaceNext,
  setSearchQuery,
} from "@codemirror/search";
import type { DiagnosticItemDto } from "../../types/ipc";
import type { SearchResultSummary } from "./RichTextEditor";

export interface CodeEditorPaneHandle {
  jumpToLine: (line: number, col?: number) => void;
  findMatches: (query: string, matchCase: boolean) => SearchResultSummary;
  findNext: (query: string, matchCase: boolean) => SearchResultSummary;
  findPrev: (query: string, matchCase: boolean) => SearchResultSummary;
  replaceCurrent: (
    query: string,
    replacement: string,
    matchCase: boolean,
  ) => SearchResultSummary;
  replaceAll: (
    query: string,
    replacement: string,
    matchCase: boolean,
  ) => number;
  focus: () => void;
  hasSelection: () => boolean;
  getSelectedText: () => string;
  cutSelection: () => string;
  pasteText: (text: string) => void;
  deleteSelection: () => void;
  selectAll: () => void;
  getScrollTop: () => number;
  setScrollTop: (top: number) => void;
}

export interface CodeEditorPaneProps {
  language: "html" | "css";
  value: string;
  documentKey: string;
  diagnostics?: DiagnosticItemDto[];
  codeFont?: string;
  active?: boolean;
  ariaLabel?: string;
  onChange: (nextValue: string) => void;
  onCursorChange?: (line: number, col: number) => void;
  onOpenFindReplace?: (withReplace: boolean) => void;
  onContextMenu?: (event: ReactMouseEvent<HTMLDivElement>) => void;
}

const editorialCodeTheme = EditorView.theme({
  "&": {
    height: "100%",
    backgroundColor: "var(--color-surface-base)",
    color: "var(--color-text-primary)",
    fontFamily: "var(--editor-code-font, var(--font-mono))",
    fontSize: "13px",
    lineHeight: "20px",
  },
  ".cm-scroller": {
    overflow: "auto",
    fontFamily: "var(--editor-code-font, var(--font-mono))",
  },
  ".cm-content": {
    padding: "16px 0",
    caretColor: "var(--color-accent-text)",
  },
  ".cm-line": {
    padding: "0 16px 0 8px",
  },
  ".cm-gutters": {
    backgroundColor: "var(--color-surface-container)",
    color: "var(--color-text-secondary)",
    borderRight: "1px solid var(--color-border-subtle)",
    fontFamily: "var(--font-mono)",
    fontSize: "11px",
  },
  ".cm-gutterElement": {
    padding: "0 8px 0 10px",
  },
  ".cm-activeLine": {
    backgroundColor: "var(--color-surface-container)",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "var(--color-surface-container-high)",
    color: "var(--color-text-primary)",
    fontWeight: "500",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--color-accent-text)",
    borderLeftWidth: "2px",
  },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
    {
      backgroundColor: "var(--color-accent-tonal-bg)",
    },
  ".cm-selectionMatch": {
    backgroundColor: "var(--color-surface-container-high)",
    outline: "1px solid var(--color-border-outline)",
  },
  ".cm-searchMatch": {
    backgroundColor: "var(--color-accent-tonal-bg)",
    outline: "1px solid var(--color-accent-text)",
  },
  ".cm-searchMatch.cm-searchMatch-selected": {
    backgroundColor: "var(--color-accent-primary)",
    color: "var(--color-accent-on-primary)",
  },
  ".cm-diagnostic-error": {
    borderLeft: "3px solid var(--color-status-danger)",
  },
  ".cm-diagnostic-warning": {
    borderLeft: "3px solid var(--color-status-warning)",
  },
  ".cm-lintRange-error": {
    textDecoration: "underline wavy var(--color-status-danger)",
  },
  ".cm-lintRange-warning": {
    textDecoration: "underline wavy var(--color-status-warning)",
  },
  ".cm-tooltip": {
    backgroundColor: "var(--color-surface-elevated)",
    color: "var(--color-text-primary)",
    border: "1px solid var(--color-border-subtle)",
    borderRadius: "var(--radius-sm)",
    boxShadow: "var(--elevation-overlay)",
  },
  ".cm-panels": {
    backgroundColor: "var(--color-surface-container)",
    color: "var(--color-text-primary)",
    borderColor: "var(--color-border-subtle)",
  },
  "&.cm-focused": {
    outline: "none",
  },
});

function countSearchMatches(
  view: EditorView,
  query: string,
  matchCase: boolean,
): SearchResultSummary {
  if (!query) return { count: 0, currentIndex: 0 };
  const cursor = new SearchCursor(
    view.state.doc,
    query,
    0,
    view.state.doc.length,
    matchCase ? undefined : (str) => str.toLowerCase(),
  );
  const ranges: { from: number; to: number }[] = [];
  while (!cursor.next().done) {
    ranges.push({ from: cursor.value.from, to: cursor.value.to });
    if (ranges.length >= 2000) break;
  }
  if (ranges.length === 0) return { count: 0, currentIndex: 0 };

  const sel = view.state.selection.main;
  let currentIndex = ranges.findIndex(
    (r) => r.from === sel.from && r.to === sel.to,
  );
  if (currentIndex === -1) {
    currentIndex = ranges.findIndex((r) => r.from >= sel.from);
  }
  if (currentIndex === -1) currentIndex = 0;

  return { count: ranges.length, currentIndex: currentIndex + 1 };
}

function mapDiagnosticsToCodeMirror(
  state: EditorState,
  items: DiagnosticItemDto[],
): Diagnostic[] {
  const docLen = state.doc.length;
  return items.map((item) => {
    let from = 0;
    if (item.line >= 1 && item.line <= state.doc.lines) {
      const lineObj = state.doc.line(item.line);
      const colOffset = Math.max(0, (item.col || 1) - 1);
      from = Math.min(lineObj.to, lineObj.from + colOffset);
    } else if (item.startPos >= 0) {
      from = Math.min(docLen, item.startPos);
    }
    const to = Math.min(docLen, Math.max(from + 1, from + Math.max(1, item.length || 1)));
    const safeFrom = Math.min(from, docLen);
    const safeTo = Math.min(to, docLen);
    return {
      from: safeFrom,
      to: safeTo,
      severity: item.severity === "error" ? "error" : "warning",
      message: item.fixHint
        ? `${item.message} Hint: ${item.fixHint}`
        : item.message,
    };
  });
}

function resolveCodeFontStack(codeFont?: string): string {
  switch (codeFont) {
    case "JetBrains Mono":
      return '"JetBrains Mono", var(--font-mono)';
    case "Fira Code":
      return '"Fira Code", var(--font-mono)';
    case "IBM Plex Mono":
    default:
      return "var(--font-mono)";
  }
}

export const CodeEditorPane = forwardRef<
  CodeEditorPaneHandle,
  CodeEditorPaneProps
>(function CodeEditorPane(
  {
    language,
    value,
    documentKey,
    diagnostics = [],
    codeFont,
    active = true,
    ariaLabel,
    onChange,
    onCursorChange,
    onOpenFindReplace,
    onContextMenu,
  },
  ref,
) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const languageCompartmentRef = useRef(new Compartment());
  const lastDocKeyRef = useRef(documentKey);
  const lastEmittedValueRef = useRef(value);
  const savedScrollTopRef = useRef(0);
  const onChangeRef = useRef(onChange);
  const onCursorChangeRef = useRef(onCursorChange);
  const onOpenFindReplaceRef = useRef(onOpenFindReplace);

  onChangeRef.current = onChange;
  onCursorChangeRef.current = onCursorChange;
  onOpenFindReplaceRef.current = onOpenFindReplace;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const langExt = language === "html" ? html() : css();
    const state = EditorState.create({
      doc: value,
      extensions: [
        basicSetup,
        languageCompartmentRef.current.of(langExt),
        lintGutter(),
        EditorView.lineWrapping,
        editorialCodeTheme,
        EditorView.contentAttributes.of({
          "aria-label":
            ariaLabel ??
            (language === "html" ? "Raw HTML editor" : "Work Skin CSS editor"),
        }),
        keymap.of([
          {
            key: "Mod-f",
            run: () => {
              onOpenFindReplaceRef.current?.(false);
              return true;
            },
          },
          {
            key: "Mod-r",
            run: () => {
              onOpenFindReplaceRef.current?.(true);
              return true;
            },
          },
          {
            key: "Mod-h",
            run: () => {
              onOpenFindReplaceRef.current?.(true);
              return true;
            },
          },
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            const next = update.state.doc.toString();
            lastEmittedValueRef.current = next;
            onChangeRef.current(next);
          }
          if (update.selectionSet || update.docChanged) {
            const head = update.state.selection.main.head;
            const lineInfo = update.state.doc.lineAt(head);
            onCursorChangeRef.current?.(
              lineInfo.number,
              head - lineInfo.from + 1,
            );
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: host });
    viewRef.current = view;

    const handleScroll = () => {
      savedScrollTopRef.current = view.scrollDOM.scrollTop;
    };
    view.scrollDOM.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      view.scrollDOM.removeEventListener("scroll", handleScroll);
      view.destroy();
      viewRef.current = null;
    };
    // Intentionally mounted once per pane instance; language/doc updates handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: languageCompartmentRef.current.reconfigure(
        language === "html" ? html() : css(),
      ),
    });
  }, [language]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    if (documentKey !== lastDocKeyRef.current) {
      lastDocKeyRef.current = documentKey;
      lastEmittedValueRef.current = value;
      savedScrollTopRef.current = 0;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
        selection: { anchor: 0 },
      });
      view.scrollDOM.scrollTop = 0;
      return;
    }

    const current = view.state.doc.toString();
    if (value !== lastEmittedValueRef.current && value !== current) {
      lastEmittedValueRef.current = value;
      const head = Math.min(view.state.selection.main.head, value.length);
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
        selection: { anchor: head },
      });
    }
  }, [documentKey, value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const mapped = mapDiagnosticsToCodeMirror(view.state, diagnostics);
    view.dispatch(setDiagnostics(view.state, mapped));
  }, [diagnostics, value, documentKey]);

  useEffect(() => {
    const view = viewRef.current;
    if (active && view) {
      view.scrollDOM.scrollTop = savedScrollTopRef.current;
    }
  }, [active]);

  useImperativeHandle(
    ref,
    () => ({
      jumpToLine(line: number, col = 1) {
        const view = viewRef.current;
        if (!view) return;
        const clampedLine = Math.max(
          1,
          Math.min(line, view.state.doc.lines),
        );
        const lineInfo = view.state.doc.line(clampedLine);
        const pos = Math.min(
          lineInfo.to,
          lineInfo.from + Math.max(0, col - 1),
        );
        view.dispatch({
          selection: { anchor: pos },
          effects: EditorView.scrollIntoView(pos, { y: "center" }),
        });
        view.focus();
      },

      findMatches(query: string, matchCase: boolean): SearchResultSummary {
        const view = viewRef.current;
        if (!view) return { count: 0, currentIndex: 0 };
        const sq = new SearchQuery({
          search: query,
          caseSensitive: matchCase,
        });
        view.dispatch({ effects: setSearchQuery.of(sq) });
        if (query) {
          findNext(view);
        }
        return countSearchMatches(view, query, matchCase);
      },

      findNext(query: string, matchCase: boolean): SearchResultSummary {
        const view = viewRef.current;
        if (!view) return { count: 0, currentIndex: 0 };
        const sq = new SearchQuery({
          search: query,
          caseSensitive: matchCase,
        });
        view.dispatch({ effects: setSearchQuery.of(sq) });
        if (query) {
          findNext(view);
        }
        return countSearchMatches(view, query, matchCase);
      },

      findPrev(query: string, matchCase: boolean): SearchResultSummary {
        const view = viewRef.current;
        if (!view) return { count: 0, currentIndex: 0 };
        const sq = new SearchQuery({
          search: query,
          caseSensitive: matchCase,
        });
        view.dispatch({ effects: setSearchQuery.of(sq) });
        if (query) {
          findPrevious(view);
        }
        return countSearchMatches(view, query, matchCase);
      },

      replaceCurrent(
        query: string,
        replacement: string,
        matchCase: boolean,
      ): SearchResultSummary {
        const view = viewRef.current;
        if (!view || !query) return { count: 0, currentIndex: 0 };
        const sq = new SearchQuery({
          search: query,
          replace: replacement,
          caseSensitive: matchCase,
        });
        view.dispatch({ effects: setSearchQuery.of(sq) });
        replaceNext(view);
        return countSearchMatches(view, query, matchCase);
      },

      replaceAll(
        query: string,
        replacement: string,
        matchCase: boolean,
      ): number {
        const view = viewRef.current;
        if (!view || !query) return 0;
        const before = countSearchMatches(view, query, matchCase).count;
        const sq = new SearchQuery({
          search: query,
          replace: replacement,
          caseSensitive: matchCase,
        });
        view.dispatch({ effects: setSearchQuery.of(sq) });
        replaceAll(view);
        return before;
      },

      focus() {
        viewRef.current?.focus();
      },

      hasSelection() {
        const view = viewRef.current;
        if (!view) return false;
        const { from, to } = view.state.selection.main;
        return to > from;
      },

      getSelectedText() {
        const view = viewRef.current;
        if (!view) return "";
        const { from, to } = view.state.selection.main;
        return to > from ? view.state.sliceDoc(from, to) : "";
      },

      cutSelection() {
        const view = viewRef.current;
        if (!view) return "";
        const { from, to } = view.state.selection.main;
        if (to <= from) return "";
        const selected = view.state.sliceDoc(from, to);
        view.dispatch({
          changes: { from, to, insert: "" },
          selection: { anchor: from },
        });
        view.focus();
        return selected;
      },

      pasteText(text: string) {
        const view = viewRef.current;
        if (!view) return;
        const { from, to } = view.state.selection.main;
        view.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length },
        });
        view.focus();
      },

      deleteSelection() {
        const view = viewRef.current;
        if (!view) return;
        const { from, to } = view.state.selection.main;
        if (to <= from) return;
        view.dispatch({
          changes: { from, to, insert: "" },
          selection: { anchor: from },
        });
        view.focus();
      },

      selectAll() {
        const view = viewRef.current;
        if (!view) return;
        view.dispatch({
          selection: { anchor: 0, head: view.state.doc.length },
        });
        view.focus();
      },

      getScrollTop() {
        return viewRef.current?.scrollDOM.scrollTop ?? savedScrollTopRef.current;
      },

      setScrollTop(top: number) {
        savedScrollTopRef.current = top;
        if (viewRef.current) {
          viewRef.current.scrollDOM.scrollTop = top;
        }
      },
    }),
    [],
  );

  const paneStyle = {
    "--editor-code-font": resolveCodeFontStack(codeFont),
  } as CSSProperties;

  return (
    <div
      ref={hostRef}
      className="code-editor-pane"
      style={paneStyle}
      onContextMenu={(e) => {
        onContextMenu?.(e);
      }}
    />
  );
});
