import crypto from 'node:crypto';
import type http from 'node:http';
import logger from 'jet-logger';
import { type RawData, WebSocket, WebSocketServer } from 'ws';

type GameKind = 'gomoku' | 'dawn-bay' | 'draw-guess' | 'zombie-survivor';

const GAME_LIMITS: Record<GameKind, number> = {
  gomoku: 2,
  'dawn-bay': 4,
  'draw-guess': 8,
  'zombie-survivor': 4,
};

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ROOMS = 500;
const HEARTBEAT_MS = 25_000;
const MAX_MSGS_PER_SEC = 80;

export interface RoomPlayerSnapshot {
  id: string;
  slot: number;
  name: string;
  ready: boolean;
  meta: Record<string, unknown>;
}

interface ConnectedPlayer extends RoomPlayerSnapshot {
  ws: WebSocket;
  alive: boolean;
  roomCode: string | null;
  msgCount: number;
  msgWindowStart: number;
}

interface ArcadeRoom {
  code: string;
  game: GameKind;
  maxPlayers: number;
  hostId: string;
  meta: Record<string, unknown>;
  players: Map<string, ConnectedPlayer>;
  createdAt: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().slice(0, 20);
  return cleaned || fallback;
}

function sanitizeMeta(raw: unknown): Record<string, unknown> {
  return isRecord(raw) ? { ...raw } : {};
}

function sanitizeCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function isGameKind(raw: unknown): raw is GameKind {
  return raw === 'gomoku' || raw === 'dawn-bay' || raw === 'draw-guess' || raw === 'zombie-survivor';
}

function generateRoomCode(rooms: Map<string, ArcadeRoom>): string {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const bytes = crypto.randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i += 1) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 6);
}

function rawToText(raw: RawData): string {
  if (typeof raw === 'string') return raw;
  if (Buffer.isBuffer(raw)) return raw.toString('utf8');
  if (Array.isArray(raw)) return Buffer.concat(raw).toString('utf8');
  return Buffer.from(raw).toString('utf8');
}

function sendJson(ws: WebSocket, data: unknown): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(data));
  } catch {
    /* ignore broken socket write */
  }
}

function snapshotPlayers(room: ArcadeRoom): RoomPlayerSnapshot[] {
  return [...room.players.values()]
    .sort((a, b) => a.slot - b.slot)
    .map(({ id, slot, name, ready, meta }) => ({ id, slot, name, ready, meta }));
}

function nextAvailableSlot(room: ArcadeRoom): number {
  const used = new Set([...room.players.values()].map((p) => p.slot));
  for (let s = 0; s < room.maxPlayers; s += 1) {
    if (!used.has(s)) return s;
  }
  return room.players.size;
}

function broadcastRoom(room: ArcadeRoom, data: unknown, exceptId?: string): void {
  const encoded = JSON.stringify(data);
  for (const member of room.players.values()) {
    if (exceptId && member.id === exceptId) continue;
    if (member.ws.readyState === WebSocket.OPEN) {
      try {
        member.ws.send(encoded);
      } catch {
        /* ignore broken pipe */
      }
    }
  }
}

