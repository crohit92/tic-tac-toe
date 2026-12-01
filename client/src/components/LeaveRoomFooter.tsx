// The room footer with the Leave room button (FR-46, build spec 8.2). Leaving is deliberate: the button
// first opens an inline confirmation, and only its "Leave room" action calls onConfirm (build spec 8.2).
import { useEffect, useRef, useState, type JSX } from "react";

export interface LeaveRoomFooterProps {
  // Sends room:leave. Resolves true when the server accepted it, false when it refused.
  onConfirm: () => Promise<boolean>;
}

type LeaveState = "idle" | "confirming" | "leaving" | "failed";

const buttonBase = {
  minHeight: "44px",
  padding: "8px 14px",
  fontSize: "1rem",
  fontWeight: 600,
  borderRadius: "8px",
  cursor: "pointer",
} as const;

export function LeaveRoomFooter({ onConfirm }: LeaveRoomFooterProps): JSX.Element {
  const [state, setState] = useState<LeaveState>("idle");
  const cancelRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);

  // Focus moves to the safe choice (Cancel) when the dialog opens, and back to the trigger when it closes.
  useEffect(() => {
    if (state === "confirming") {
      cancelRef.current?.focus();
      wasConfirming.current = true;
    } else if (wasConfirming.current) {
      wasConfirming.current = false;
      if (state === "idle" || state === "failed") openRef.current?.focus();
    }
  }, [state]);

  function handleLeave(): void {
    setState("leaving");
    onConfirm().then(
      (left) => {
        // A successful leave unmounts this footer when the page leaves the room screen.
        if (!left) setState("failed");
      },
      () => setState("failed"),
    );
  }

  // Escape closes the open confirmation without leaving (keyboard users, build spec 8.5).
  useEffect(() => {
    if (state !== "confirming") return undefined;
    function onKeyDown(event: globalThis.KeyboardEvent): void {
      if (event.key === "Escape") setState("idle");
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [state]);

  if (state === "idle" || state === "failed") {
    return (
      <footer
        style={{ display: "grid", gap: "8px", borderTop: "1px solid #d4d4d8", paddingTop: "12px" }}
      >
        {state === "failed" ? (
          <p role="alert" style={{ margin: 0 }}>
            Could not leave the room. Try again.
          </p>
        ) : null}
        <div>
          <button
            ref={openRef}
            type="button"
            onClick={() => setState("confirming")}
            style={{
              ...buttonBase,
              border: "2px solid #18181b",
              background: "#ffffff",
              color: "#18181b",
            }}
          >
            Leave room
          </button>
        </div>
      </footer>
    );
  }

  const busy = state === "leaving";
  return (
    <footer
      style={{ display: "grid", gap: "8px", borderTop: "1px solid #d4d4d8", paddingTop: "12px" }}
    >
      <section
        role="alertdialog"
        aria-labelledby="leave-room-title"
        aria-describedby="leave-room-text"
        style={{
          display: "grid",
          gap: "12px",
          padding: "12px",
          border: "2px solid #18181b",
          borderRadius: "8px",
        }}
      >
        <h2 id="leave-room-title" style={{ margin: 0, fontSize: "1.125rem" }}>
          Leave this room?
        </h2>
        <p id="leave-room-text" style={{ margin: 0 }}>
          The current game will end.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
          <button
            type="button"
            onClick={handleLeave}
            disabled={busy}
            style={{
              ...buttonBase,
              border: "2px solid #18181b",
              background: "#18181b",
              color: "#ffffff",
            }}
          >
            {busy ? "Leaving…" : "Leave room"}
          </button>
          <button
            ref={cancelRef}
            type="button"
            onClick={() => setState("idle")}
            disabled={busy}
            style={{
              ...buttonBase,
              border: "2px solid #18181b",
              background: "#ffffff",
              color: "#18181b",
            }}
          >
            Stay in room
          </button>
        </div>
      </section>
    </footer>
  );
}
