import { isValidProductType, type ProductType } from './products.js';
import {
  isValidRound1Level,
  type DealAssignment,
  type Round1LevelId,
  type WalletId,
} from './round1Presets.js';
import {
  isValidRound2Option,
  isValidRound2Outcome,
  type Round2Option,
  type Round2Outcome,
} from './round2Rules.js';
import {
  isValidRound3Option,
  isValidRound3Outcome,
  type Round3LoanOption,
  type Round3MarketOutcome,
} from './round3Rules.js';
import {
  isValidRound4Market,
  isValidRound4Plan,
  type Round4Allocation,
  type Round4InsurancePlan,
  type Round4MarketCondition,
} from './round4Rules.js';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  STAGE_ORDER,
  normalizeRoomCode,
  type JoinTeamInput,
  type RoomStage,
} from './types.js';

export type ValidationOutcome<T> =
  | { ok: true; data: T }
  | { ok: false; message: string };

export function validateJoinRequest(
  body: unknown
): ValidationOutcome<JoinTeamInput> {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Invalid JSON request body.' };
  }

  const record = body as Record<string, unknown>;
  const rawRoomCode = typeof record.roomCode === 'string' ? record.roomCode : '';
  const rawTeamName = typeof record.teamName === 'string' ? record.teamName : '';
  const rawSessionId =
    typeof record.clientSessionId === 'string' ? record.clientSessionId : '';
  const rawPlayers = Array.isArray(record.players) ? record.players : [];

  const roomCode = normalizeRoomCode(rawRoomCode);
  if (roomCode.length < 4 || roomCode.length > 10) {
    return { ok: false, message: 'Room code must be 4 to 10 characters.' };
  }

  const teamName = rawTeamName.trim().replace(/\s+/g, ' ');
  if (teamName.length < 2 || teamName.length > 32) {
    return { ok: false, message: 'Team name must be 2 to 32 characters.' };
  }

  const clientSessionId = rawSessionId.trim();
  if (clientSessionId.length < 8 || clientSessionId.length > 100) {
    return { ok: false, message: 'Invalid device session identifier.' };
  }

  if (rawPlayers.length < MIN_PLAYERS || rawPlayers.length > MAX_PLAYERS) {
    return {
      ok: false,
      message: `Team must have between ${MIN_PLAYERS} and ${MAX_PLAYERS} players.`,
    };
  }

  const players: string[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < rawPlayers.length; i += 1) {
    const rawName = rawPlayers[i];
    if (typeof rawName !== 'string') {
      return { ok: false, message: `Player ${i + 1} name must be text.` };
    }

    const cleaned = rawName.trim().replace(/\s+/g, ' ');
    if (cleaned.length < 2 || cleaned.length > 36) {
      return {
        ok: false,
        message: `Player ${i + 1} name must be 2 to 36 characters.`,
      };
    }

    const key = cleaned.toLowerCase();
    if (seen.has(key)) {
      return {
        ok: false,
        message: 'Player names within the same team must be unique.',
      };
    }
    seen.add(key);
    players.push(cleaned);
  }

  return {
    ok: true,
    data: {
      roomCode,
      teamName,
      players,
      clientSessionId,
    },
  };
}

export function validateProductSelection(
  body: unknown
): ValidationOutcome<{ clientSessionId: string; productType: ProductType }> {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Invalid JSON request body.' };
  }

  const record = body as Record<string, unknown>;
  const clientSessionId =
    typeof record.clientSessionId === 'string'
      ? record.clientSessionId.trim()
      : '';

  if (clientSessionId.length < 8 || clientSessionId.length > 100) {
    return { ok: false, message: 'Invalid device session identifier.' };
  }

  if (!isValidProductType(record.productType)) {
    return { ok: false, message: 'Invalid product selection.' };
  }

  return {
    ok: true,
    data: {
      clientSessionId,
      productType: record.productType,
    },
  };
}

export function validateRound1Submit(
  body: unknown
): ValidationOutcome<{ clientSessionId: string; assignments: DealAssignment[] }> {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Invalid JSON request body.' };
  }

  const record = body as Record<string, unknown>;
  const clientSessionId =
    typeof record.clientSessionId === 'string'
      ? record.clientSessionId.trim()
      : '';

  if (clientSessionId.length < 8 || clientSessionId.length > 100) {
    return { ok: false, message: 'Invalid device session identifier.' };
  }

  if (!Array.isArray(record.assignments) || record.assignments.length === 0) {
    return { ok: false, message: 'Select at least one deal before submitting.' };
  }

  if (record.assignments.length > 20) {
    return { ok: false, message: 'Too many deals selected.' };
  }

  const assignments: DealAssignment[] = [];
  for (const item of record.assignments) {
    if (!item || typeof item !== 'object') {
      return { ok: false, message: 'Invalid deal assignment item.' };
    }
    const obj = item as Record<string, unknown>;
    const dealId = typeof obj.dealId === 'string' ? obj.dealId.trim() : '';
    const walletId = obj.walletId;
    if (!dealId || walletId !== 'W1') {
      return { ok: false, message: 'Invalid deal ID or wallet selection.' };
    }
    assignments.push({ dealId, walletId: 'W1' as WalletId });
  }

  return { ok: true, data: { clientSessionId, assignments } };
}

