// The inactivity warning banner (build spec 8.3). Non-blocking and presentational: the page decides when it shows.
import type { JSX } from "react";

export interface InactivityWarningProps {
  // Whole minutes left before the room closes, at least 1.
  minutesLeft: number;
}

export function InactivityWarning({ minutesLeft }: InactivityWarningProps): JSX.Element {
  const unit = minutesLeft === 1 ? "minute" : "minutes";
  return (
    <p role="status" style={{ margin: 0, padding: "8px 12px", border: "2px solid currentColor" }}>
      This room will close in {minutesLeft} {unit} unless you interact with the page.
    </p>
  );
}
