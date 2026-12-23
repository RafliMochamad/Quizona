import { io, type Socket } from 'socket.io-client';

/**
 * Create a Socket.IO connection to the game server.
 * The server uses the JWT in the handshake for host events.
 * Players connect without a token.
 */
export function createSocket(token?: string | null): Socket {
  return io({
    autoConnect: true,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 8,
    reconnectionDelay: 600,
    reconnectionDelayMax: 4000,
    auth: token ? { token } : {},
  });
}

export const SOCKET_URL = `${window.location.protocol}//${window.location.host}`;
