import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { api, copyToClipboard } from "../../lib/tauri";
import type {
  Ao3AuthStatusDto,
  Ao3WorkSkinDto,
  Ao3WorkSummaryDto,
  WorkspaceStateDto,
} from "../../types/ipc";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { M3LoadingIndicator } from "../ui/M3LoadingIndicator";
import { ModalDialog } from "../ui/ModalDialog";
import { SelectField } from "../ui/SelectField";
import { EmptyStateCard, ErrorStateCard, LoadingStateCard } from "../ui/StateCards";
import { SwitchControl } from "../ui/SwitchControl";

export interface Ao3ImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (workspace: WorkspaceStateDto) => void;
}

type Ao3ImportTab = "works" | "skins";

export function Ao3ImportModal({ open, onClose, onImported }: Ao3ImportModalProps) {
  const baseId = useId();
  const usernameId = `${baseId}-username`;
  const cookieId = `${baseId}-cookie`;
  const pseudSelectId = `${baseId}-pseud`;

  const [auth, setAuth] = useState<Ao3AuthStatusDto | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(false);
  const [authError, setAuthError] = useState("");

  const [username, setUsername] = useState("");
  const [cookieHeader, setCookieHeader] = useState("");
  const [showCookie, setShowCookie] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);

  const [activeTab, setActiveTab] = useState<Ao3ImportTab>("works");
  const [selectedPseud, setSelectedPseud] = useState("");
  const [includeDrafts, setIncludeDrafts] = useState(true);

  const [works, setWorks] = useState<Ao3WorkSummaryDto[]>([]);
  const [loadingWorks, setLoadingWorks] = useState(false);
  const [worksError, setWorksError] = useState("");
  const [importingWorkId, setImportingWorkId] = useState<number | null>(null);
  const [importError, setImportError] = useState("");

  const [skins, setSkins] = useState<Ao3WorkSkinDto[]>([]);
  const [loadingSkins, setLoadingSkins] = useState(false);
  const [skinsError, setSkinsError] = useState("");
  const [copiedSkinId, setCopiedSkinId] = useState<number | null>(null);

  const fetchWorks = useCallback(async (pseud: string, drafts: boolean) => {
    setLoadingWorks(true);
    setWorksError("");
    try {
      const list = await api.ao3FetchWorks(pseud, drafts);
      setWorks(list);
    } catch (err) {
      setWorksError(
        err instanceof Error ? err.message : String(err || "Could not fetch works from AO3."),
      );
    } finally {
      setLoadingWorks(false);
    }
  }, []);

  const fetchSkins = useCallback(async () => {
    setLoadingSkins(true);
    setSkinsError("");
    try {
      const list = await api.ao3FetchWorkSkins();
      setSkins(list);
    } catch (err) {
      setSkinsError(
        err instanceof Error ? err.message : String(err || "Could not fetch Work Skins from AO3."),
      );
    } finally {
      setLoadingSkins(false);
    }
  }, []);

  const checkAuth = useCallback(async () => {
    setCheckingAuth(true);
    setAuthError("");
    try {
      const status = await api.ao3GetAuthStatus();
      setAuth(status);
      if (status.authenticated) {
        const defaultPseud = status.pseuds[0] || status.username;
        setSelectedPseud(defaultPseud);
        void fetchWorks(defaultPseud, includeDrafts);
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : String(err || "Could not check AO3 session."),
      );
    } finally {
      setCheckingAuth(false);
    }
  }, [fetchWorks, includeDrafts]);

  useEffect(() => {
    if (!open) return;
    setImportError("");
    setWorksError("");
    setSkinsError("");
    void checkAuth();
    // Refresh auth status on modal open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();
    if (loggingIn) return;
    if (!username.trim() || !cookieHeader.trim()) {
      setAuthError("Enter both your AO3 username and session cookie.");
      return;
    }

    setLoggingIn(true);
    setAuthError("");
    try {
      const status = await api.ao3LoginWithCookie(username.trim(), cookieHeader.trim());
      setAuth(status);
      setCookieHeader("");
      const defaultPseud = status.pseuds[0] || status.username;
      setSelectedPseud(defaultPseud);
      await fetchWorks(defaultPseud, includeDrafts);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : String(err || "AO3 cookie sign-in failed."),
      );
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      const status = await api.ao3Logout();
      setAuth(status);
      setWorks([]);
      setSkins([]);
      setSelectedPseud("");
      setAuthError("");
      setImportError("");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : String(err || "Could not sign out."));
    }
  };

  const handleImportWork = async (workId: number) => {
    if (importingWorkId !== null) return;
    setImportingWorkId(workId);
    setImportError("");
    try {
      const nextWorkspace = await api.ao3ImportWork(workId);
      onImported(nextWorkspace);
      onClose();
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : String(err || `Could not import AO3 work #${workId}.`),
      );
    } finally {
      setImportingWorkId(null);
    }
  };

  const handleCopySkin = async (skin: Ao3WorkSkinDto) => {
    try {
      await copyToClipboard(skin.cssPreview);
      setCopiedSkinId(skin.skinId);
      window.setTimeout(() => setCopiedSkinId((curr) => (curr === skin.skinId ? null : curr)), 1800);
    } catch {
      // Clipboard error ignored
    }
  };

  const pseudOptions = (auth?.pseuds.length ? auth.pseuds : auth?.username ? [auth.username] : []).map(
    (p) => ({ value: p, label: p }),
  );

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Import Work from AO3"
      subtitle="Authenticate with your AO3 session cookie to load works, drafts, and Work Skins"
      icon="cloud_download"
      size="lg"
      footer={
        <Button variant="outlined" onClick={onClose} disabled={importingWorkId !== null}>
          Close
        </Button>
      }
    >
      {checkingAuth && !auth ? (
        <LoadingStateCard title="Checking AO3 session..." />
      ) : !auth?.authenticated ? (
        <form className="modal-form" onSubmit={handleLogin}>
          <div className="modal-info-banner">
            <Icon name="shield" size={18} />
            <p className="modal-info-banner__text">
              Your AO3 session cookie stays in local application memory only for this session and is
              never written into <code>.ao3proj</code> archives.
            </p>
          </div>

          {authError && (
            <div className="modal-alert is-error" role="alert">
              <Icon name="error" size={18} />
              <span>{authError}</span>
            </div>
          )}

          <div className="form-field">
            <label htmlFor={usernameId} className="form-field__label">
              AO3 Username
            </label>
            <input
              id={usernameId}
              type="text"
              className="form-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Your Archive of Our Own username"
              autoComplete="username"
              disabled={loggingIn}
            />
          </div>

          <div className="form-field">
            <div className="form-field__label-row">
              <label htmlFor={cookieId} className="form-field__label">
                Session Cookie (Cookie header or _otwarchive_session)
              </label>
              <Button
                variant="text"
                size="sm"
                icon={showCookie ? "visibility_off" : "visibility"}
                onClick={() => setShowCookie((prev) => !prev)}
              >
                {showCookie ? "Hide" : "Show"}
              </Button>
            </div>
            <input
              id={cookieId}
              type={showCookie ? "text" : "password"}
              className="form-input is-mono"
              value={cookieHeader}
              onChange={(e) => setCookieHeader(e.target.value)}
              placeholder="_otwarchive_session=..."
              disabled={loggingIn}
            />
            <span className="form-field__helper">
              Copy the cookie value from your signed-in browser session on archiveofourown.org.
            </span>
          </div>

          <div className="modal-form__actions">
            <Button
              type="submit"
              variant="primary"
              icon="login"
              disabled={loggingIn}
            >
              {loggingIn ? "Verifying Cookie..." : "Sign In to AO3"}
            </Button>
          </div>
        </form>
      ) : (
        <div className="ao3-import-body">
          <div className="ao3-session-bar">
            <div className="ao3-session-bar__user">
              <Icon name="verified_user" size={18} className="ao3-session-bar__icon" />
              <div>
                <div className="ao3-session-bar__name">Signed in as {auth.username}</div>
                <div className="ao3-session-bar__hint">
                  {auth.pseuds.length} {auth.pseuds.length === 1 ? "pseud" : "pseuds"} available
                </div>
              </div>
            </div>
            <Button variant="outlined" size="sm" icon="logout" onClick={() => void handleLogout()}>
              Sign Out
            </Button>
          </div>

          <div className="ao3-tabs-bar">
            <div className="editor-mode-track" role="tablist" aria-label="AO3 import sections">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "works"}
                className={`editor-mode-tab${activeTab === "works" ? " is-active" : ""}`}
                onClick={() => setActiveTab("works")}
              >
                <Icon name="library_books" size={15} />
                <span>Works & Drafts</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "skins"}
                className={`editor-mode-tab${activeTab === "skins" ? " is-active" : ""}`}
                onClick={() => {
                  setActiveTab("skins");
                  if (skins.length === 0 && !loadingSkins) {
                    void fetchSkins();
                  }
                }}
              >
                <Icon name="brush" size={15} />
                <span>Work Skins</span>
              </button>
            </div>

            {activeTab === "works" ? (
              <div className="ao3-works-filters">
                {pseudOptions.length > 0 && (
                  <div className="ao3-pseud-select">
                    <SelectField
                      id={pseudSelectId}
                      label="Pseud"
                      value={selectedPseud}
                      options={pseudOptions}
                      onChange={(nextPseud) => {
                        setSelectedPseud(nextPseud);
                        void fetchWorks(nextPseud, includeDrafts);
                      }}
                    />
                  </div>
                )}
                <SwitchControl
                  label="Include Drafts"
                  checked={includeDrafts}
                  onChange={(checked) => {
                    setIncludeDrafts(checked);
                    void fetchWorks(selectedPseud || auth.username, checked);
                  }}
                />
                <Button
                  variant="outlined"
                  size="sm"
                  icon="refresh"
                  onClick={() => void fetchWorks(selectedPseud || auth.username, includeDrafts)}
                  disabled={loadingWorks}
                >
                  Refresh
                </Button>
              </div>
            ) : (
              <Button
                variant="outlined"
                size="sm"
                icon="refresh"
                onClick={() => void fetchSkins()}
                disabled={loadingSkins}
              >
                Refresh Skins
              </Button>
            )}
          </div>

          {importError && (
            <div className="modal-alert is-error" role="alert">
              <Icon name="error" size={18} />
              <span>{importError}</span>
            </div>
          )}

          {activeTab === "works" ? (
            loadingWorks ? (
              <LoadingStateCard
                title="Fetching works from AO3..."
                detail="Loading your works and unposted drafts."
              />
            ) : worksError ? (
              <ErrorStateCard
                title="Could not fetch AO3 works"
                cause={worksError}
                onRetry={() => void fetchWorks(selectedPseud || auth.username, includeDrafts)}
              />
            ) : works.length === 0 ? (
              <EmptyStateCard
                icon="library_books"
                title="No works found"
                description="No works matched this pseud and draft setting on Archive of Our Own."
                actionLabel="Refresh Works"
                actionIcon="refresh"
                onAction={() => void fetchWorks(selectedPseud || auth.username, includeDrafts)}
              />
            ) : (
              <div className="ao3-work-list" role="list">
                {works.map((work) => {
                  const isImporting = importingWorkId === work.workId;
                  return (
                    <article key={work.workId} className="ao3-work-card" role="listitem">
                      <div className="ao3-work-card__info">
                        <div className="ao3-work-card__title-row">
                          <h4 className="ao3-work-card__title">{work.title}</h4>
                          {work.isDraft && <span className="status-pill is-warning">Draft</span>}
                        </div>
                        <div className="ao3-work-card__meta">
                          <span>by {work.author}</span>
                          <span>{work.words.toLocaleString()} words</span>
                          <span>{work.chapters} chapters</span>
                        </div>
                        {work.fandoms.length > 0 && (
                          <div className="ao3-work-card__tags">
                            {work.fandoms.map((f) => (
                              <span key={f} className="tag-chip">
                                {f}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="ao3-work-card__action">
                        {isImporting ? (
                          <M3LoadingIndicator size="compact" contained={false} label="Importing..." />
                        ) : (
                          <Button
                            variant="tonal"
                            size="sm"
                            icon="download"
                            disabled={importingWorkId !== null}
                            onClick={() => void handleImportWork(work.workId)}
                          >
                            Import Work
                          </Button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )
          ) : loadingSkins ? (
            <LoadingStateCard title="Fetching Work Skins from AO3..." />
          ) : skinsError ? (
            <ErrorStateCard
              title="Could not fetch Work Skins"
              cause={skinsError}
              onRetry={() => void fetchSkins()}
            />
          ) : skins.length === 0 ? (
            <EmptyStateCard
              icon="brush"
              title="No custom Work Skins found"
              description="Your AO3 account has no custom Work Skins available to inspect."
            />
          ) : (
            <div className="ao3-skin-list" role="list">
              {skins.map((skin) => (
                <article key={skin.skinId} className="ao3-skin-card" role="listitem">
                  <div className="ao3-skin-card__header">
                    <div>
                      <h4 className="ao3-work-card__title">{skin.title}</h4>
                      <span className="ao3-skin-card__id">Skin #{skin.skinId}</span>
                    </div>
                    <Button
                      variant="outlined"
                      size="sm"
                      icon={copiedSkinId === skin.skinId ? "check" : "content_copy"}
                      onClick={() => void handleCopySkin(skin)}
                    >
                      {copiedSkinId === skin.skinId ? "Copied CSS" : "Copy CSS"}
                    </Button>
                  </div>
                  <pre className="ao3-skin-card__css">
                    <code>{skin.cssPreview || "/* Empty Work Skin */"}</code>
                  </pre>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </ModalDialog>
  );
}
