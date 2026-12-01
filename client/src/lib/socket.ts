// The only client module that talks to Socket.IO and the only writer of the room store (ADR 0008,
// build spec 6, 8.4, 8.6; module architecture 4.9 and 5). Components and pages call the exported
// functions below. They never import socket.io-client or state/roomStore directly.
import { io, type Socket } from "socket.io-client";
import {
  CLIENT_EVENT,
  CreateRoomAckSchema,
  JoinRoomAckSchema,
  LeaveRoomAckSchema,
  MoveAckSchema,
  ResumeRoomAckSchema,
  RoomClosedPayloadSchema,
  SERVER_EVENT,
  type CreateRoomAck,
  type JoinRoomAck,
  type LeaveRoomAck,
  type MoveAck,
  type ResumeRoomAck,
  type RoomView,
} from "../../../shared/src/protocol";
import { clearRoom, setRoomView } from "../state/roomStore";
import { clearSession, loadName, loadSession, saveName, saveSession } from "./session";

export type RoomClosedReason = "inactive" | "empty";

export interface RealtimeClient {
  connect(): void;
  createRoom(name: string): Promise<CreateRoomAck>;
  joinRoom(code: string, name: string): Promise<JoinRoomAck>;
  resumeRoom(code: string, sessionToken: string): Promise<ResumeRoomAck>;
  sendMove(index: number): Promise<MoveAck>;
  leaveRoom(): Promise<LeaveRoomAck>;
  onRoomState(handler: (view: RoomView) => void): () => void;
  onRoomClosed(handler: (reason: RoomClosedReason) => void): () => void;
  onConnectionChange(handler: (connected: boolean) => void): () => void;
  // Server clock minus local clock, from the latest room:state (build spec 6.5).
  getServerOffsetMs(): number;
  // Reports real user input (build spec 8.7). Sent only while the socket is connected; no acknowledgement.
  sendActivity(): void;
  isConnected(): boolean;
}

export interface RealtimeDeps {
  openSocket: () => Socket;
  now: () => number;
}

// Anything with a safeParse method returning { success, data }: the zod schemas from shared/protocol.
interface AckSchema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

interface ActiveRoom {
  code: string;
  sessionToken: string;
}

