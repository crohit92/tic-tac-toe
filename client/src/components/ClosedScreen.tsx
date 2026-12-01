// The closed screen (build spec 8.1, FR-51): shown in place of the room when the server closed it for inactivity.
// Presentational. The page decides when to show it and what the button does.
import type { JSX } from "react";

export interface ClosedScreenProps {
  onReturnHome: () => void;
}

export function ClosedScreen({ onReturnHome }: ClosedScreenProps): JSX.Element {
  return (
    <main>
      <h1>Room closed</h1>
      <p role="status">This room was closed after 30 minutes of inactivity.</p>
      <button type="button" onClick={onReturnHome}>
        Return to home
      </button>
    </main>
  );
}
