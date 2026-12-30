import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import { Server as SocketIOServer } from 'socket.io';
import { BONUS_CHALLENGE_PRESETS } from './bonusPresets.js';
import { handleRouteError, postInternalBridge } from './httpHelpers.js';
import { createRoomStore } from './store/index.js';
import { normalizeRoomCode } from './types.js';
import {
  isValidRound1Level,
  isValidStage,
  validateBonusAward,
  validateRound2Settle,
  validateRound3Settle,
  validateRound4Settle,
} from './validation.js';

const ADMIN_PORT = Number(process.env.ADMIN_PORT ?? process.env.PORT ?? 3002);
const HOST = process.env.HOST ?? '0.0.0.0';
const DEFAULT_ROOM_CODE = normalizeRoomCode(
  process.env.DEFAULT_ROOM_CODE ?? 'QUANT26'
);
const ORGANISER_PIN = process.env.ORGANISER_PIN ?? 'ADMIN2026';
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN?.trim();
const PLAYER_INTERNAL_URL =
  process.env.PLAYER_INTERNAL_URL?.trim() ?? 'http://127.0.0.1:3001';
const INTERNAL_SYNC_SECRET =
  process.env.INTERNAL_SYNC_SECRET ?? 'QUANT_INTERNAL_DEV';

function requireOrganiserPin(
  request: FastifyRequest,
  reply: FastifyReply
): boolean {
  const pinHeader = request.headers['x-organiser-pin'];
  const providedPin = Array.isArray(pinHeader) ? pinHeader[0] : pinHeader;
  if (!providedPin || providedPin.trim() !== ORGANISER_PIN) {
    reply.status(401).send({
      code: 'INVALID_ORGANISER_PIN',
      message: 'Invalid organiser PIN.',
    });
    return false;
  }
  return true;
}