export function createRealtimeClient(deps: RealtimeDeps): RealtimeClient {
  let socket: Socket | null = null;
  let activeRoom: ActiveRoom | null = null;
  let hasConnectedBefore = false;
  let serverOffsetMs = 0;

  const roomStateHandlers = new Set<(view: RoomView) => void>();
  const roomClosedHandlers = new Set<(reason: RoomClosedReason) => void>();
  const connectionHandlers = new Set<(connected: boolean) => void>();

  function notify<T>(handlers: Set<(value: T) => void>, value: T): void {
    for (const handler of [...handlers]) handler(value);
  }

  function subscribe<T>(
    handlers: Set<(value: T) => void>,
    handler: (value: T) => void,
  ): () => void {
    handlers.add(handler);
    return () => {
      handlers.delete(handler);
    };
  }

  // Opens the socket on first use. Socket.IO reconnects by itself after that.
  function ensureSocket(): Socket {
    if (socket) return socket;
    const opened = deps.openSocket();
    socket = opened;

    opened.on("connect", () => {
      notify(connectionHandlers, true);
      const isReconnect = hasConnectedBefore;
      hasConnectedBefore = true;
      // FR-32, FR-33: a reconnect puts the player back in their seat without any user action.
      if (isReconnect && activeRoom) {
        void resumeRoom(activeRoom.code, activeRoom.sessionToken);
      }
    });

    opened.on("disconnect", () => {
      notify(connectionHandlers, false);
    });

    opened.on(SERVER_EVENT.ROOM_STATE, (view: RoomView) => {
      serverOffsetMs = view.timers.serverNow - deps.now();
      setRoomView(view);
      notify(roomStateHandlers, view);
    });

    opened.on(SERVER_EVENT.ROOM_CLOSED, (payload: unknown) => {
      const parsed = RoomClosedPayloadSchema.safeParse(payload);
      if (!parsed.success) return;
      dropActiveRoom();
      // An inactive close shows the closed screen (FR-51). An empty close needs no screen.
      clearRoom(parsed.data.reason === "inactive" ? "closed_inactive" : null);
      notify(roomClosedHandlers, parsed.data.reason);
    });

    return opened;
  }

  // Sends an event with an acknowledgement and checks the ack against its schema.
  function request<T>(event: string, payload: object, schema: AckSchema<T>): Promise<T> {
    const target = ensureSocket();
    return new Promise<T>((resolve, reject) => {
      target.emit(event, payload, (raw: unknown) => {
        const parsed = schema.safeParse(raw);
        if (parsed.success) {
          resolve(parsed.data);
        } else {
          reject(new Error(`Malformed acknowledgement for ${event}`));
        }
      });
    });
  }

  function forgetActiveRoom(code?: string): void {
    if (code === undefined || activeRoom?.code === code) {
      activeRoom = null;
    }
  }

  // The room is over for this browser (left or closed): remove its session (build spec 8.4).
  function dropActiveRoom(): void {
    if (activeRoom) clearSession(activeRoom.code);
    activeRoom = null;
  }

  // Stores the seat after create, join or resume, so a refresh can resume it.
  function rememberSeat(code: string, sessionToken: string, seat: "A" | "B", name: string): void {
    activeRoom = { code, sessionToken };
    saveSession(code, { sessionToken, seat, name });
    saveName(name);
  }

  async function createRoom(name: string): Promise<CreateRoomAck> {
    const ack = await request(CLIENT_EVENT.ROOM_CREATE, { name }, CreateRoomAckSchema);
    if (ack.ok) {
      rememberSeat(ack.code, ack.sessionToken, ack.seat, name.trim());
    }
    return ack;
  }

  async function joinRoom(code: string, name: string): Promise<JoinRoomAck> {
    const ack = await request(CLIENT_EVENT.ROOM_JOIN, { code, name }, JoinRoomAckSchema);
    if (ack.ok) {
      rememberSeat(ack.code, ack.sessionToken, ack.seat, name.trim());
    }
    return ack;
  }

  async function resumeRoom(code: string, sessionToken: string): Promise<ResumeRoomAck> {
    activeRoom = { code, sessionToken };
    const ack = await request(
      CLIENT_EVENT.ROOM_RESUME,
      { code, sessionToken },
      ResumeRoomAckSchema,
    );

    if (ack.ok) {
      const existing = loadSession(code);
      const name = existing?.name ?? loadName();
      // Without a known name the session cannot be stored in its full shape, so it is not saved.
      if (name) {
        saveSession(code, { sessionToken, seat: ack.seat, name });
      }
      return ack;
    }

    switch (ack.error) {
      case "ROOM_NOT_FOUND":
        // FR-49, build spec 8.6: the room is gone, so the session is useless.
        clearSession(code);
        forgetActiveRoom(code);
        clearRoom("room_not_found");
        break;
      case "SESSION_INVALID":
        // The server does not accept this token for this room. It can never succeed, so drop it.
        clearSession(code);
        forgetActiveRoom(code);
        clearRoom();
        break;
      default:
        // RATE_LIMITED and INVALID_PAYLOAD may succeed later, so the session is kept.
        break;
    }
    return ack;
  }

  async function sendMove(index: number): Promise<MoveAck> {
    return request(CLIENT_EVENT.GAME_MOVE, { index }, MoveAckSchema);
  }

  async function leaveRoom(): Promise<LeaveRoomAck> {
    const ack = await request(CLIENT_EVENT.ROOM_LEAVE, {}, LeaveRoomAckSchema);
    if (ack.ok) {
      dropActiveRoom();
      clearRoom();
    }
    return ack;
  }

  return {
    connect() {
      ensureSocket();
    },
    createRoom,
    joinRoom,
    resumeRoom,
    sendMove,
    leaveRoom,
    onRoomState: (handler) => subscribe(roomStateHandlers, handler),
    onRoomClosed: (handler) => subscribe(roomClosedHandlers, handler),
    onConnectionChange: (handler) => subscribe(connectionHandlers, handler),
    getServerOffsetMs: () => serverOffsetMs,
    sendActivity() {
      // Dropped while disconnected: the server would not see it anyway, and the next input after reconnect sends it.
      if (socket?.connected !== true) return;
      socket.emit(CLIENT_EVENT.ROOM_ACTIVITY, {});
    },
    isConnected: () => socket?.connected === true,
  };
}

// The app's single realtime client. The socket connects on first use and uses the page's origin
// with the Socket.IO path from build spec 6.1.
const realtime = createRealtimeClient({
  openSocket: () => io({ path: "/socket.io" }),
  now: () => Date.now(),
});

export const connect = (): void => {
  realtime.connect();
};
export const createRoom = (name: string): Promise<CreateRoomAck> => realtime.createRoom(name);
export const joinRoom = (code: string, name: string): Promise<JoinRoomAck> =>
  realtime.joinRoom(code, name);
export const resumeRoom = (code: string, sessionToken: string): Promise<ResumeRoomAck> =>
  realtime.resumeRoom(code, sessionToken);
export const sendMove = (index: number): Promise<MoveAck> => realtime.sendMove(index);
export const leaveRoom = (): Promise<LeaveRoomAck> => realtime.leaveRoom();
export const onRoomState = (handler: (view: RoomView) => void): (() => void) =>
  realtime.onRoomState(handler);
export const onRoomClosed = (handler: (reason: RoomClosedReason) => void): (() => void) =>
  realtime.onRoomClosed(handler);
export const onConnectionChange = (handler: (connected: boolean) => void): (() => void) =>
  realtime.onConnectionChange(handler);
export const getServerOffsetMs = (): number => realtime.getServerOffsetMs();
export const sendActivity = (): void => realtime.sendActivity();
// The player has left the closed screen: forget the notice so the app goes back to Home (build spec 8.1).
export const dismissRoomNotice = (): void => clearRoom();
export const isConnected = (): boolean => realtime.isConnected();
