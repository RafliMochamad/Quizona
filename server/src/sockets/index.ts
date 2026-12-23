import { Server, Socket } from 'socket.io';
import { gameEngine } from '../services/gameEngine';

export function registerSocketHandlers(io: Server) {
  gameEngine.init(io);

  io.on('connection', (socket: Socket) => {
    // Host events
    socket.on('host:create', (payload = {}) => gameEngine.hostCreate(socket, payload));
    socket.on('host:rejoin', (payload = {}) => gameEngine.hostRejoin(socket, payload));
    socket.on('host:start', () => gameEngine.start(socket));
    socket.on('host:next-question', () => gameEngine.nextQuestion(socket));
    socket.on('host:end-question', () => gameEngine.hostEndQuestion(socket));
    socket.on('host:pause', () => gameEngine.pause(socket));
    socket.on('host:resume', () => gameEngine.resume(socket));
    socket.on('host:end', () => gameEngine.finishByHost(socket));
    socket.on('host:remove-player', (payload: { playerId?: string } = {}) => {
      if (payload?.playerId) return gameEngine.removePlayer(socket, payload.playerId);
    });

    // Player events
    socket.on('player:join', (payload = {}) => gameEngine.playerJoin(socket, payload));
    socket.on('player:rejoin', (payload = {}) => gameEngine.playerRejoin(socket, payload));
    socket.on('player:submit-answer', (payload = {}) => gameEngine.submitAnswer(socket, payload));

    socket.on('disconnect', () => {
      gameEngine.disconnect(socket).catch((err) => console.error('[socket] disconnect error', err));
    });

    socket.on('error', (err) => console.error('[socket] error', err));
  });

  setInterval(() => gameEngine.cleanup(), 10 * 60 * 1000).unref();
}