async function startAdminServer() {
  const store = createRoomStore();
  await store.init(DEFAULT_ROOM_CODE);

  const app = Fastify({
    logger: true,
    trustProxy: true,
  });

  await app.register(cors, {
    origin: FRONTEND_ORIGIN ? FRONTEND_ORIGIN.split(',') : true,
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  });

  const io = new SocketIOServer(app.server, {
    path: '/organiser-socket',
    cors: {
      origin: FRONTEND_ORIGIN ? FRONTEND_ORIGIN.split(',') : true,
      methods: ['GET', 'POST'],
    },
    pingInterval: 25_000,
    pingTimeout: 20_000,
    perMessageDeflate: false,
  });

  io.on('connection', async (socket) => {
    try {
      const auth = socket.handshake.auth as {
        organiserPin?: unknown;
        roomCode?: unknown;
      };

      const roomCode =
        typeof auth.roomCode === 'string'
          ? normalizeRoomCode(auth.roomCode)
          : '';
      const pin =
        typeof auth.organiserPin === 'string' ? auth.organiserPin.trim() : '';

      if (!roomCode || pin !== ORGANISER_PIN) {
        socket.emit('session:invalid', { reason: 'Unauthorized organiser.' });
        socket.disconnect(true);
        return;
      }

      const room = await store.getRoom(roomCode);
      if (!room) {
        socket.emit('session:invalid', { reason: 'Room not found.' });
        socket.disconnect(true);
        return;
      }

      await socket.join(`organiser:${room.code}`);
      socket.emit('room:state', room);
    } catch (error) {
      app.log.error(error, 'Admin socket connection error');
      socket.disconnect(true);
    }
  });

  app.post('/internal/notify', async (request, reply) => {
    const secret = request.headers['x-internal-secret'];
    if (secret !== INTERNAL_SYNC_SECRET) {
      return reply.status(401).send({ message: 'Unauthorized bridge call.' });
    }

    const body = (request.body ?? {}) as {
      roomCode?: string;
      progress?: Record<string, number>;
    };

    if (body.roomCode) {
      const roomCode = normalizeRoomCode(body.roomCode);
      if (body.progress) {
        io.to(`organiser:${roomCode}`).emit('organiser:progress', body.progress);
      }
      io.to(`organiser:${roomCode}`).emit('organiser:refresh');
    }

    return { ok: true };
  });

  app.get('/api/organiser/health', async () => {
    return {
      ok: true,
      service: 'admin-server',
      driver: store.driver,
      uptimeSeconds: Math.floor(process.uptime()),
    };
  });

  app.get<{ Params: { code: string } }>(
    '/api/organiser/rooms/:code',
    async (request, reply) => {
      if (!requireOrganiserPin(request, reply)) return;
      try {
        const snapshot = await store.listOrganiserTeams(request.params.code);
        return {
          ...snapshot,
          bonusPresets: BONUS_CHALLENGE_PRESETS,
        };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  app.post('/api/organiser/rooms', async (request, reply) => {
    if (!requireOrganiserPin(request, reply)) return;

    const body = request.body as { code?: unknown } | undefined;
    const code =
      typeof body?.code === 'string' ? normalizeRoomCode(body.code) : '';
    if (code.length < 4 || code.length > 10) {
      return reply.status(400).send({
        code: 'VALIDATION_ERROR',
        message: 'Room code must be 4 to 10 alphanumeric characters.',
      });
    }

    try {
      const room = await store.createOrOpenRoom(code);
      return reply.status(201).send({ room });
    } catch (error) {
      return handleRouteError(error, request, reply);
    }
  });

  app.post<{ Params: { code: string } }>(
    '/api/organiser/rooms/:code/registration',
    async (request, reply) => {
      if (!requireOrganiserPin(request, reply)) return;

      const body = request.body as { isOpen?: unknown } | undefined;
      if (typeof body?.isOpen !== 'boolean') {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: 'isOpen must be a boolean.',
        });
      }

      try {
        const room = await store.setRoomRegistrationOpen(
          request.params.code,
          body.isOpen
        );
        await postInternalBridge(
          PLAYER_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/broadcast',
          {
            roomCode: room.code,
            roomEvent: { name: 'room:state', data: room },
          }
        );
        io.to(`organiser:${room.code}`).emit('organiser:refresh');
        return { room };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  app.post<{ Params: { code: string } }>(
    '/api/organiser/rooms/:code/stage',
    async (request, reply) => {
      if (!requireOrganiserPin(request, reply)) return;

      const body = request.body as { stage?: unknown } | undefined;
      if (!isValidStage(body?.stage)) {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: 'Invalid room stage.',
        });
      }

      try {
        const room = await store.setRoomStage(request.params.code, body.stage);
        await postInternalBridge(
          PLAYER_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/broadcast',
          {
            roomCode: room.code,
            roomEvent: { name: 'room:state', data: room },
          }
        );
        io.to(`organiser:${room.code}`).emit('organiser:refresh');
        return { room };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  app.delete<{ Params: { code: string; teamId: string } }>(
    '/api/organiser/rooms/:code/teams/:teamId',
    async (request, reply) => {
      if (!requireOrganiserPin(request, reply)) return;

      try {
        const { room, deletedTeamId, deletedTeamCode } = await store.deleteTeam(
          request.params.code,
          request.params.teamId
        );

        await postInternalBridge(
          PLAYER_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/broadcast',
          {
            roomCode: room.code,
            roomEvent: {
              name: 'room:count_updated',
              data: { teamCount: room.teamCount },
            },
            teamEvents: [
              {
                teamId: deletedTeamId,
                event: 'session:invalid',
                data: { reason: 'Removed by organiser.' },
              },
            ],
          }
        );
        io.to(`organiser:${room.code}`).emit('organiser:refresh');

        return { room, deletedTeamId, deletedTeamCode };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  app.post<{ Params: { code: string } }>(
    '/api/organiser/rooms/:code/reset',
    async (request, reply) => {
      if (!requireOrganiserPin(request, reply)) return;

      try {
        const { room, clearedTeamIds } = await store.resetRoom(
          request.params.code
        );

        await postInternalBridge(
          PLAYER_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/broadcast',
          {
            roomCode: room.code,
            roomEvent: { name: 'room:state', data: room },
            teamEvents: clearedTeamIds.map((teamId) => ({
              teamId,
              event: 'session:invalid',
              data: { reason: 'Room database cleared by organiser.' },
            })),
          }
        );
        io.to(`organiser:${room.code}`).emit('organiser:refresh');

        return { room, clearedCount: clearedTeamIds.length };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  app.post<{ Params: { code: string } }>(
    '/api/organiser/rooms/:code/round1/level',
    async (request, reply) => {
      if (!requireOrganiserPin(request, reply)) return;

      const body = request.body as { level?: unknown } | undefined;
      if (!isValidRound1Level(body?.level)) {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: 'Round 1 level must be LEVEL_1, LEVEL_2, or LEVEL_3.',
        });
      }

      try {
        const room = await store.setRound1Level(request.params.code, body.level);
        await postInternalBridge(
          PLAYER_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/broadcast',
          {
            roomCode: room.code,
            roomEvent: { name: 'room:state', data: room },
          }
        );
        io.to(`organiser:${room.code}`).emit('organiser:refresh');
        return { room };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  app.post<{ Params: { code: string } }>(
    '/api/organiser/rooms/:code/round1/settle',
    async (request, reply) => {
      if (!requireOrganiserPin(request, reply)) return;

      try {
        const { room, settledTeams } = await store.settleRound1(
          request.params.code
        );

        const teamEvents = settledTeams.flatMap((item) => [
          { teamId: item.team.id, event: 'team:sync', data: item.team },
          {
            teamId: item.team.id,
            event: 'round1:settled',
            data: item.submission,
          },
        ]);

        await postInternalBridge(
          PLAYER_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/broadcast',
          {
            roomCode: room.code,
            roomEvent: { name: 'room:state', data: room },
            teamEvents,
          }
        );
        io.to(`organiser:${room.code}`).emit('organiser:refresh');

        return { room, settledCount: settledTeams.length };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  app.post<{ Params: { code: string } }>(
    '/api/organiser/rooms/:code/round2/settle',
    async (request, reply) => {
      if (!requireOrganiserPin(request, reply)) return;

      const validation = validateRound2Settle(request.body ?? {});
      if (!validation.ok) {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: validation.message,
        });
      }

      try {
        const { room, settledTeams } = await store.settleRound2(
          request.params.code,
          validation.data
        );

        const teamEvents = settledTeams.flatMap((item) => [
          { teamId: item.team.id, event: 'team:sync', data: item.team },
          {
            teamId: item.team.id,
            event: 'round2:settled',
            data: item.submission,
          },
        ]);

        await postInternalBridge(
          PLAYER_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/broadcast',
          {
            roomCode: room.code,
            roomEvent: { name: 'room:state', data: room },
            teamEvents,
          }
        );
        io.to(`organiser:${room.code}`).emit('organiser:refresh');

        return { room, settledCount: settledTeams.length };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  app.post<{ Params: { code: string } }>(
    '/api/organiser/rooms/:code/round3/settle',
    async (request, reply) => {
      if (!requireOrganiserPin(request, reply)) return;

      const validation = validateRound3Settle(request.body);
      if (!validation.ok) {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: validation.message,
        });
      }

      try {
        const { room, settledTeams } = await store.settleRound3(
          request.params.code,
          validation.data.outcome
        );

        const teamEvents = settledTeams.flatMap((item) => [
          { teamId: item.team.id, event: 'team:sync', data: item.team },
          {
            teamId: item.team.id,
            event: 'round3:settled',
            data: item.submission,
          },
        ]);

        await postInternalBridge(
          PLAYER_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/broadcast',
          {
            roomCode: room.code,
            roomEvent: { name: 'room:state', data: room },
            teamEvents,
          }
        );
        io.to(`organiser:${room.code}`).emit('organiser:refresh');

        return { room, settledCount: settledTeams.length };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  app.post<{ Params: { code: string } }>(
    '/api/organiser/rooms/:code/round4/settle',
    async (request, reply) => {
      if (!requireOrganiserPin(request, reply)) return;

      const validation = validateRound4Settle(request.body);
      if (!validation.ok) {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: validation.message,
        });
      }

      try {
        const { room, settledTeams } = await store.settleRound4(
          request.params.code,
          validation.data.market
        );

        const teamEvents = settledTeams.flatMap((item) => [
          { teamId: item.team.id, event: 'team:sync', data: item.team },
          {
            teamId: item.team.id,
            event: 'round4:settled',
            data: item.submission,
          },
        ]);

        await postInternalBridge(
          PLAYER_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/broadcast',
          {
            roomCode: room.code,
            roomEvent: { name: 'room:state', data: room },
            teamEvents,
          }
        );
        io.to(`organiser:${room.code}`).emit('organiser:refresh');

        return { room, settledCount: settledTeams.length };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  app.post<{ Params: { code: string } }>(
    '/api/organiser/rooms/:code/bonus/award',
    async (request, reply) => {
      if (!requireOrganiserPin(request, reply)) return;

      const validation = validateBonusAward(request.body);
      if (!validation.ok) {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: validation.message,
        });
      }

      try {
        const roomCode = normalizeRoomCode(request.params.code);
        const { team } = await store.awardBonus(
          roomCode,
          validation.data.teamId,
          validation.data.amount,
          validation.data.label
        );

        await postInternalBridge(
          PLAYER_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/broadcast',
          {
            teamEvents: [
              { teamId: team.id, event: 'team:sync', data: team },
              {
                teamId: team.id,
                event: 'bonus:awarded',
                data: {
                  amount: validation.data.amount,
                  label: validation.data.label,
                },
              },
            ],
          }
        );
        io.to(`organiser:${roomCode}`).emit('organiser:refresh');

        return { team };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  app.post<{ Params: { code: string } }>(
    '/api/organiser/rooms/:code/finalize',
    async (request, reply) => {
      if (!requireOrganiserPin(request, reply)) return;

      try {
        const { room, leaderboard } = await store.finalizeRoom(
          request.params.code
        );

        await postInternalBridge(
          PLAYER_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/broadcast',
          {
            roomCode: room.code,
            roomEvent: { name: 'room:state', data: room },
          }
        );
        io.to(`organiser:${room.code}`).emit('organiser:refresh');

        return { room, leaderboard };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  const shutdown = async () => {
    io.close();
    await app.close();
    await store.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: ADMIN_PORT, host: HOST });
  app.log.info(
    `Quant Casino ADMIN server running on http://${HOST}:${ADMIN_PORT} (db=${store.driver})`
  );
}

startAdminServer().catch((error) => {
  console.error('Fatal admin server error:', error);
  process.exit(1);
});
