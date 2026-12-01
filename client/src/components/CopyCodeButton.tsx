// The "Copy code" button in the room header (FR-03, build spec 8.2). Presentational apart from the clipboard call.
// It copies the room code and shows a short confirmation. While waiting for an opponent it is the prominent action (8.3).
import { useEffect, useState, type JSX } from "react";

export interface CopyCodeButtonProps {
  code: string;
  // True while waiting for an opponent: the button is drawn as the main action.
  prominent: boolean;
  // Writes text to the clipboard. Defaults to navigator.clipboard. Injected by tests.
  writeText?: (text: string) => Promise<void>;
}

// How long the confirmation stays on screen, in milliseconds.
const CONFIRMATION_MS = 2000;

type CopyState = "idle" | "copied" | "failed";

function defaultWriteText(text: string): Promise<void> {
  if (typeof navigator === "undefined" || !navigator.clipboard) {
    return Promise.reject(new Error("Clipboard is not available"));
  }
  return navigator.clipboard.writeText(text);
}

export function CopyCodeButton({
  code,
  prominent,
  writeText = defaultWriteText,
}: CopyCodeButtonProps): JSX.Element {
  const [state, setState] = useState<CopyState>("idle");

  // Clear the confirmation after a short delay, so the text does not stay on screen.
  useEffect(() => {
    if (state === "idle") return undefined;
    const timer = setTimeout(() => setState("idle"), CONFIRMATION_MS);
    return () => clearTimeout(timer);
  }, [state]);

  function handleClick(): void {
    writeText(code).then(
      () => setState("copied"),
      () => setState("failed"),
    );
  }

  const style = prominent
    ? {
        padding: "12px 20px",
        minHeight: "44px",
        fontSize: "1.125rem",
        fontWeight: 700,
        border: "2px solid #18181b",
        borderRadius: "8px",
        background: "#18181b",
        color: "#ffffff",
        cursor: "pointer",
      }
    : {
        padding: "8px 14px",
        minHeight: "44px",
        fontSize: "1rem",
        fontWeight: 600,
        border: "2px solid #18181b",
        borderRadius: "8px",
        background: "#ffffff",
        color: "#18181b",
        cursor: "pointer",
      };

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
      <button type="button" onClick={handleClick} style={style}>
        Copy code
      </button>
      <span role="status" aria-live="polite" style={{ fontSize: "0.95rem" }}>
        {state === "copied" ? "Copied to clipboard" : null}
        {state === "failed" ? "Could not copy. Select the code and copy it by hand." : null}
      </span>
    </div>
  );
}