export function validateRound2Submit(
  body: unknown
): ValidationOutcome<{ clientSessionId: string; optionId: Round2Option }> {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Invalid JSON request body.' };
  }

  const record = body as Record<string, unknown>;
  const clientSessionId =
    typeof record.clientSessionId === 'string'
      ? record.clientSessionId.trim()
      : '';

  if (clientSessionId.length < 8 || clientSessionId.length > 100) {
    return { ok: false, message: 'Invalid device session identifier.' };
  }

  if (!isValidRound2Option(record.optionId)) {
    return { ok: false, message: 'Invalid Round 2 bet option.' };
  }

  return {
    ok: true,
    data: {
      clientSessionId,
      optionId: record.optionId,
    },
  };
}

export function validateRound2Play(body: unknown): ValidationOutcome<{
  clientSessionId: string;
  pickedSlot?: number;
}> {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Invalid JSON request body.' };
  }
  const record = body as Record<string, unknown>;
  const clientSessionId =
    typeof record.clientSessionId === 'string'
      ? record.clientSessionId.trim()
      : '';
  if (clientSessionId.length < 8 || clientSessionId.length > 100) {
    return { ok: false, message: 'Invalid device session identifier.' };
  }

  let pickedSlot: number | undefined;
  if (record.pickedSlot !== undefined) {
    if (
      typeof record.pickedSlot !== 'number' ||
      !Number.isInteger(record.pickedSlot) ||
      record.pickedSlot < 0 ||
      record.pickedSlot > 3
    ) {
      return { ok: false, message: 'Card slot must be between 0 and 3.' };
    }
    pickedSlot = record.pickedSlot;
  }

  return { ok: true, data: { clientSessionId, pickedSlot } };
}

export function validateRound2Settle(
  body: unknown
): ValidationOutcome<Round2Outcome | null> {
  if (
    body === undefined ||
    body === null ||
    (typeof body === 'object' && Object.keys(body as object).length === 0)
  ) {
    return { ok: true, data: null };
  }
  if (!isValidRound2Outcome(body)) {
    return {
      ok: false,
      message:
        'Provide valid singleDie (1-6), twoDice ([1-6, 1-6]), and cardColor (RED or BLACK).',
    };
  }
  return { ok: true, data: body };
}

export function validateRound3Submit(
  body: unknown
): ValidationOutcome<{ clientSessionId: string; optionId: Round3LoanOption }> {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Invalid JSON request body.' };
  }

  const record = body as Record<string, unknown>;
  const clientSessionId =
    typeof record.clientSessionId === 'string'
      ? record.clientSessionId.trim()
      : '';

  if (clientSessionId.length < 8 || clientSessionId.length > 100) {
    return { ok: false, message: 'Invalid device session identifier.' };
  }

  if (!isValidRound3Option(record.optionId)) {
    return { ok: false, message: 'Invalid Round 3 loan option.' };
  }

  return {
    ok: true,
    data: {
      clientSessionId,
      optionId: record.optionId,
    },
  };
}

export function validateRound3Settle(
  body: unknown
): ValidationOutcome<{ outcome: Round3MarketOutcome }> {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Invalid JSON request body.' };
  }
  const outcome = (body as Record<string, unknown>).outcome;
  if (!isValidRound3Outcome(outcome)) {
    return { ok: false, message: 'Market outcome must be BOOM or CRASH.' };
  }
  return { ok: true, data: { outcome } };
}

export function validateRound4Submit(body: unknown): ValidationOutcome<{
  clientSessionId: string;
  allocation: Round4Allocation;
  insurancePlan: Round4InsurancePlan;
}> {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Invalid JSON request body.' };
  }

  const record = body as Record<string, unknown>;
  const clientSessionId =
    typeof record.clientSessionId === 'string'
      ? record.clientSessionId.trim()
      : '';

  if (clientSessionId.length < 8 || clientSessionId.length > 100) {
    return { ok: false, message: 'Invalid device session identifier.' };
  }

  if (!isValidRound4Plan(record.insurancePlan)) {
    return { ok: false, message: 'Invalid Round 4 insurance plan.' };
  }

  const rawAlloc = record.allocation;
  if (!rawAlloc || typeof rawAlloc !== 'object') {
    return { ok: false, message: 'Missing portfolio allocation.' };
  }

  const a = rawAlloc as Record<string, unknown>;
  const keys = ['stable', 'growth', 'highRisk', 'cash'] as const;
  for (const k of keys) {
    const val = a[k];
    if (typeof val !== 'number' || !Number.isInteger(val) || val < 0) {
      return {
        ok: false,
        message: `Allocation for ${k} must be a non-negative whole rupee amount.`,
      };
    }
  }

  return {
    ok: true,
    data: {
      clientSessionId,
      allocation: {
        stable: a.stable as number,
        growth: a.growth as number,
        highRisk: a.highRisk as number,
        cash: a.cash as number,
      },
      insurancePlan: record.insurancePlan,
    },
  };
}

