import { useEffect, useId, useState } from "react";
import { api, copyToClipboard } from "../../lib/tauri";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { ModalDialog } from "../ui/ModalDialog";

export interface ImageEmbedModalProps {
  open: boolean;
  onClose: () => void;
  onInsertHtml?: (html: string) => void;
  canInsert?: boolean;
}

function validateImageFields(
  url: string,
  widthRaw: string,
  heightRaw: string,
): { error: string; width?: number; height?: number } {
  const trimmed = url.trim();
  if (!trimmed) {
    return { error: "Enter an https:// image URL." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { error: "Use a valid https:// URL supported by AO3 embeds." };
  }

  if (parsed.protocol !== "https:") {
    return { error: "Use an https:// URL supported by AO3 embeds (http:// is blocked)." };
  }

  if (!parsed.hostname) {
    return { error: "Image URL must include a valid hostname." };
  }

  let width: number | undefined;
  if (widthRaw.trim()) {
    const w = Number(widthRaw.trim());
    if (!Number.isInteger(w) || w <= 0) {
      return { error: "Width must be a whole number greater than 0." };
    }
    width = w;
  }

  let height: number | undefined;
  if (heightRaw.trim()) {
    const h = Number(heightRaw.trim());
    if (!Number.isInteger(h) || h <= 0) {
      return { error: "Height must be a whole number greater than 0." };
    }
    height = h;
  }

  return { error: "", width, height };
}

export function ImageEmbedModal({
  open,
  onClose,
  onInsertHtml,
  canInsert = true,
}: ImageEmbedModalProps) {
  const baseId = useId();
  const urlInputId = `${baseId}-url`;
  const altInputId = `${baseId}-alt`;
  const widthInputId = `${baseId}-width`;
  const heightInputId = `${baseId}-height`;

  const [url, setUrl] = useState("");
  const [alt, setAlt] = useState("");
  const [widthRaw, setWidthRaw] = useState("");
  const [heightRaw, setHeightRaw] = useState("");
  const [touched, setTouched] = useState(false);

  const [generatedHtml, setGeneratedHtml] = useState("");
  const [backendError, setBackendError] = useState("");
  const [previewLoadError, setPreviewLoadError] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setUrl("");
    setAlt("");
    setWidthRaw("");
    setHeightRaw("");
    setTouched(false);
    setGeneratedHtml("");
    setBackendError("");
    setPreviewLoadError(false);
    setCopied(false);
  }, [open]);

  const validation = validateImageFields(url, widthRaw, heightRaw);
  const visibleError =
    (touched || url.trim().length > 0 ? validation.error : "") || backendError;

  useEffect(() => {
    if (!open) return;
    if (validation.error) {
      setGeneratedHtml("");
      setBackendError("");
      return;
    }

    let cancelled = false;
    setPreviewLoadError(false);
    api
      .generateImageEmbedHtml(url.trim(), alt.trim(), validation.width, validation.height)
      .then((html) => {
        if (!cancelled) {
          setGeneratedHtml(html);
          setBackendError("");
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setGeneratedHtml("");
          setBackendError(
            err instanceof Error ? err.message : String(err || "Could not generate image embed."),
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, url, alt, validation.error, validation.width, validation.height]);

  const handleCopyHtml = async () => {
    if (!generatedHtml || validation.error) return;
    try {
      await copyToClipboard(generatedHtml);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setBackendError("Could not copy embed HTML to the clipboard.");
    }
  };

  const handleInsert = () => {
    setTouched(true);
    if (!generatedHtml || validation.error || !onInsertHtml || !canInsert) return;
    onInsertHtml(generatedHtml);
    onClose();
  };

  const canUseOutput = Boolean(generatedHtml) && !validation.error && !backendError;

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Insert AO3 Image Embed"
      subtitle="AO3 requires externally hosted https:// images. Attributes are sanitized before insertion."
      icon="image"
      size="md"
      footer={
        <>
          <Button variant="text" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="outlined"
            icon={copied ? "check" : "content_copy"}
            disabled={!canUseOutput}
            onClick={() => void handleCopyHtml()}
          >
            {copied ? "Copied HTML" : "Copy HTML"}
          </Button>
          <Button
            variant="primary"
            icon="add_photo_alternate"
            disabled={!canUseOutput || !onInsertHtml || !canInsert}
            onClick={handleInsert}
          >
            Insert into Chapter
          </Button>
        </>
      }
    >
      <div className="modal-form">
        <div className={`form-field${visibleError ? " has-error" : ""}`}>
          <label htmlFor={urlInputId} className="form-field__label">
            Image URL (https://)
          </label>
          <input
            id={urlInputId}
            type="url"
            className="form-input"
            value={url}
            onChange={(e) => {
              setUrl(e.target.value);
              setTouched(true);
            }}
            onBlur={() => setTouched(true)}
            placeholder="https://example.org/artwork/chapter-1-header.png"
            aria-invalid={Boolean(visibleError) || undefined}
            aria-describedby={visibleError ? `${urlInputId}-error` : `${urlInputId}-help`}
          />
          {visibleError ? (
            <div id={`${urlInputId}-error`} className="form-field__error" role="alert">
              <Icon name="error" size={14} />
              <span>{visibleError}</span>
            </div>
          ) : (
            <span id={`${urlInputId}-help`} className="form-field__helper">
              AO3 embeds hotlink external HTTPS images; local file paths are not supported by AO3.
            </span>
          )}
        </div>

        <div className="form-field">
          <label htmlFor={altInputId} className="form-field__label">
            Alt Text
          </label>
          <input
            id={altInputId}
            type="text"
            className="form-input"
            value={alt}
            onChange={(e) => setAlt(e.target.value)}
            placeholder="Describe the image for readers using screen readers"
          />
        </div>

        <div className="modal-grid-2">
          <div className="form-field">
            <label htmlFor={widthInputId} className="form-field__label">
              Width (px, optional)
            </label>
            <input
              id={widthInputId}
              type="number"
              min={1}
              step={1}
              className="form-input"
              value={widthRaw}
              onChange={(e) => {
                setWidthRaw(e.target.value);
                setTouched(true);
              }}
              placeholder="Auto"
            />
          </div>

          <div className="form-field">
            <label htmlFor={heightInputId} className="form-field__label">
              Height (px, optional)
            </label>
            <input
              id={heightInputId}
              type="number"
              min={1}
              step={1}
              className="form-input"
              value={heightRaw}
              onChange={(e) => {
                setHeightRaw(e.target.value);
                setTouched(true);
              }}
              placeholder="Auto"
            />
          </div>
        </div>

        <div className="embed-preview-block">
          <div className="embed-preview-block__header">
            <span className="embed-preview-block__label">Generated AO3 HTML Tag</span>
          </div>
          <pre className="embed-code-preview">
            <code>
              {canUseOutput
                ? generatedHtml
                : '<img src="https://..." alt="..." />'}
            </code>
          </pre>

          {canUseOutput && (
            <div className="embed-visual-preview">
              {previewLoadError ? (
                <div className="embed-visual-preview__fallback">
                  <Icon name="broken_image" size={20} />
                  <span>
                    Preview could not load remote image directly, but the HTML tag above is valid.
                  </span>
                </div>
              ) : (
                <img
                  src={url.trim()}
                  alt={alt.trim() || "AO3 embed preview"}
                  width={validation.width}
                  height={validation.height}
                  className="embed-visual-preview__img"
                  onError={() => setPreviewLoadError(true)}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
