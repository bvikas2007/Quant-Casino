import Fastify from 'fastify';
import cors from '@fastify/cors';
import { Server as SocketIOServer } from 'socket.io';
import {
  BONUS1_ENTRY_FEE,
  BONUS1_PAYOUT,
  sanitizeBonus1Play,
} from './bonus1Rules.js';
import { BONUS_CHALLENGE_PRESETS } from './bonusPresets.js';
import {
  FINAL_BONUS_DURATION_SECONDS,
  FINAL_BONUS_REWARD_PER_CORRECT,
  sanitizeFinalBonusPlay,
} from './finalBonusRules.js';
import { handleRouteError, postInternalBridge } from './httpHelpers.js';
import { ROUND1_PRESETS } from './round1Presets.js';
import { createRoomStore } from './store/index.js';
import { type LeaderboardEntry, normalizeRoomCode } from './types.js';
import {
  validateBonus1Enter,
  validateBonus1Roll,
  validateFinalBonusFinish,
  validateFinalBonusStart,
  validateJoinRequest,
  validateProductSelection,
  validateRound1Submit,
  validateRound2Play,
  validateRound2Submit,
  validateRound3Submit,
  validateRound4Submit,
} from './validation.js';

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';
const DEFAULT_ROOM_CODE = normalizeRoomCode(
  process.env.DEFAULT_ROOM_CODE ?? 'QUANT26'
);
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN?.trim();
const ADMIN_INTERNAL_URL =
  process.env.ADMIN_INTERNAL_URL?.trim() ?? 'http://127.0.0.1:3002';
const INTERNAL_SYNC_SECRET =
  process.env.INTERNAL_SYNC_SECRET ?? 'QUANT_INTERNAL_DEV';

const joinRateMap = new Map<string, { count: number; resetAt: number }>();

function isJoinRateLimited(sessionId: string): boolean {
  const now = Date.now();
  const entry = joinRateMap.get(sessionId);
  if (!entry || now > entry.resetAt) {
    joinRateMap.set(sessionId, { count: 1, resetAt: now + 30_000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 10;
}

setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of joinRateMap.entries()) {
    if (now > entry.resetAt) {
      joinRateMap.delete(key);
    }
  }
}, 60_000).unref();

interface BroadcastBody {
  roomCode?: string;
  roomEvent?: { name: string; data: unknown };
  teamEvents?: Array<{ teamId: string; event: string; data: unknown }>;
}

