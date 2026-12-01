// Reports real use of the page to the server (build spec 8.7, FR-50, D11). Only input counts: pointer
// move and down, key down, touch start, wheel and scroll. Focus, blur and visibility changes do not.
// The server is told at most once every 15 seconds: the first input starts the window, and inputs
// inside it are ignored. No timers run, so an idle page sends nothing.
export const ACTIVITY_EVENTS = [
  "pointermove",
  "pointerdown",
  "keydown",
  "touchstart",
  "wheel",
  "scroll",
] as const;

export const ACTIVITY_INTERVAL_MS = 15_000;

// Listeners that hear every real input, including inputs inside the 15-second window. The inactivity
// warning uses this to hide itself after the player acts (build spec 8.3).
const userActivityListeners = new Set<() => void>();

export function onUserActivity(listener: () => void): () => void {
  userActivityListeners.add(listener);
  return () => {
    userActivityListeners.delete(listener);
  };
}

export interface ActivityReporterDeps {
  // Where the input listeners go, normally the document.
  target: EventTarget;
  // Current time in ms on the client clock.
  now: () => number;
  // Sends room:activity to the server.
  send: () => void;
}

// Starts listening for input. Returns a function that stops listening.
export function startActivityReporting(deps: ActivityReporterDeps): () => void {
  let lastSentAt: number | null = null;

  const onInput = (): void => {
    for (const listener of [...userActivityListeners]) listener();

    const time = deps.now();
    if (lastSentAt !== null && time - lastSentAt < ACTIVITY_INTERVAL_MS) return;
    lastSentAt = time;
    deps.send();
  };

  // Capture phase, so scroll events from any element count, not only the document's own scroll.
  const options: AddEventListenerOptions = { capture: true, passive: true };
  for (const type of ACTIVITY_EVENTS) deps.target.addEventListener(type, onInput, options);

  return () => {
    for (const type of ACTIVITY_EVENTS) deps.target.removeEventListener(type, onInput, options);
  };
}
