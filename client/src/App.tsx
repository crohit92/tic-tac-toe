// Routing between Home and the room screen. The room screen itself is a later work item, so until it
// lands the room is shown as a placeholder that proves the create or join flow reached it.
import { useState } from "react";
import { Home } from "./pages/Home";

export function App() {
  const [roomCode, setRoomCode] = useState<string | null>(null);

  if (roomCode === null) {
    return <Home onEnterRoom={setRoomCode} />;
  }
  return (
    <main>
      <p>Room {roomCode}</p>
    </main>
  );
}