async function startPlayerServer() {
  const store = createRoomStore();
  await store.init(DEFAULT_ROOM_CODE);

  // Short-TTL + single-flight leaderboard cache so 300+ phones settling at once hit the DB only once
  const STANDINGS_TTL_MS = 3_000;
  interface CachedStandings {
    expiresAt: number;
    totalTeams: number;
    top5: LeaderboardEntry[];
    byTeamId: Map<string, LeaderboardEntry>;
  }
  const standingsCache = new Map<string, CachedStandings>();
  const inFlightStandings = new Map<string, Promise<CachedStandings>>();

  async function getCachedStandings(roomCode: string): Promise<CachedStandings> {
    const now = Date.now();
    const cached = standingsCache.get(roomCode);
    if (cached && now < cached.expiresAt) {
      return cached;
    }

    const pending = inFlightStandings.get(roomCode);
    if (pending) {
      return pending;
    }

    const task = store
      .getLeaderboard(roomCode)
      .then((ranked) => {
        const byTeamId = new Map<string, LeaderboardEntry>();
        for (const entry of ranked) {
          byTeamId.set(entry.teamId, entry);
        }
        const result: CachedStandings = {
          expiresAt: Date.now() + STANDINGS_TTL_MS,
          totalTeams: ranked.length,
          top5: ranked.slice(0, 5),
          byTeamId,
        };
        standingsCache.set(roomCode, result);
        return result;
      })
      .finally(() => {
        inFlightStandings.delete(roomCode);
      });

    inFlightStandings.set(roomCode, task);
    return task;
  }

  const app = Fastify({
    logger: true,
    trustProxy: true,
  });

  await app.register(cors, {
    origin: FRONTEND_ORIGIN ? FRONTEND_ORIGIN.split(',') : true,
    methods: ['GET', 'POST', 'OPTIONS'],
  });

  const io = new SocketIOServer(app.server, {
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
        roomCode?: unknown;
        clientSessionId?: unknown;
      };

      const roomCode =
        typeof auth.roomCode === 'string'
          ? normalizeRoomCode(auth.roomCode)
          : '';
      const clientSessionId =
        typeof auth.clientSessionId === 'string'
          ? auth.clientSessionId.trim()
          : '';

      if (!roomCode || !clientSessionId) {
        socket.emit('session:invalid', {
          reason: 'Missing room code or session ID.',
        });
        socket.disconnect(true);
        return;
      }

      const [room, team] = await Promise.all([
        store.getRoom(roomCode),
        store.getTeamBySession(roomCode, clientSessionId),
      ]);

      if (!room || !team) {
        socket.emit('session:invalid', {
          reason: 'Team session not found for this room.',
        });
        socket.disconnect(true);
        return;
      }

      await socket.join(`room:${room.code}`);
      await socket.join(`team:${team.id}`);

      socket.emit('room:state', room);
      socket.emit('team:sync', team);
    } catch (error) {
      app.log.error(error, 'Player socket connection error');
      socket.disconnect(true);
    }
  });

  app.post('/internal/broadcast', async (request, reply) => {
    const secret = request.headers['x-internal-secret'];
    if (secret !== INTERNAL_SYNC_SECRET) {
      return reply.status(401).send({ message: 'Unauthorized bridge call.' });
    }

    const body = (request.body ?? {}) as BroadcastBody;
    const normalizedCode = body.roomCode
      ? normalizeRoomCode(body.roomCode)
      : '';

    if (normalizedCode) {
      standingsCache.delete(normalizedCode);
    }

    if (body.teamEvents) {
      for (const item of body.teamEvents) {
        io.to(`team:${item.teamId}`).emit(item.event, item.data);
      }
    }

    if (normalizedCode && body.roomEvent) {
      io.to(`room:${normalizedCode}`).emit(
        body.roomEvent.name,
        body.roomEvent.data
      );
    }

    return { ok: true };
  });

  app.get('/api/health', async () => {
    return {
      ok: true,
      service: 'player-server',
      driver: store.driver,
      defaultRoomCode: DEFAULT_ROOM_CODE,
      uptimeSeconds: Math.floor(process.uptime()),
    };
  });

  app.get<{
    Params: { code: string };
    Querystring: { clientSessionId?: string };
  }>('/api/rooms/:code/session', async (request, reply) => {
    const roomCode = normalizeRoomCode(request.params.code);
    const clientSessionId = (request.query.clientSessionId ?? '').trim();

    if (!roomCode || !clientSessionId) {
      return reply
        .status(400)
        .send({ message: 'Missing roomCode or clientSessionId.' });
    }

    const [room, team] = await Promise.all([
      store.getRoom(roomCode),
      store.getTeamBySession(roomCode, clientSessionId),
    ]);

    if (!room || !team) {
      return reply.status(404).send({ message: 'Session not found.' });
    }

    return { room, team };
  });

  app.post('/api/rooms/join', async (request, reply) => {
    const validation = validateJoinRequest(request.body);
    if (!validation.ok) {
      return reply.status(400).send({
        code: 'VALIDATION_ERROR',
        message: validation.message,
      });
    }

    if (isJoinRateLimited(validation.data.clientSessionId)) {
      return reply.status(429).send({
        code: 'RATE_LIMITED',
        message: 'Too many join attempts. Please wait a few seconds.',
      });
    }

    try {
      const result = await store.joinTeam(validation.data);

      if (!result.isRejoin) {
        standingsCache.delete(result.room.code);
        io.to(`room:${result.room.code}`).emit('room:count_updated', {
          teamCount: result.room.teamCount,
        });
        void postInternalBridge(
          ADMIN_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/notify',
          { roomCode: result.room.code }
        );
      }

      return reply.status(result.isRejoin ? 200 : 201).send(result);
    } catch (error) {
      return handleRouteError(error, request, reply);
    }
  });

  app.post<{ Params: { code: string } }>(
    '/api/rooms/:code/product-market',
    async (request, reply) => {
      const validation = validateProductSelection(request.body);
      if (!validation.ok) {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: validation.message,
        });
      }

      try {
        const roomCode = normalizeRoomCode(request.params.code);
        const { team, productSubmittedCount } = await store.selectProduct(
          roomCode,
          validation.data.clientSessionId,
          validation.data.productType
        );
        standingsCache.delete(roomCode);

        io.to(`team:${team.id}`).emit('team:sync', team);
        void postInternalBridge(
          ADMIN_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/notify',
          {
            roomCode,
            progress: { productSubmittedCount },
          }
        );

        return { team };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  // ---------------- Round 1 Player Endpoints ----------------

  app.get<{
    Params: { code: string };
    Querystring: { clientSessionId?: string };
  }>('/api/rooms/:code/round1', async (request, reply) => {
    const roomCode = normalizeRoomCode(request.params.code);
    const clientSessionId = (request.query.clientSessionId ?? '').trim();

    if (!roomCode || !clientSessionId) {
      return reply
        .status(400)
        .send({ message: 'Missing roomCode or clientSessionId.' });
    }

    const [room, team] = await Promise.all([
      store.getRoom(roomCode),
      store.getTeamBySession(roomCode, clientSessionId),
    ]);

    if (!room || !team) {
      return reply.status(404).send({ message: 'Room or team not found.' });
    }

    const submission = await store.getRound1Submission(room.code, team.id);
    const config = ROUND1_PRESETS[room.round1Level] ?? ROUND1_PRESETS.LEVEL_1;
    // Strip exact rupee profit from deals so players calculate percentages themselves
    const playerConfig = {
      ...config,
      deals: config.deals.map(({ profit: _hiddenProfit, ...rest }) => rest),
    };

    const maskedSubmission =
      submission && !submission.settled
        ? { ...submission, dealsProfit: 0, bonusProfit: 0, totalProfit: 0 }
        : submission;

    return {
      config: playerConfig,
      submission: maskedSubmission,
      round1Settled: room.round1Settled,
    };
  });

  app.post<{ Params: { code: string } }>(
    '/api/rooms/:code/round1/submit',
    async (request, reply) => {
      const validation = validateRound1Submit(request.body);
      if (!validation.ok) {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: validation.message,
        });
      }

      try {
        const roomCode = normalizeRoomCode(request.params.code);
        const { submission, round1SubmittedCount } = await store.submitRound1(
          roomCode,
          validation.data.clientSessionId,
          validation.data.assignments
        );

        void postInternalBridge(
          ADMIN_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/notify',
          {
            roomCode,
            progress: { round1SubmittedCount },
          }
        );

        // Hide exact calculated ₹ profit until Organiser settles Round 1
        return {
          submission: submission.settled
            ? submission
            : { ...submission, dealsProfit: 0, bonusProfit: 0, totalProfit: 0 },
        };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  // ---------------- Round 2 Player Endpoints ----------------

  app.get<{
    Params: { code: string };
    Querystring: { clientSessionId?: string };
  }>('/api/rooms/:code/round2', async (request, reply) => {
    const roomCode = normalizeRoomCode(request.params.code);
    const clientSessionId = (request.query.clientSessionId ?? '').trim();

    if (!roomCode || !clientSessionId) {
      return reply
        .status(400)
        .send({ message: 'Missing roomCode or clientSessionId.' });
    }

    const [room, team] = await Promise.all([
      store.getRoom(roomCode),
      store.getTeamBySession(roomCode, clientSessionId),
    ]);

    if (!room || !team) {
      return reply.status(404).send({ message: 'Room or team not found.' });
    }

    const submission = await store.getRound2Submission(room.code, team.id);
    return {
      submission,
      round2Settled: room.round2Settled,
      outcome: room.round2Outcome,
    };
  });

  app.post<{ Params: { code: string } }>(
    '/api/rooms/:code/round2/submit',
    async (request, reply) => {
      const validation = validateRound2Submit(request.body);
      if (!validation.ok) {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: validation.message,
        });
      }

      try {
        const roomCode = normalizeRoomCode(request.params.code);
        const { submission, round2SubmittedCount } = await store.submitRound2(
          roomCode,
          validation.data.clientSessionId,
          validation.data.optionId
        );

        void postInternalBridge(
          ADMIN_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/notify',
          {
            roomCode,
            progress: { round2SubmittedCount },
          }
        );

        return { submission };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  app.post<{ Params: { code: string } }>(
    '/api/rooms/:code/round2/play',
    async (request, reply) => {
      const validation = validateRound2Play(request.body);
      if (!validation.ok) {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: validation.message,
        });
      }

      try {
        const roomCode = normalizeRoomCode(request.params.code);
        const { submission, team } = await store.playRound2(
          roomCode,
          validation.data.clientSessionId,
          validation.data.pickedSlot
        );

        standingsCache.delete(roomCode);
        io.to(`team:${team.id}`).emit('team:sync', team);
        io.to(`team:${team.id}`).emit('round2:settled', submission);
        void postInternalBridge(
          ADMIN_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/notify',
          { roomCode }
        );

        return { submission, team };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  // ---------------- Round 3 Player Endpoints ----------------

  app.get<{
    Params: { code: string };
    Querystring: { clientSessionId?: string };
  }>('/api/rooms/:code/round3', async (request, reply) => {
    const roomCode = normalizeRoomCode(request.params.code);
    const clientSessionId = (request.query.clientSessionId ?? '').trim();

    if (!roomCode || !clientSessionId) {
      return reply
        .status(400)
        .send({ message: 'Missing roomCode or clientSessionId.' });
    }

    const [room, team] = await Promise.all([
      store.getRoom(roomCode),
      store.getTeamBySession(roomCode, clientSessionId),
    ]);

    if (!room || !team) {
      return reply.status(404).send({ message: 'Room or team not found.' });
    }

    const submission = await store.getRound3Submission(room.code, team.id);
    return {
      submission,
      round3Settled: room.round3Settled,
      outcome: room.round3Outcome,
    };
  });

  app.post<{ Params: { code: string } }>(
    '/api/rooms/:code/round3/submit',
    async (request, reply) => {
      const validation = validateRound3Submit(request.body);
      if (!validation.ok) {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: validation.message,
        });
      }

      try {
        const roomCode = normalizeRoomCode(request.params.code);
        const { submission, round3SubmittedCount } = await store.submitRound3(
          roomCode,
          validation.data.clientSessionId,
          validation.data.optionId
        );

        void postInternalBridge(
          ADMIN_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/notify',
          {
            roomCode,
            progress: { round3SubmittedCount },
          }
        );

        return { submission };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  // ---------------- Round 4 Player Endpoints ----------------

  app.get<{
    Params: { code: string };
    Querystring: { clientSessionId?: string };
  }>('/api/rooms/:code/round4', async (request, reply) => {
    const roomCode = normalizeRoomCode(request.params.code);
    const clientSessionId = (request.query.clientSessionId ?? '').trim();

    if (!roomCode || !clientSessionId) {
      return reply
        .status(400)
        .send({ message: 'Missing roomCode or clientSessionId.' });
    }

    const [room, team] = await Promise.all([
      store.getRoom(roomCode),
      store.getTeamBySession(roomCode, clientSessionId),
    ]);

    if (!room || !team) {
      return reply.status(404).send({ message: 'Room or team not found.' });
    }

    const submission = await store.getRound4Submission(room.code, team.id);
    return {
      submission,
      round4Settled: room.round4Settled,
      outcome: room.round4Outcome,
    };
  });

  app.post<{ Params: { code: string } }>(
    '/api/rooms/:code/round4/submit',
    async (request, reply) => {
      const validation = validateRound4Submit(request.body);
      if (!validation.ok) {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: validation.message,
        });
      }

      try {
        const roomCode = normalizeRoomCode(request.params.code);
        const { submission, round4SubmittedCount } = await store.submitRound4(
          roomCode,
          validation.data.clientSessionId,
          validation.data.allocation,
          validation.data.insurancePlan
        );

        void postInternalBridge(
          ADMIN_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/notify',
          {
            roomCode,
            progress: { round4SubmittedCount },
          }
        );

        return { submission };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  // ---------------- Per-Round Standings, Bonus & Final Leaderboard Player Endpoints ----------------

  app.get<{
    Params: { code: string };
    Querystring: { clientSessionId?: string };
  }>('/api/rooms/:code/standings', async (request, reply) => {
    const roomCode = normalizeRoomCode(request.params.code);
    const clientSessionId = (request.query.clientSessionId ?? '').trim();

    if (!roomCode || !clientSessionId) {
      return reply
        .status(400)
        .send({ message: 'Missing roomCode or clientSessionId.' });
    }

    const [room, team] = await Promise.all([
      store.getRoom(roomCode),
      store.getTeamBySession(roomCode, clientSessionId),
    ]);

    if (!room || !team) {
      return reply.status(404).send({ message: 'Room or team not found.' });
    }

    const standings = await getCachedStandings(room.code);

    return {
      totalTeams: standings.totalTeams,
      top5: standings.top5,
      myEntry: standings.byTeamId.get(team.id) ?? null,
    };
  });

  app.get<{
    Params: { code: string };
    Querystring: { clientSessionId?: string };
  }>('/api/rooms/:code/bonus', async (request, reply) => {
    const roomCode = normalizeRoomCode(request.params.code);
    const clientSessionId = (request.query.clientSessionId ?? '').trim();

    if (!roomCode || !clientSessionId) {
      return reply
        .status(400)
        .send({ message: 'Missing roomCode or clientSessionId.' });
    }

    const team = await store.getTeamBySession(roomCode, clientSessionId);
    if (!team) {
      return reply.status(404).send({ message: 'Team session not found.' });
    }

    const ledger = await store.getTeamLedger(roomCode, team.id);
    const bonusEntries = ledger.filter((e) => e.entryType === 'BONUS_CHALLENGE');

    return {
      presets: BONUS_CHALLENGE_PRESETS,
      bonusEntries,
    };
  });

  app.get<{
    Params: { code: string };
    Querystring: { clientSessionId?: string };
  }>('/api/rooms/:code/bonus1', async (request, reply) => {
    const roomCode = normalizeRoomCode(request.params.code);
    const clientSessionId = (request.query.clientSessionId ?? '').trim();

    if (!roomCode || !clientSessionId) {
      return reply
        .status(400)
        .send({ message: 'Missing roomCode or clientSessionId.' });
    }

    const team = await store.getTeamBySession(roomCode, clientSessionId);
    if (!team) {
      return reply.status(404).send({ message: 'Team session not found.' });
    }

    const play = await store.getBonus1Play(roomCode, team.id);
    return {
      play: sanitizeBonus1Play(play),
      entryFee: BONUS1_ENTRY_FEE,
      payout: BONUS1_PAYOUT,
    };
  });

  app.post<{ Params: { code: string } }>(
    '/api/rooms/:code/bonus1/enter',
    async (request, reply) => {
      const validation = validateBonus1Enter(request.body);
      if (!validation.ok) {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: validation.message,
        });
      }

      try {
        const roomCode = normalizeRoomCode(request.params.code);
        const { play, team } = await store.enterBonus1(
          roomCode,
          validation.data.clientSessionId,
          validation.data.action
        );

        if (validation.data.action === 'PARTICIPATE') {
          standingsCache.delete(roomCode);
          io.to(`team:${team.id}`).emit('team:sync', team);
          void postInternalBridge(
            ADMIN_INTERNAL_URL,
            INTERNAL_SYNC_SECRET,
            '/internal/notify',
            { roomCode }
          );
        }

        return {
          play: sanitizeBonus1Play(play),
          team,
        };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  app.post<{ Params: { code: string } }>(
    '/api/rooms/:code/bonus1/roll',
    async (request, reply) => {
      const validation = validateBonus1Roll(request.body);
      if (!validation.ok) {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: validation.message,
        });
      }

      try {
        const roomCode = normalizeRoomCode(request.params.code);
        const { play, team } = await store.rollBonus1(
          roomCode,
          validation.data.clientSessionId
        );

        if (play.completed) {
          standingsCache.delete(roomCode);
          io.to(`team:${team.id}`).emit('team:sync', team);
          io.to(`team:${team.id}`).emit('bonus:awarded', {
            teamId: team.id,
            amount: play.payout,
            label: play.isWinner
              ? 'Bonus 1 Win — Triple Dice Jackpot'
              : 'Bonus 1 Complete',
          });
          void postInternalBridge(
            ADMIN_INTERNAL_URL,
            INTERNAL_SYNC_SECRET,
            '/internal/notify',
            { roomCode }
          );
        }

        return {
          play: sanitizeBonus1Play(play),
          team,
        };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  app.get<{
    Params: { code: string };
    Querystring: { clientSessionId?: string };
  }>('/api/rooms/:code/final-bonus', async (request, reply) => {
    const roomCode = normalizeRoomCode(request.params.code);
    const clientSessionId = (request.query.clientSessionId ?? '').trim();

    if (!roomCode || !clientSessionId) {
      return reply
        .status(400)
        .send({ message: 'Missing roomCode or clientSessionId.' });
    }

    const team = await store.getTeamBySession(roomCode, clientSessionId);
    if (!team) {
      return reply.status(404).send({ message: 'Team session not found.' });
    }

    const play = await store.getFinalBonusPlay(roomCode, team.id);
    return {
      play: sanitizeFinalBonusPlay(play),
      durationSeconds: FINAL_BONUS_DURATION_SECONDS,
      rewardPerCorrect: FINAL_BONUS_REWARD_PER_CORRECT,
    };
  });

  app.post<{ Params: { code: string } }>(
    '/api/rooms/:code/final-bonus/start',
    async (request, reply) => {
      const validation = validateFinalBonusStart(request.body);
      if (!validation.ok) {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: validation.message,
        });
      }

      try {
        const roomCode = normalizeRoomCode(request.params.code);
        const { play, team } = await store.startFinalBonus(
          roomCode,
          validation.data.clientSessionId
        );

        void postInternalBridge(
          ADMIN_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/notify',
          { roomCode }
        );

        return {
          play: sanitizeFinalBonusPlay(play),
          team,
        };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  app.post<{ Params: { code: string } }>(
    '/api/rooms/:code/final-bonus/finish',
    async (request, reply) => {
      const validation = validateFinalBonusFinish(request.body);
      if (!validation.ok) {
        return reply.status(400).send({
          code: 'VALIDATION_ERROR',
          message: validation.message,
        });
      }

      try {
        const roomCode = normalizeRoomCode(request.params.code);
        const { play, team } = await store.finishFinalBonus(
          roomCode,
          validation.data.clientSessionId,
          validation.data.responses
        );

        standingsCache.delete(roomCode);
        io.to(`team:${team.id}`).emit('team:sync', team);
        io.to(`team:${team.id}`).emit('bonus:awarded', {
          teamId: team.id,
          amount: play.reward,
          label: `Final Bonus Fast Fingers (${play.correctCount} correct × ₹${FINAL_BONUS_REWARD_PER_CORRECT})`,
        });
        void postInternalBridge(
          ADMIN_INTERNAL_URL,
          INTERNAL_SYNC_SECRET,
          '/internal/notify',
          { roomCode }
        );

        return {
          play: sanitizeFinalBonusPlay(play),
          team,
        };
      } catch (error) {
        return handleRouteError(error, request, reply);
      }
    }
  );

  app.get<{
    Params: { code: string };
    Querystring: { clientSessionId?: string };
  }>('/api/rooms/:code/final', async (request, reply) => {
    const roomCode = normalizeRoomCode(request.params.code);
    const clientSessionId = (request.query.clientSessionId ?? '').trim();

    if (!roomCode || !clientSessionId) {
      return reply
        .status(400)
        .send({ message: 'Missing roomCode or clientSessionId.' });
    }

    const [room, team] = await Promise.all([
      store.getRoom(roomCode),
      store.getTeamBySession(roomCode, clientSessionId),
    ]);

    if (!room || !team) {
      return reply.status(404).send({ message: 'Room or team not found.' });
    }

    const [allRanked, ledger] = await Promise.all([
      store.getLeaderboard(room.code),
      store.getTeamLedger(room.code, team.id),
    ]);

    const myEntry = allRanked.find((e) => e.teamId === team.id) ?? null;

    return {
      finalized: room.finalized,
      totalTeams: allRanked.length,
      topLeaderboard: allRanked.slice(0, 10),
      myEntry,
      ledger,
    };
  });

  const shutdown = async () => {
    io.close();
    await app.close();
    await store.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ port: PORT, host: HOST });
  app.log.info(
    `Quant Casino PLAYER server running on http://${HOST}:${PORT} (db=${store.driver})`
  );
}

startPlayerServer().catch((error) => {
  console.error('Fatal player server error:', error);
  process.exit(1);
});
