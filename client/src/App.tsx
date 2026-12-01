// Routing between Home, the room screen and the closed screen (build spec 8.1). A room closed for
// inactivity shows the closed screen until the player returns home. On page load, a stored session
// returns the player to their seat (build spec 8.4, AC-11).
import { useEffect, useState } from "react";
import { ClosedScreen } from "./components/ClosedScreen";
import { Home } from "./pages/Home";
import { RoomPage } from "./pages/Room";
import { dismissRoomNotice, resumeRoom } from "./lib/socket";
import { findStoredRoomCode, loadSession } from "./lib/session";
import { useRoomNotice } from "./state/roomStore";

export function App() {
  // A refresh starts on the stored room, so the seat resumes before anything else is shown.
  const [roomCode, setRoomCode] = useState<string | null>(findStoredRoomCode);
  const notice = useRoomNotice();

  useEffect(() => {
    if (roomCode === null) return;
    const session = loadSession(roomCode);
    if (session === null) return;
    void resumeRoom(roomCode, session.sessionToken).then((ack) => {
      // The seat is gone for good (SESSION_INVALID): go home. ROOM_NOT_FOUND keeps the room screen,
      // which shows "This room is no longer available." (build spec 8.6).
      if (!ack.ok && ack.error !== "ROOM_NOT_FOUND") setRoomCode(null);
    });
    // Runs once per page load: the stored room is the one this effect resumes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (notice === "closed_inactive") {
    return (
      <ClosedScreen
        onReturnHome={() => {
          dismissRoomNotice();
          setRoomCode(null);
        }}
      />
    );
  }

  if (roomCode === null) {
    return <Home onEnterRoom={setRoomCode} />;
  }
  return <RoomPage onLeft={() => setRoomCode(null)} />;
}
