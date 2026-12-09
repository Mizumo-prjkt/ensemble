import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/shell.css";
import "./styles/editor.css";
import "./styles/screens.css";
import "./styles/plugins.css";
import "./styles/modals.css";
import { App } from "./App";
import { Ao3BrowserChrome } from "./components/shell/Ao3BrowserChrome";

const windowParam =
  typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("window")
    : null;

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      {windowParam === "ao3-browser" ? <Ao3BrowserChrome /> : <App />}
    </StrictMode>,
  );
}
