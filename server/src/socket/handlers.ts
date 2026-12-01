// Socket.IO gateway: maps each client command to one room service call, validates its payload
// with zod, and sends exactly one acknowledgement per command (build spec 6.1 to 6.4; ADR 0005;
// module architecture 4.6).
//
// Rules (module architecture 3, ENG-46):
// - This file never imports the room store. It reaches rooms only through the room service.
// - An invalid payload returns INVALID_PAYLOAD and calls no service method.
// - room:state is built per viewer with service.viewFor, so no session token is ever sent.
// - An unexpected exception is logged without names or tokens and answered with INTERNAL_ERROR (9).
import type { Server, Socket } from "socket.io";
import {
  CLIENT_EVENT,
  EmptyPayloadSchema,
  JoinRoomPayloadSchema,
  MovePayloadSchema,
  CreateRoomPayloadSchema,
  ResumeRoomPayloadSchema,
  SERVER_EVENT,
  type Seat,
} from "../../../shared/src/protocol";
import type { RoomEvents, RoomService } from "../room/roomService";
import { logUnexpectedFailure } from "../util/log";
import type { RateLimiter } from "./rateLimit";

export interface HandlerDeps {
  service: RoomService;
  limiter: RateLimiter;
  events: RoomEvents;
}

// What the gateway keeps on each socket: the Socket.IO room it has joined and its seat there.
interface SocketData {
  code?: string;
  seat?: Seat;
}

const INVALID_PAYLOAD = { ok: false, error: "INVALID_PAYLOAD" } as const;
const RATE_LIMITED = { ok: false, error: "RATE_LIMITED" } as const;
const INTERNAL_ERROR = { ok: false, error: "INTERNAL_ERROR" } as const;

function dataOf(socket: Socket): SocketData {
  return socket.data as SocketData;
}

// Sends the acknowledgement if the client asked for one. Every command calls this exactly once.
function acknowledge(ack: unknown, response: object): void {
  if (typeof ack === "function") (ack as (reply: object) => void)(response);
}

// Runs one command. An unexpected exception is logged (event name and error class only) and answered
// with INTERNAL_ERROR, so the client never waits for an acknowledgement that will not come.
function guard(event: string, ack: unknown, run: () => void): void {
  try {
    run();
  } catch (error) {
    logUnexpectedFailure(event, error);
    acknowledge(ack, INTERNAL_ERROR);
  }
}

function sendView(socket: Socket, service: RoomService, code: string, seat: Seat): void {
  const view = service.viewFor(code, seat);
  if (view !== undefined) socket.emit(SERVER_EVENT.ROOM_STATE, view);
}

// Puts a socket into a room after it creates, joins or resumes, and sends it its own view. The room
// service publishes roomChanged before the socket is in the room, so the socket gets its view here.
function attach(socket: Socket, service: RoomService, code: string, seat: Seat): void {
  const data = dataOf(socket);
  // The in-memory adapter joins and leaves synchronously, so the returned promise is not awaited.
  if (data.code !== undefined && data.code !== code) void socket.leave(data.code);
  void socket.join(code);
  data.code = code;
  data.seat = seat;
  sendView(socket, service, code, seat);
}

function detach(socket: Socket): void {
  const data = dataOf(socket);
  if (data.code !== undefined) void socket.leave(data.code);
  data.code = undefined;
  data.seat = undefined;
}

// The sockets that are currently in a Socket.IO room, as Socket objects.
function socketsIn(io: Server, code: string): Socket[] {
  const ids = [...(io.sockets.adapter.rooms.get(code) ?? [])];
  return ids.flatMap((id) => {
    const socket = io.sockets.sockets.get(id);
    return socket === undefined ? [] : [socket];
  });
}

// Room events (RoomEvents, build spec 6.3). `service` is read on each call, because the events
// are created before the service that uses them.
export function createRoomEvents(io: Server, service: () => RoomService): RoomEvents {
  return {
    roomChanged(code) {
      const current = service();
      for (const socket of socketsIn(io, code)) {
        const { seat } = dataOf(socket);
        if (seat === undefined) continue;
        const view = current.viewFor(code, seat);
        if (view === undefined) {
          // The seat is gone (it left, or the room closed), so this socket no longer belongs here.
          detach(socket);
          continue;
        }
        socket.emit(SERVER_EVENT.ROOM_STATE, view);
      }
    },
    opponentLeft(code, name) {
      io.to(code).emit(SERVER_EVENT.ROOM_OPPONENT_LEFT, { name });
    },
    opponentDisconnected(code, name) {
      io.to(code).emit(SERVER_EVENT.ROOM_OPPONENT_DISCONNECTED, { name });
    },
    opponentReconnected(code, name) {
      io.to(code).emit(SERVER_EVENT.ROOM_OPPONENT_RECONNECTED, { name });
    },
    roomClosed(code, reason) {
      io.to(code).emit(SERVER_EVENT.ROOM_CLOSED, { reason });
      for (const socket of socketsIn(io, code)) detach(socket);
    },
  };
}

