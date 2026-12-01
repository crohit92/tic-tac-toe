// The room screen (build spec 8.1, 8.2). Connects the room store and the socket helpers to the presentational components.
// While mounted it reports real input to the server (8.7) and shows the inactivity warning (8.3).
import { useEffect, useState, type JSX } from "react";
import { Board } from "../components/Board";
import { CopyCodeButton } from "../components/CopyCodeButton";
import { InactivityWarning } from "../components/InactivityWarning";
import { LeaveRoomFooter } from "../components/LeaveRoomFooter";
import { PlayerPanel } from "../components/PlayerPanel";
import { TurnBanner } from "../components/TurnBanner";
import { startActivityReporting } from "../lib/activity";
import {
  getServerOffsetMs,
  isConnected,
  leaveRoom,
  onConnectionChange,
  sendActivity,
  sendMove,
} from "../lib/socket";
import { useCountdown } from "../hooks/useCountdown";
import { useInactivityWarning } from "../hooks/useInactivityWarning";
import { useServerClock } from "../hooks/useServerClock";
import { formatClock, liveTotalMs } from "../lib/time";
import { useRoomNotice, useRoomState } from "../state/roomStore";

// onLeft runs after the server accepts room:leave, so the app can return home (build spec 8.1, 8.4).
export interface RoomPageProps {
  onLeft?: () => void;
}

export function RoomPage({ onLeft }: RoomPageProps = {}): JSX.Element {
  const view = useRoomState();
  const notice = useRoomNotice();
  const secondsLeft = useCountdown(view?.nextGameAt ?? null, getServerOffsetMs());
  const [connected, setConnected] = useState(isConnected);
  const warningMinutes = useInactivityWarning(
    view?.inactivityDeadline ?? null,
    getServerOffsetMs(),
    connected,
  );

  // Re-read once a second while a room is shown, so the timers keep running on screen (FR-41 to FR-45).
  const serverNow = useServerClock(view !== null, getServerOffsetMs());

  useEffect(() => onConnectionChange(setConnected), []);
  useEffect(
    () => startActivityReporting({ target: document, now: Date.now, send: sendActivity }),
    [],
  );

  if (view === null) {
    const text = notice === "room_not_found" ? "This room is no longer available." : "Connecting…";
    return (
      <main>
        <p role="status">{text}</p>
      </main>
    );
  }

  // Each clock is the server total at its sample, plus the time since then while it runs (6.5).
  const sampledAt = view.timers.serverNow;
  const myTime = liveTotalMs(view.timers[view.you.seat], sampledAt, serverNow);
  const opponentTime = view.opponent
    ? liveTotalMs(view.timers[view.opponent.seat], sampledAt, serverNow)
    : 0;
  const myWins = view.scores[view.you.seat].wins;
  const opponentWins = view.opponent ? view.scores[view.opponent.seat].wins : 0;
  const isMyTurn = view.phase === "playing" && view.turn !== null && view.turn === view.you.mark;

  // Resolves true when the server accepted the leave. The socket layer removes the stored session (build spec 8.4).
  async function handleLeave(): Promise<boolean> {
    const ack = await leaveRoom();
    if (ack.ok) onLeft?.();
    return ack.ok;
  }

  function handleMove(index: number): void {
    // Errors from the server are shown by the error-handling work (build spec 8.6).
    sendMove(index).catch(() => undefined);
  }

  return (
    <main
      style={{ display: "grid", gap: "16px", padding: "16px", maxWidth: "480px", margin: "0 auto" }}
    >
      <h1 style={{ margin: 0, fontSize: "1.5rem" }}>Room {view.code}</h1>
      <CopyCodeButton code={view.code} prominent={view.phase === "waiting_for_opponent"} />
      <p style={{ margin: 0 }}>Total time: {formatClock(myTime + opponentTime)}</p>

      {warningMinutes !== null ? <InactivityWarning minutesLeft={warningMinutes} /> : null}

      <div style={{ display: "flex", flexWrap: "wrap", gap: "12px" }}>
        <PlayerPanel
          name={view.you.name}
          mark={view.you.mark}
          wins={myWins}
          isYou
          active={isMyTurn}
          time={formatClock(myTime)}
        />
        {view.opponent ? (
          <PlayerPanel
            name={view.opponent.name}
            mark={view.opponent.mark}
            wins={opponentWins}
            isYou={false}
            active={
              view.phase === "playing" && view.turn !== null && view.turn === view.opponent.mark
            }
            time={formatClock(opponentTime)}
          />
        ) : null}
      </div>

      <TurnBanner
        phase={view.phase}
        code={view.code}
        you={view.you}
        opponent={view.opponent}
        turn={view.turn}
        gameStatus={view.gameStatus}
        winner={view.winner}
        nextGameNumber={view.scores.gamesCompleted + 1}
        secondsLeft={secondsLeft}
        pausedFor={view.pausedFor}
      />

      <Board
        cells={view.board}
        turn={view.turn}
        myMark={view.you.mark}
        phase={view.phase}
        winningLine={view.winningLine}
        onMove={handleMove}
      />

      <LeaveRoomFooter onConfirm={handleLeave} />
    </main>
  );
}
