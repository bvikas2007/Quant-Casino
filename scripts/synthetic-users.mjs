import { randomUUID } from 'node:crypto';
import { io } from 'socket.io-client';

const args = process.argv.slice(2);

function getArg(name, fallback) {
  const idx = args.indexOf(name);
  if (idx !== -1 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return fallback;
}

function hasFlag(name) {
  return args.includes(name);
}

if (hasFlag('--help') || hasFlag('-h')) {
  console.log(`
Quant Casino Synthetic Users Load Tester

Usage:
  node scripts/synthetic-users.mjs [options]

Options:
  --teams <n>         Number of synthetic teams to spawn (default: 55)
  --room <code>       Room code to join (default: QUANT26)
  --auto              Auto-pilot mode: drives all stages & settlements via Admin API
  --reset             Reset the room before joining bots (requires Admin PIN)
  --create            Create/open the room via Admin API if it does not exist
  --jitter <ms>       Max random delay (ms) per bot per action (default: 1500; 0 = spike)
  --player-url <url>  Player server base URL (default: http://127.0.0.1:3001)
  --admin-url <url>   Admin server base URL (default: http://127.0.0.1:3002)
  --pin <pin>         Organiser PIN for --auto / --reset / --create (default: ADMIN2026)
  --help, -h          Show this help message
`);
  process.exit(0);
}

const TEAM_COUNT = Math.max(1, Number.parseInt(getArg('--teams', '55'), 10) || 55);
const ROOM_CODE = getArg('--room', 'QUANT26').trim().toUpperCase();
const AUTO_MODE = hasFlag('--auto');
const RESET_ROOM = hasFlag('--reset');
const CREATE_ROOM = hasFlag('--create') || AUTO_MODE;
const MAX_JITTER_MS = Math.max(0, Number.parseInt(getArg('--jitter', '1500'), 10) || 0);
const PLAYER_URL = getArg('--player-url', 'http://127.0.0.1:3001').replace(/\/$/, '');
const ADMIN_URL = getArg('--admin-url', 'http://127.0.0.1:3002').replace(/\/$/, '');
const ORGANISER_PIN = getArg('--pin', 'ADMIN2026');

const PRODUCTS = [
  'NONE',
  'INCOME_BOOSTER',
  'CRASH_INSURANCE',
  'BANKRUPTCY_RESCUE',
  'FIXED_DEPOSIT',
];
const ROUND2_OPTIONS = ['OPTION_A', 'OPTION_B', 'OPTION_C', 'SKIP'];
const ROUND3_OPTIONS = ['NO_LOAN', 'SMALL', 'MEDIUM', 'LARGE'];
const ROUND4_PLANS = ['NONE', 'HALF_SHIELD', 'CRASH_SHIELD'];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick = (arr) => arr[randInt(0, arr.length - 1)];

// Latency & error metrics per endpoint group
const metrics = new Map();

function recordMetric(label, ms, ok, errorMsg) {
  let entry = metrics.get(label);
  if (!entry) {
    entry = { count: 0, errors: 0, latencies: [], sampleErrors: [] };
    metrics.set(label, entry);
  }
  entry.count += 1;
  entry.latencies.push(ms);
  if (!ok) {
    entry.errors += 1;
    if (entry.sampleErrors.length < 5 && errorMsg) {
      entry.sampleErrors.push(errorMsg);
    }
  }
}

async function apiRequest(label, url, options = {}) {
  const started = performance.now();
  let recorded = false;
  try {
    const res = await fetch(url, options);
    const elapsed = performance.now() - started;
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      const msg = `${res.status} ${data.code ?? ''} ${data.message ?? text}`.trim();
      recordMetric(label, elapsed, false, msg);
      recorded = true;
      throw new Error(msg);
    }
    recordMetric(label, elapsed, true);
    recorded = true;
    return data;
  } catch (err) {
    if (!recorded) {
      const elapsed = performance.now() - started;
      recordMetric(label, elapsed, false, err.message);
    }
    throw err;
  }
}

