// Home screen (build spec 8.1, FR-01 to FR-07). One name field serves both actions. Successful create
// or join calls onEnterRoom at once, with no extra confirmation (FR-07).
import { useState, type KeyboardEvent, type FormEvent } from "react";
import { createRoom, joinRoom } from "../lib/socket";
import { loadName } from "../lib/session";
import {
  normaliseRoomCode,
  ROOM_CODE_LENGTH,
  submitCreate,
  submitJoin,
  type HomeOutcome,
} from "../lib/home";

export interface HomeProps {
  onEnterRoom: (code: string) => void;
}

type Action = "create" | "join";

export function Home({ onEnterRoom }: HomeProps) {
  // The last name used is pre-filled (build spec 8.4). It is saved by lib/socket after a successful action.
  const [name, setName] = useState(loadName);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<Action | null>(null);
  const [errors, setErrors] = useState<Partial<Record<Action, string>>>({});

  async function run(action: Action, work: () => Promise<HomeOutcome>): Promise<void> {
    setPending(action);
    setErrors({});
    const outcome = await work();
    if (outcome.ok) {
      onEnterRoom(outcome.code);
      return;
    }
    setErrors({ [action]: outcome.message });
    setPending(null);
  }

  function handleCreate(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (pending !== null) return;
    void run("create", () => submitCreate(name, { createRoom, joinRoom }));
  }

  function handleJoin(): void {
    if (pending !== null) return;
    void run("join", () => submitJoin(code, name, { createRoom, joinRoom }));
  }

  // Enter in the code field joins. Without this, the form's default submit button would create a room.
  function handleCodeKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key !== "Enter") return;
    event.preventDefault();
    handleJoin();
  }

  const busy = pending !== null;

  return (
    <main>
      <h1>Tic-Tac-Toe Online</h1>
      <form onSubmit={handleCreate} noValidate>
        <div>
          <label htmlFor="display-name">Your name</label>
          <input
            id="display-name"
            name="displayName"
            type="text"
            autoComplete="nickname"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        <section aria-labelledby="create-heading">
          <h2 id="create-heading">Create a room</h2>
          <button type="submit" disabled={busy}>
            Create room
          </button>
          {errors.create !== undefined && <p role="alert">{errors.create}</p>}
        </section>

        <section aria-labelledby="join-heading">
          <h2 id="join-heading">Join a room</h2>
          <label htmlFor="room-code">Room code</label>
          <input
            id="room-code"
            name="roomCode"
            type="text"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={ROOM_CODE_LENGTH}
            value={code}
            onChange={(event) => setCode(normaliseRoomCode(event.target.value))}
            onKeyDown={handleCodeKeyDown}
            style={{ textTransform: "uppercase" }}
          />
          <button type="button" onClick={handleJoin} disabled={busy}>
            Join room
          </button>
          {errors.join !== undefined && <p role="alert">{errors.join}</p>}
        </section>
      </form>
    </main>
  );
}
