// Logging for unexpected failures (build spec section 9). Display names and session tokens must never
// reach the log, and an error's message or stack can contain either. So only the event name and the
// error's class are written.
export function logUnexpectedFailure(event: string, error: unknown): void {
  const kind = error instanceof Error ? error.name : typeof error;
  console.error(`Unexpected failure while handling ${event} (${kind}).`);
}