function adminFetch(path, method = 'POST', body = undefined) {
  const headers = { 'x-organiser-pin': ORGANISER_PIN };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  return apiRequest(`ADMIN ${path}`, `${ADMIN_URL}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

function solvePrompt(prompt) {
  const cleaned = prompt.trim();
  let match = cleaned.match(/^(\d+)\s*\+\s*(\d+)$/);
  if (match) return Number(match[1]) + Number(match[2]);
  match = cleaned.match(/^(\d+)\s*[−-]\s*(\d+)$/);
  if (match) return Number(match[1]) - Number(match[2]);
  match = cleaned.match(/^(\d+)\s*[×*]\s*(\d+)$/);
  if (match) return Number(match[1]) * Number(match[2]);
  match = cleaned.match(/^(\d+)\s*[÷/]\s*(\d+)$/);
  if (match) return Math.round(Number(match[1]) / Number(match[2]));
  return 0;
}

function buildRound1Assignments(config) {
  const budget = config.wallets?.[0]?.budget ?? 50_000;
  const deals = [...(config.deals ?? [])];
  // Shuffle deals for varied bot portfolios
  for (let i = deals.length - 1; i > 0; i -= 1) {
    const j = randInt(0, i);
    [deals[i], deals[j]] = [deals[j], deals[i]];
  }
  let remaining = budget;
  const assignments = [];
  for (const deal of deals) {
    if (deal.cost <= remaining) {
      assignments.push({ dealId: deal.id, walletId: 'W1' });
      remaining -= deal.cost;
    }
  }
  if (assignments.length === 0 && deals.length > 0) {
    const cheapest = [...deals].sort((a, b) => a.cost - b.cost)[0];
    if (cheapest && cheapest.cost <= budget) {
      assignments.push({ dealId: cheapest.id, walletId: 'W1' });
    }
  }
  return assignments;
}

function buildRound4Allocation(cash) {
  if (cash <= 0) {
    return { stable: 0, growth: 0, highRisk: 0, cash: 0 };
  }
  // Pick random weights and ensure exact integer sum === cash
  const w1 = randInt(1, 5);
  const w2 = randInt(1, 5);
  const w3 = randInt(0, 4);
  const w4 = randInt(0, 3);
  const totalW = w1 + w2 + w3 + w4;
  const stable = Math.floor((cash * w1) / totalW);
  const growth = Math.floor((cash * w2) / totalW);
  const highRisk = Math.floor((cash * w3) / totalW);
  const remainderCash = cash - (stable + growth + highRisk);
  return {
    stable,
    growth,
    highRisk,
    cash: remainderCash,
  };
}

class SyntheticBot {
  constructor(index, runTag) {
    this.index = index;
    this.teamName = `Synth-${runTag}-${String(index).padStart(3, '0')}`;
    this.clientSessionId = `synth-${runTag}-${index}-${randomUUID().slice(0, 8)}`;
    this.players = [`Bot${index}A`, `Bot${index}B`];
    this.team = null;
    this.socket = null;
    this.doneKeys = new Set();
    this.inFlight = new Set();
  }

  async join() {
    const res = await apiRequest('POST /join', `${PLAYER_URL}/api/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomCode: ROOM_CODE,
        teamName: this.teamName,
        players: this.players,
        clientSessionId: this.clientSessionId,
      }),
    });
    this.team = res.team;
    return res.room;
  }

  connectSocket(onRoomState) {
    return new Promise((resolve, reject) => {
      const socket = io(PLAYER_URL, {
        auth: {
          roomCode: ROOM_CODE,
          clientSessionId: this.clientSessionId,
        },
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionDelay: 500,
        reconnectionDelayMax: 3000,
      });

      const timer = setTimeout(() => {
        reject(new Error(`Socket connect timeout for ${this.teamName}`));
      }, 30_000);

      socket.once('connect', () => {
        clearTimeout(timer);
        resolve(socket);
      });

      socket.once('connect_error', (err) => {
        clearTimeout(timer);
        reject(err);
      });

      socket.on('team:sync', (team) => {
        this.team = team;
      });

      socket.on('room:state', (room) => {
        onRoomState(room, this);
      });

      socket.on('session:invalid', (payload) => {
        console.warn(`[${this.teamName}] session:invalid -> ${payload?.reason}`);
      });

      this.socket = socket;
    });
  }

  async refreshSession() {
    const params = new URLSearchParams({ clientSessionId: this.clientSessionId });
    const data = await apiRequest(
      'GET /session',
      `${PLAYER_URL}/api/rooms/${encodeURIComponent(ROOM_CODE)}/session?${params.toString()}`
    );
    if (data.team) {
      this.team = data.team;
    }
    return data;
  }

  async runOnce(key, fn) {
    if (this.doneKeys.has(key) || this.inFlight.has(key)) {
      return;
    }
    this.inFlight.add(key);
    try {
      if (MAX_JITTER_MS > 0) {
        await sleep(randInt(50, MAX_JITTER_MS));
      }
      await fn();
      this.doneKeys.add(key);
    } catch (err) {
      console.error(`[${this.teamName}] ${key} failed: ${err.message}`);
    } finally {
      this.inFlight.delete(key);
    }
  }

  async handleRoomState(room) {
    if (!room) return;

    switch (room.stage) {
      case 'PRODUCT_MARKET': {
        await this.runOnce('PRODUCT_MARKET', async () => {
          const productType = pick(PRODUCTS);
          const data = await apiRequest(
            'POST /product-market',
            `${PLAYER_URL}/api/rooms/${encodeURIComponent(ROOM_CODE)}/product-market`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                clientSessionId: this.clientSessionId,
                productType,
              }),
            }
          );
          this.team = data.team;
        });
        break;
      }

      case 'ROUND_1': {
        if (!room.round1Settled) {
          await this.runOnce('ROUND_1_SUBMIT', async () => {
            const params = new URLSearchParams({ clientSessionId: this.clientSessionId });
            const state = await apiRequest(
              'GET /round1',
              `${PLAYER_URL}/api/rooms/${encodeURIComponent(ROOM_CODE)}/round1?${params.toString()}`
            );
            if (!state.submission) {
              const assignments = buildRound1Assignments(state.config);
              await apiRequest(
                'POST /round1/submit',
                `${PLAYER_URL}/api/rooms/${encodeURIComponent(ROOM_CODE)}/round1/submit`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    clientSessionId: this.clientSessionId,
                    assignments,
                  }),
                }
              );
            }
          });
        } else {
          await this.runOnce('ROUND_1_STANDINGS', () => this.fetchStandings());
        }
        break;
      }

      case 'BONUS_1': {
        await this.runOnce('BONUS_1', async () => {
          await this.refreshSession();
          const cash = this.team?.cash ?? 0;
          const action =
            cash >= 1_000 && Math.random() < 0.8 ? 'PARTICIPATE' : 'WALK_AWAY';
          const enterRes = await apiRequest(
            'POST /bonus1/enter',
            `${PLAYER_URL}/api/rooms/${encodeURIComponent(ROOM_CODE)}/bonus1/enter`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                clientSessionId: this.clientSessionId,
                action,
              }),
            }
          );
          this.team = enterRes.team;
          if (action === 'PARTICIPATE') {
            for (let roll = 0; roll < 3; roll += 1) {
              await sleep(randInt(40, 180));
              const rollRes = await apiRequest(
                'POST /bonus1/roll',
                `${PLAYER_URL}/api/rooms/${encodeURIComponent(ROOM_CODE)}/bonus1/roll`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    clientSessionId: this.clientSessionId,
                  }),
                }
              );
              this.team = rollRes.team;
            }
          }
        });
        break;
      }

      case 'ROUND_2': {
        if (!room.round2Settled) {
          await this.runOnce('ROUND_2_PLAY', async () => {
            await this.refreshSession();
            const cash = this.team?.cash ?? 0;
            const optionId =
              cash < 5_000
                ? 'SKIP'
                : Math.random() < 0.9
                  ? pick(['OPTION_A', 'OPTION_B', 'OPTION_C'])
                  : 'SKIP';

            await apiRequest(
              'POST /round2/submit',
              `${PLAYER_URL}/api/rooms/${encodeURIComponent(ROOM_CODE)}/round2/submit`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  clientSessionId: this.clientSessionId,
                  optionId,
                }),
              }
            );

            if (optionId !== 'SKIP') {
              await sleep(randInt(40, 200));
              const playBody =
                optionId === 'OPTION_C'
                  ? { clientSessionId: this.clientSessionId, pickedSlot: randInt(0, 3) }
                  : { clientSessionId: this.clientSessionId };
              const playRes = await apiRequest(
                'POST /round2/play',
                `${PLAYER_URL}/api/rooms/${encodeURIComponent(ROOM_CODE)}/round2/play`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(playBody),
                }
              );
              this.team = playRes.team;
            }
          });
        } else {
          await this.runOnce('ROUND_2_STANDINGS', () => this.fetchStandings());
        }
        break;
      }

      case 'ROUND_3': {
        if (!room.round3Settled) {
          await this.runOnce('ROUND_3_SUBMIT', async () => {
            await this.refreshSession();
            const cash = this.team?.cash ?? 0;
            const optionId = cash < 50_000 ? 'SKIP' : pick(ROUND3_OPTIONS);
            await apiRequest(
              'POST /round3/submit',
              `${PLAYER_URL}/api/rooms/${encodeURIComponent(ROOM_CODE)}/round3/submit`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  clientSessionId: this.clientSessionId,
                  optionId,
                }),
              }
            );
          });
        } else {
          await this.runOnce('ROUND_3_STANDINGS', () => this.fetchStandings());
        }
        break;
      }

      case 'ROUND_4': {
        if (!room.round4Settled) {
          await this.runOnce('ROUND_4_SUBMIT', async () => {
            await this.refreshSession();
            const cash = this.team?.cash ?? 0;
            const allocation = buildRound4Allocation(cash);
            const insurancePlan = pick(ROUND4_PLANS);
            await apiRequest(
              'POST /round4/submit',
              `${PLAYER_URL}/api/rooms/${encodeURIComponent(ROOM_CODE)}/round4/submit`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  clientSessionId: this.clientSessionId,
                  allocation,
                  insurancePlan,
                }),
              }
            );
          });
        } else {
          await this.runOnce('ROUND_4_STANDINGS', () => this.fetchStandings());
        }
        break;
      }

      case 'FINAL_BONUS': {
        await this.runOnce('FINAL_BONUS', async () => {
          const startRes = await apiRequest(
            'POST /final-bonus/start',
            `${PLAYER_URL}/api/rooms/${encodeURIComponent(ROOM_CODE)}/final-bonus/start`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                clientSessionId: this.clientSessionId,
              }),
            }
          );
          const questions = startRes.play?.questions ?? [];
          const attemptCount = Math.min(questions.length, randInt(12, 35));
          const responses = questions.slice(0, attemptCount).map((q) => ({
            idx: q.idx,
            answer:
              Math.random() < 0.9 ? solvePrompt(q.prompt) : solvePrompt(q.prompt) + 1,
          }));
          await sleep(randInt(100, 500));
          const finishRes = await apiRequest(
            'POST /final-bonus/finish',
            `${PLAYER_URL}/api/rooms/${encodeURIComponent(ROOM_CODE)}/final-bonus/finish`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                clientSessionId: this.clientSessionId,
                responses,
              }),
            }
          );
          this.team = finishRes.team;
        });
        break;
      }

      case 'FINISHED': {
        await this.runOnce('FINAL', async () => {
          const params = new URLSearchParams({ clientSessionId: this.clientSessionId });
          await apiRequest(
            'GET /final',
            `${PLAYER_URL}/api/rooms/${encodeURIComponent(ROOM_CODE)}/final?${params.toString()}`
          );
        });
        break;
      }

      default:
        break;
    }
  }

  async fetchStandings() {
    const params = new URLSearchParams({ clientSessionId: this.clientSessionId });
    return apiRequest(
      'GET /standings',
      `${PLAYER_URL}/api/rooms/${encodeURIComponent(ROOM_CODE)}/standings?${params.toString()}`
    );
  }

  disconnect() {
    this.socket?.disconnect();
  }
}