export function validateRound4Settle(
  body: unknown
): ValidationOutcome<{ market: Round4MarketCondition }> {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Invalid JSON request body.' };
  }
  const market = (body as Record<string, unknown>).market;
  if (!isValidRound4Market(market)) {
    return {
      ok: false,
      message: 'Market condition must be NORMAL, SMALL_DIP, or HEAVY_CRASH.',
    };
  }
  return { ok: true, data: { market } };
}

export function validateBonusAward(body: unknown): ValidationOutcome<{
  teamId: string;
  amount: number;
  label: string;
}> {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Invalid JSON request body.' };
  }

  const record = body as Record<string, unknown>;
  const teamId = typeof record.teamId === 'string' ? record.teamId.trim() : '';
  const amount = record.amount;
  const label =
    typeof record.label === 'string' ? record.label.trim().slice(0, 80) : '';

  if (!teamId) {
    return { ok: false, message: 'Select a team.' };
  }
  if (
    typeof amount !== 'number' ||
    !Number.isInteger(amount) ||
    amount === 0 ||
    amount < -50_000 ||
    amount > 50_000
  ) {
    return {
      ok: false,
      message: 'Bonus amount must be a non-zero integer between -50,000 and +50,000.',
    };
  }
  if (label.length < 2) {
    return { ok: false, message: 'Provide a bonus description.' };
  }

  return { ok: true, data: { teamId, amount, label } };
}

export function validateBonus1Enter(body: unknown): ValidationOutcome<{
  clientSessionId: string;
  action: 'PARTICIPATE' | 'WALK_AWAY';
}> {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Invalid JSON request body.' };
  }
  const record = body as Record<string, unknown>;
  const clientSessionId =
    typeof record.clientSessionId === 'string'
      ? record.clientSessionId.trim()
      : '';
  if (clientSessionId.length < 8 || clientSessionId.length > 100) {
    return { ok: false, message: 'Invalid device session identifier.' };
  }
  if (record.action !== 'PARTICIPATE' && record.action !== 'WALK_AWAY') {
    return {
      ok: false,
      message: 'Action must be PARTICIPATE or WALK_AWAY.',
    };
  }
  return {
    ok: true,
    data: { clientSessionId, action: record.action },
  };
}

export function validateBonus1Roll(
  body: unknown
): ValidationOutcome<{ clientSessionId: string }> {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Invalid JSON request body.' };
  }
  const clientSessionId =
    typeof (body as Record<string, unknown>).clientSessionId === 'string'
      ? ((body as Record<string, unknown>).clientSessionId as string).trim()
      : '';
  if (clientSessionId.length < 8 || clientSessionId.length > 100) {
    return { ok: false, message: 'Invalid device session identifier.' };
  }
  return { ok: true, data: { clientSessionId } };
}

export function validateFinalBonusStart(
  body: unknown
): ValidationOutcome<{ clientSessionId: string }> {
  return validateBonus1Roll(body);
}

export function validateFinalBonusFinish(body: unknown): ValidationOutcome<{
  clientSessionId: string;
  responses: Array<{ idx: number; answer: number }>;
}> {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Invalid JSON request body.' };
  }
  const record = body as Record<string, unknown>;
  const clientSessionId =
    typeof record.clientSessionId === 'string'
      ? record.clientSessionId.trim()
      : '';
  if (clientSessionId.length < 8 || clientSessionId.length > 100) {
    return { ok: false, message: 'Invalid device session identifier.' };
  }
  if (!Array.isArray(record.responses)) {
    return { ok: false, message: 'Responses must be an array.' };
  }
  if (record.responses.length > 200) {
    return { ok: false, message: 'Too many responses submitted.' };
  }

  const responses: Array<{ idx: number; answer: number }> = [];
  for (const item of record.responses) {
    if (!item || typeof item !== 'object') {
      return { ok: false, message: 'Invalid response entry.' };
    }
    const obj = item as Record<string, unknown>;
    if (
      typeof obj.idx !== 'number' ||
      !Number.isInteger(obj.idx) ||
      obj.idx < 0 ||
      obj.idx >= 200
    ) {
      return { ok: false, message: 'Invalid question index.' };
    }
    if (
      typeof obj.answer !== 'number' ||
      !Number.isInteger(obj.answer) ||
      obj.answer < -10_000 ||
      obj.answer > 100_000
    ) {
      return { ok: false, message: 'Invalid integer answer.' };
    }
    responses.push({ idx: obj.idx, answer: obj.answer });
  }

  return { ok: true, data: { clientSessionId, responses } };
}

export function isValidStage(stage: unknown): stage is RoomStage {
  return (
    typeof stage === 'string' && STAGE_ORDER.includes(stage as RoomStage)
  );
}

export { isValidRound1Level, type Round1LevelId };
