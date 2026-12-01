// Routing between Home, the room screen and the closed screen (build spec 8.1). A room closed for
// inactivity shows the closed screen until the player returns home.
import { useState } from "react";
import { ClosedScreen } from "./components/ClosedScreen";
import { Home } from "./pages/Home";
import { RoomPage } from "./pages/Room";
import { dismissRoomNotice } from "./lib/socket";
import { useRoomNotice } from "./state/roomStore";

export function App() {
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const notice = useRoomNotice();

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
  return <RoomPage />;
}