function printReport() {
  console.log('\n=== Synthetic Load Test Report ===');
  const rows = [];
  for (const [label, entry] of metrics.entries()) {
    const sorted = [...entry.latencies].sort((a, b) => a - b);
    const p50 = sorted[Math.floor(sorted.length * 0.5)] ?? 0;
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    const max = sorted[sorted.length - 1] ?? 0;
    rows.push({
      Endpoint: label,
      Calls: entry.count,
      Errors: entry.errors,
      'p50 (ms)': Math.round(p50),
      'p95 (ms)': Math.round(p95),
      'max (ms)': Math.round(max),
    });
  }
  console.table(rows);

  for (const [label, entry] of metrics.entries()) {
    if (entry.sampleErrors.length > 0) {
      console.log(`Sample errors for ${label}:`, entry.sampleErrors);
    }
  }
}

async function waitForAllBots(bots, key) {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    const completed = bots.filter((b) => b.doneKeys.has(key)).length;
    if (completed === bots.length) return;
    await sleep(250);
  }
  const doneCount = bots.filter((b) => b.doneKeys.has(key)).length;
  console.warn(`Timeout waiting for "${key}": ${doneCount}/${bots.length} completed.`);
}

async function runAutoPilot(bots) {
  const encodedRoom = encodeURIComponent(ROOM_CODE);

  console.log('\n[AUTO] Moving to PRODUCT_MARKET...');
  await adminFetch(`/api/organiser/rooms/${encodedRoom}/stage`, 'POST', {
    stage: 'PRODUCT_MARKET',
  });
  await waitForAllBots(bots, 'PRODUCT_MARKET');

  console.log('[AUTO] Moving to ROUND_1...');
  await adminFetch(`/api/organiser/rooms/${encodedRoom}/stage`, 'POST', {
    stage: 'ROUND_1',
  });
  await waitForAllBots(bots, 'ROUND_1_SUBMIT');
  console.log('[AUTO] Settling ROUND_1...');
  await adminFetch(`/api/organiser/rooms/${encodedRoom}/round1/settle`, 'POST');
  await waitForAllBots(bots, 'ROUND_1_STANDINGS');

  console.log('[AUTO] Moving to BONUS_1...');
  await adminFetch(`/api/organiser/rooms/${encodedRoom}/stage`, 'POST', {
    stage: 'BONUS_1',
  });
  await waitForAllBots(bots, 'BONUS_1');

  console.log('[AUTO] Moving to ROUND_2...');
  await adminFetch(`/api/organiser/rooms/${encodedRoom}/stage`, 'POST', {
    stage: 'ROUND_2',
  });
  await waitForAllBots(bots, 'ROUND_2_PLAY');
  console.log('[AUTO] Settling ROUND_2...');
  await adminFetch(`/api/organiser/rooms/${encodedRoom}/round2/settle`, 'POST', {});
  await waitForAllBots(bots, 'ROUND_2_STANDINGS');

  console.log('[AUTO] Moving to ROUND_3...');
  await adminFetch(`/api/organiser/rooms/${encodedRoom}/stage`, 'POST', {
    stage: 'ROUND_3',
  });
  await waitForAllBots(bots, 'ROUND_3_SUBMIT');
  console.log('[AUTO] Settling ROUND_3 (BOOM)...');
  await adminFetch(`/api/organiser/rooms/${encodedRoom}/round3/settle`, 'POST', {
    outcome: 'BOOM',
  });
  await waitForAllBots(bots, 'ROUND_3_STANDINGS');

  console.log('[AUTO] Moving to ROUND_4...');
  await adminFetch(`/api/organiser/rooms/${encodedRoom}/stage`, 'POST', {
    stage: 'ROUND_4',
  });
  await waitForAllBots(bots, 'ROUND_4_SUBMIT');
  console.log('[AUTO] Settling ROUND_4 (SMALL_DIP)...');
  await adminFetch(`/api/organiser/rooms/${encodedRoom}/round4/settle`, 'POST', {
    market: 'SMALL_DIP',
  });
  await waitForAllBots(bots, 'ROUND_4_STANDINGS');

  console.log('[AUTO] Moving to FINAL_BONUS...');
  await adminFetch(`/api/organiser/rooms/${encodedRoom}/stage`, 'POST', {
    stage: 'FINAL_BONUS',
  });
  await waitForAllBots(bots, 'FINAL_BONUS');

  console.log('[AUTO] Finalizing room...');
  const finalRes = await adminFetch(
    `/api/organiser/rooms/${encodedRoom}/finalize`,
    'POST'
  );
  await waitForAllBots(bots, 'FINAL');

  console.log(
    `[AUTO] Finalized! Leaderboard entries: ${finalRes.leaderboard?.length ?? 0}`
  );
  if (finalRes.leaderboard?.length > 0) {
    console.log('Top 5 Leaderboard:');
    console.table(
      finalRes.leaderboard.slice(0, 5).map((e) => ({
        Rank: e.rank,
        Code: e.teamCode,
        Team: e.teamName,
        Cash: e.availableCash,
        FD: e.fdMaturityValue,
        Debt: e.outstandingDebt,
        NetWorth: e.finalNetWorth,
      }))
    );
  }
}