// Registers the command handlers on every new connection (build spec 6.2).
export function registerHandlers(io: Server, deps: HandlerDeps): void {
  const { service, limiter } = deps;

  io.on("connection", (socket) => {
    socket.on(CLIENT_EVENT.ROOM_CREATE, (payload: unknown, ack: unknown) =>
      guard(CLIENT_EVENT.ROOM_CREATE, ack, () => {
        const input = CreateRoomPayloadSchema.safeParse(payload);
        if (!input.success) return acknowledge(ack, INVALID_PAYLOAD);

        const result = service.createRoom({ name: input.data.name, socketId: socket.id });
        if (result.ok) attach(socket, service, result.code, result.seat);
        acknowledge(ack, result);
      }),
    );

    socket.on(CLIENT_EVENT.ROOM_JOIN, (payload: unknown, ack: unknown) =>
      guard(CLIENT_EVENT.ROOM_JOIN, ack, () => {
        const input = JoinRoomPayloadSchema.safeParse(payload);
        if (!input.success) return acknowledge(ack, INVALID_PAYLOAD);
        if (!limiter.allow(socket.id, "join")) return acknowledge(ack, RATE_LIMITED);

        const result = service.joinRoom({
          code: input.data.code,
          name: input.data.name,
          socketId: socket.id,
        });
        if (result.ok) attach(socket, service, result.code, result.seat);
        acknowledge(ack, result);
      }),
    );

    socket.on(CLIENT_EVENT.ROOM_RESUME, (payload: unknown, ack: unknown) =>
      guard(CLIENT_EVENT.ROOM_RESUME, ack, () => {
        const input = ResumeRoomPayloadSchema.safeParse(payload);
        if (!input.success) return acknowledge(ack, INVALID_PAYLOAD);
        // room:join and room:resume share one budget per socket (6.2).
        if (!limiter.allow(socket.id, "join")) return acknowledge(ack, RATE_LIMITED);

        const result = service.resumeRoom({
          code: input.data.code,
          sessionToken: input.data.sessionToken,
          socketId: socket.id,
        });
        if (result.ok) attach(socket, service, result.code, result.seat);
        acknowledge(ack, result);
      }),
    );

    socket.on(CLIENT_EVENT.GAME_MOVE, (payload: unknown, ack: unknown) =>
      guard(CLIENT_EVENT.GAME_MOVE, ack, () => {
        const input = MovePayloadSchema.safeParse(payload);
        if (!input.success) return acknowledge(ack, INVALID_PAYLOAD);
        if (!limiter.allow(socket.id, "move")) return acknowledge(ack, RATE_LIMITED);

        const result = service.applyMove({ socketId: socket.id, index: input.data.index });
        acknowledge(ack, result);
      }),
    );

    socket.on(CLIENT_EVENT.ROOM_LEAVE, (payload: unknown, ack: unknown) =>
      guard(CLIENT_EVENT.ROOM_LEAVE, ack, () => {
        if (!EmptyPayloadSchema.safeParse(payload).success)
          return acknowledge(ack, INVALID_PAYLOAD);

        const result = service.leaveRoom({ socketId: socket.id });
        if (result.ok) detach(socket);
        acknowledge(ack, result);
      }),
    );

    // room:activity has no acknowledgement (6.2). Invalid or rate-limited calls are dropped silently.
    socket.on(CLIENT_EVENT.ROOM_ACTIVITY, (payload: unknown) =>
      guard(CLIENT_EVENT.ROOM_ACTIVITY, undefined, () => {
        if (!EmptyPayloadSchema.safeParse(payload).success) return;
        if (!limiter.allow(socket.id, "activity")) return;
        service.recordActivity({ socketId: socket.id });
      }),
    );

    // Runs after Socket.IO has removed the socket from its rooms (7.4). The service then keeps the
    // seat's record and starts the pause, if needed.
    socket.on("disconnect", () =>
      guard("disconnect", undefined, () => {
        limiter.forget(socket.id);
        service.handleDisconnect({ socketId: socket.id });
      }),
    );
  });
}
