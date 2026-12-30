import { io, type Socket } from 'socket.io-client';

const SOCKET_BASE = (
  import.meta.env.VITE_API_URL as string | undefined
)?.replace(/\/$/, '');

const ADMIN_SOCKET_BASE =
  (import.meta.env.VITE_ADMIN_API_URL as string | undefined)?.replace(
    /\/$/,
    ''
  ) ?? SOCKET_BASE;

export function createRoomSocket(
  roomCode: string,
  clientSessionId: string
): Socket {
  return io(SOCKET_BASE || undefined, {
    auth: {
      roomCode,
      clientSessionId,
    },
    autoConnect: false,
    transports: ['polling', 'websocket'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
}

export function createOrganiserSocket(
  roomCode: string,
  organiserPin: string
): Socket {
  return io(ADMIN_SOCKET_BASE || undefined, {
    path: '/organiser-socket',
    auth: {
      roomCode,
      organiserPin,
    },
    autoConnect: false,
    transports: ['polling', 'websocket'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
}