async function main() {
  console.log(
    `Starting synthetic load test: teams=${TEAM_COUNT}, room=${ROOM_CODE}, mode=${AUTO_MODE ? 'auto' : 'interactive'}, jitter=${MAX_JITTER_MS}ms`
  );

  // Quick health check
  await apiRequest('HEALTH player', `${PLAYER_URL}/api/health`);
  if (CREATE_ROOM || RESET_ROOM) {
    await apiRequest('HEALTH admin', `${ADMIN_URL}/api/organiser/health`);
  }

  if (CREATE_ROOM) {
    await adminFetch('/api/organiser/rooms', 'POST', { code: ROOM_CODE });
    console.log(`Room ${ROOM_CODE} ready.`);
  }

  if (RESET_ROOM) {
    const resetRes = await adminFetch(
      `/api/organiser/rooms/${encodeURIComponent(ROOM_CODE)}/reset`,
      'POST'
    );
    console.log(`Reset room ${ROOM_CODE} (cleared ${resetRes.clearedCount} teams).`);
  }

  const runTag = Math.random().toString(36).slice(2, 6).toUpperCase();
  const bots = Array.from({ length: TEAM_COUNT }, (_, i) => new SyntheticBot(i + 1, runTag));

  let latestRoom = null;
  const triggerBotsForRoom = (room) => {
    latestRoom = room;
    for (const bot of bots) {
      void bot.handleRoomState(room);
    }
  };

  console.log(`Joining ${TEAM_COUNT} teams concurrently...`);
  const joinResults = await Promise.allSettled(bots.map((b) => b.join()));
  const joinedBots = bots.filter((_, i) => joinResults[i].status === 'fulfilled');
  const failedJoins = joinResults.filter((r) => r.status === 'rejected');
  console.log(
    `Joined ${joinedBots.length}/${TEAM_COUNT} teams.` +
      (failedJoins.length ? ` (${failedJoins.length} failed)` : '')
  );

  if (joinedBots.length === 0) {
    printReport();
    process.exit(1);
  }

  console.log(`Connecting ${joinedBots.length} Socket.IO clients...`);
  const sockResults = await Promise.allSettled(
    joinedBots.map((b) => b.connectSocket((room, bot) => void bot.handleRoomState(room)))
  );
  const connectedCount = sockResults.filter((r) => r.status === 'fulfilled').length;
  console.log(`Connected ${connectedCount}/${joinedBots.length} sockets.`);

  const cleanup = () => {
    for (const bot of joinedBots) {
      bot.disconnect();
    }
    printReport();
  };

  process.on('SIGINT', () => {
    console.log('\nStopping synthetic users...');
    cleanup();
    process.exit(0);
  });

  if (AUTO_MODE) {
    try {
      await runAutoPilot(joinedBots);
    } finally {
      cleanup();
    }
    process.exit(0);
  } else {
    console.log(`
Interactive mode active!
- Open the Organiser Panel in your browser for room "${ROOM_CODE}" (PIN: ${ORGANISER_PIN}).
- Advance stages & settle rounds as usual; all ${connectedCount} bots will submit automatically.
- Press Ctrl+C when finished to disconnect bots and print the latency/error report.
`);
    if (latestRoom) {
      triggerBotsForRoom(latestRoom);
    }
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  printReport();
  process.exit(1);
});