export function attachArcadeWs(server: http.Server): WebSocketServer {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 16 * 1024,
  });

  const rooms = new Map<string, ArcadeRoom>();
  const clients = new Set<ConnectedPlayer>();

  function leaveCurrentRoom(player: ConnectedPlayer): void {
    const code = player.roomCode;
    if (!code) return;
    player.roomCode = null;
    const room = rooms.get(code);
    if (!room) return;
    room.players.delete(player.id);
    if (room.players.size === 0) {
      rooms.delete(code);
      return;
    }
    if (room.hostId === player.id) {
      const nextHost = [...room.players.values()].sort((a, b) => a.slot - b.slot)[0];
      if (nextHost) room.hostId = nextHost.id;
    }
    const players = snapshotPlayers(room);
    broadcastRoom(room, {
      type: 'player_left',
      code: room.code,
      game: room.game,
      playerId: player.id,
      hostId: room.hostId,
      players,
      meta: room.meta,
    });
  }

  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url ?? '').split('?')[0];
    if (pathname !== '/ws/arcade') {
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws) => {
    const player: ConnectedPlayer = {
      id: crypto.randomUUID().slice(0, 8),
      slot: 0,
      name: 'Player',
      ready: false,
      meta: {},
      ws,
      alive: true,
      roomCode: null,
      msgCount: 0,
      msgWindowStart: Date.now(),
    };
    clients.add(player);

    ws.on('pong', () => {
      player.alive = true;
    });

    ws.on('message', (raw: RawData) => {
      const now = Date.now();
      if (now - player.msgWindowStart >= 1000) {
        player.msgWindowStart = now;
        player.msgCount = 0;
      }
      player.msgCount += 1;
      if (player.msgCount > MAX_MSGS_PER_SEC) {
        return;
      }

      let msg: unknown;
      try {
        msg = JSON.parse(rawToText(raw));
      } catch {
        sendJson(ws, { type: 'error', code: 'BAD_JSON', message: 'Invalid message' });
        return;
      }
      if (!isRecord(msg) || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'ping': {
          sendJson(ws, { type: 'pong', now });
          return;
        }

        case 'create': {
          if (!isGameKind(msg.game)) {
            sendJson(ws, { type: 'error', code: 'INVALID_GAME', message: 'Unsupported game' });
            return;
          }
          leaveCurrentRoom(player);
          if (rooms.size >= MAX_ROOMS) {
            sendJson(ws, { type: 'error', code: 'SERVER_BUSY', message: 'Too many active rooms' });
            return;
          }
          const code = generateRoomCode(rooms);
          player.slot = 0;
          player.name = sanitizeName(msg.name, 'P1');
          player.ready = true;
          player.meta = sanitizeMeta(msg.playerMeta);
          player.roomCode = code;

          const room: ArcadeRoom = {
            code,
            game: msg.game,
            maxPlayers: GAME_LIMITS[msg.game],
            hostId: player.id,
            meta: sanitizeMeta(msg.meta),
            players: new Map([[player.id, player]]),
            createdAt: now,
          };
          rooms.set(code, room);

          sendJson(ws, {
            type: 'joined',
            code,
            game: room.game,
            selfId: player.id,
            hostId: room.hostId,
            players: snapshotPlayers(room),
            meta: room.meta,
            serverTime: now,
          });
          return;
        }

        case 'join': {
          if (!isGameKind(msg.game)) {
            sendJson(ws, { type: 'error', code: 'INVALID_GAME', message: 'Unsupported game' });
            return;
          }
          const code = sanitizeCode(msg.code);
          if (code.length < 4) {
            sendJson(ws, { type: 'error', code: 'INVALID_CODE', message: 'Invalid room code' });
            return;
          }
          const room = rooms.get(code);
          if (!room) {
            sendJson(ws, { type: 'error', code: 'ROOM_NOT_FOUND', message: 'Room not found' });
            return;
          }
          if (room.game !== msg.game) {
            sendJson(ws, { type: 'error', code: 'GAME_MISMATCH', message: 'Room belongs to another game' });
            return;
          }
          if (player.roomCode === code && room.players.has(player.id)) {
            sendJson(ws, {
              type: 'joined',
              code,
              game: room.game,
              selfId: player.id,
              hostId: room.hostId,
              players: snapshotPlayers(room),
              meta: room.meta,
              serverTime: now,
            });
            return;
          }
          if (room.players.size >= room.maxPlayers) {
            sendJson(ws, { type: 'error', code: 'ROOM_FULL', message: 'Room is full' });
            return;
          }

          leaveCurrentRoom(player);
          const slot = nextAvailableSlot(room);
          player.slot = slot;
          player.name = sanitizeName(msg.name, `P${slot + 1}`);
          player.ready = false;
          player.meta = sanitizeMeta(msg.playerMeta);
          player.roomCode = code;
          room.players.set(player.id, player);

          const players = snapshotPlayers(room);
          sendJson(ws, {
            type: 'joined',
            code,
            game: room.game,
            selfId: player.id,
            hostId: room.hostId,
            players,
            meta: room.meta,
            serverTime: now,
          });
          broadcastRoom(
            room,
            {
              type: 'room_update',
              code,
              game: room.game,
              hostId: room.hostId,
              players,
              meta: room.meta,
            },
            player.id,
          );
          return;
        }

        case 'leave': {
          leaveCurrentRoom(player);
          sendJson(ws, { type: 'left' });
          return;
        }

        case 'update_player': {
          const room = player.roomCode ? rooms.get(player.roomCode) : undefined;
          if (!room) return;
          if (msg.name !== undefined) player.name = sanitizeName(msg.name, player.name);
          if (typeof msg.ready === 'boolean') player.ready = msg.ready;
          if (isRecord(msg.meta)) player.meta = { ...player.meta, ...msg.meta };
          broadcastRoom(room, {
            type: 'room_update',
            code: room.code,
            game: room.game,
            hostId: room.hostId,
            players: snapshotPlayers(room),
            meta: room.meta,
          });
          return;
        }

        case 'update_room': {
          const room = player.roomCode ? rooms.get(player.roomCode) : undefined;
          if (!room || room.hostId !== player.id) return;
          if (isRecord(msg.meta)) {
            room.meta = { ...room.meta, ...msg.meta };
            broadcastRoom(room, {
              type: 'room_update',
              code: room.code,
              game: room.game,
              hostId: room.hostId,
              players: snapshotPlayers(room),
              meta: room.meta,
            });
          }
          return;
        }

        case 'relay': {
          const room = player.roomCode ? rooms.get(player.roomCode) : undefined;
          if (!room) return;
          broadcastRoom(
            room,
            {
              type: 'relay',
              from: player.id,
              payload: msg.payload,
            },
            player.id,
          );
          return;
        }

        case 'broadcast': {
          const room = player.roomCode ? rooms.get(player.roomCode) : undefined;
          if (!room) return;
          broadcastRoom(room, {
            type: 'broadcast',
            from: player.id,
            payload: msg.payload,
            serverTime: now,
          });
          return;
        }

        default:
          return;
      }
    });

    ws.on('close', () => {
      clients.delete(player);
      leaveCurrentRoom(player);
    });

    ws.on('error', () => {
      clients.delete(player);
      leaveCurrentRoom(player);
    });
  });

  const heartbeat = setInterval(() => {
    for (const player of clients) {
      if (!player.alive) {
        player.ws.terminate();
        clients.delete(player);
        leaveCurrentRoom(player);
        continue;
      }
      player.alive = false;
      try {
        player.ws.ping();
      } catch {
        /* ignore */
      }
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  logger.info('Arcade WebSocket room relay ready on /ws/arcade');
  return wss;
}
