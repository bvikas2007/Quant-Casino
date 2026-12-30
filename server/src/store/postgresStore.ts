import { randomInt, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import {
  BONUS1_BLOCK_SIZE,
  BONUS1_ENTRY_FEE,
  BONUS1_PAYOUT,
  generateBonus1Dice,
} from '../bonus1Rules.js';
import {
  FINAL_BONUS_DURATION_MS,
  generateFinalBonusQuestions,
  gradeFinalBonusResponses,
  type FinalBonusAdminStats,
  type FinalBonusPlayRecord,
  type FinalBonusQuestion,
  type FinalBonusResponseItem,
  type FinalBonusReviewItem,
} from '../finalBonusRules.js';
import { PRODUCT_CATALOG, type ProductType } from '../products.js';
import {
  ROUND1_PRESETS,
  evaluateRound1Selection,
  type DealAssignment,
  type Round1LevelId,
} from '../round1Presets.js';
import {
  ROUND2_STAKE,
  computeRound2Settlement,
  evaluateRound2Bet,
  generateRound2TeamPlay,
  teamOutcomeFromGlobal,
  type Round2Option,
  type Round2Outcome,
  type Round2TeamOutcome,
} from '../round2Rules.js';
import {
  ROUND3_OPTIONS,
  ROUND3_OWN_INVESTMENT,
  evaluateRound3Result,
  type Round3LoanOption,
  type Round3MarketOutcome,
} from '../round3Rules.js';
import {
  evaluateRound4Outcome,
  type Round4Allocation,
  type Round4InsurancePlan,
  type Round4MarketCondition,
} from '../round4Rules.js';
import {
  FIXED_DEPOSIT_MATURITY,
  STARTING_CASH,
  StoreError,
  formatTeamCode,
  normalizeRoomCode,
  normalizeTeamName,
  type Bonus1AdminStats,
  type Bonus1PlayRecord,
  type Bonus1Status,
  type JoinTeamInput,
  type JoinTeamResult,
  type LeaderboardEntry,
  type LedgerEntryRecord,
  type OrganiserTeamSummary,
  type RoomRecord,
  type RoomStage,
  type RoomStore,
  type Round1SubmissionRecord,
  type Round2SubmissionRecord,
  type Round3SubmissionRecord,
  type Round4SubmissionRecord,
  type TeamRecord,
} from '../types.js';

interface PgTeamRow {
  id: string;
  room_code: string;
  team_number: number;
  team_code: string;
  team_name: string;
  players_json: string[];
  client_session_id: string;
  cash: number;
  fixed_deposit: number;
  debt: number;
  product_type: ProductType;
  product_locked: boolean;
  bankruptcy_used: boolean;
  created_at: Date | string;
}

interface PgRoomRow {
  code: string;
  stage: RoomStage;
  is_open: boolean;
  round1_level: Round1LevelId;
  round1_settled: boolean;
  round2_settled: boolean;
  round2_outcome_json: Round2Outcome | null;
  round3_settled: boolean;
  round3_outcome: Round3MarketOutcome | null;
  round4_settled: boolean;
  round4_outcome: Round4MarketCondition | null;
  finalized: boolean;
  created_at: Date | string;
}

interface PgRound1Row {
  id: string;
  room_code: string;
  team_id: string;
  level: Round1LevelId;
  assignments_json: DealAssignment[];
  total_cost: number;
  deals_profit: number;
  bonus_profit: number;
  total_profit: number;
  booster_bonus: number;
  settled: boolean;
  created_at: Date | string;
}

interface PgRound2Row {
  id: string;
  room_code: string;
  team_id: string;
  option_id: Round2Option;
  stake: number;
  won: boolean | null;
  outcome_json: Round2TeamOutcome | null;
  net_result: number;
  booster_bonus: number;
  crash_refund: number;
  rescue_bonus: number;
  settled: boolean;
  created_at: Date | string;
}

interface PgRound3Row {
  id: string;
  room_code: string;
  team_id: string;
  option_id: Round3LoanOption;
  borrow_amount: number;
  repay_amount: number;
  total_invested: number;
  net_result: number;
  booster_bonus: number;
  crash_refund: number;
  rescue_bonus: number;
  debt_added: number;
  settled: boolean;
  created_at: Date | string;
}

interface PgRound4Row {
  id: string;
  room_code: string;
  team_id: string;
  allocation_json: Round4Allocation;
  insurance_plan: Round4InsurancePlan;
  invested_amount: number;
  gross_result: number;
  insurance_premium: number;
  insurance_refund: number;
  booster_bonus: number;
  crash_refund: number;
  rescue_bonus: number;
  net_result: number;
  debt_added: number;
  settled: boolean;
  created_at: Date | string;
}

interface PgBonus1PlayRow {
  id: string;
  room_code: string;
  team_id: string;
  status: Bonus1Status;
  participant_number: number | null;
  entry_fee: number;
  dice_json: [number, number, number];
  is_winner: boolean;
  revealed_count: number;
  payout: number;
  completed: boolean;
  created_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function mapTeamRow(row: PgTeamRow): TeamRecord {
  return {
    id: row.id,
    roomCode: row.room_code,
    teamNumber: row.team_number,
    teamCode: row.team_code,
    teamName: row.team_name,
    players: row.players_json,
    clientSessionId: row.client_session_id,
    cash: row.cash,
    fixedDeposit: row.fixed_deposit,
    debt: row.debt,
    productType: row.product_type,
    productLocked: row.product_locked,
    bankruptcyUsed: row.bankruptcy_used,
    createdAt: toIso(row.created_at),
  };
}

function mapRoomRow(row: PgRoomRow, teamCount: number): RoomRecord {
  return {
    code: row.code,
    stage: row.stage,
    isOpen: row.is_open,
    round1Level: row.round1_level,
    round1Settled: row.round1_settled,
    round2Settled: row.round2_settled,
    round2Outcome: row.round2_outcome_json,
    round3Settled: row.round3_settled,
    round3Outcome: row.round3_outcome,
    round4Settled: row.round4_settled,
    round4Outcome: row.round4_outcome,
    finalized: row.finalized,
    teamCount,
    createdAt: toIso(row.created_at),
  };
}

function mapRound1Row(row: PgRound1Row): Round1SubmissionRecord {
  return {
    id: row.id,
    roomCode: row.room_code,
    teamId: row.team_id,
    level: row.level,
    assignments: row.assignments_json,
    totalCost: row.total_cost,
    dealsProfit: row.deals_profit,
    bonusProfit: row.bonus_profit,
    totalProfit: row.total_profit,
    boosterBonus: row.booster_bonus,
    settled: row.settled,
    createdAt: toIso(row.created_at),
  };
}

function mapRound2Row(row: PgRound2Row): Round2SubmissionRecord {
  return {
    id: row.id,
    roomCode: row.room_code,
    teamId: row.team_id,
    optionId: row.option_id,
    stake: row.stake,
    won: row.won,
    playedOutcome: row.outcome_json ?? null,
    netResult: row.net_result,
    boosterBonus: row.booster_bonus,
    crashRefund: row.crash_refund,
    rescueBonus: row.rescue_bonus,
    settled: row.settled,
    createdAt: toIso(row.created_at),
  };
}

function mapRound3Row(row: PgRound3Row): Round3SubmissionRecord {
  return {
    id: row.id,
    roomCode: row.room_code,
    teamId: row.team_id,
    optionId: row.option_id,
    borrowAmount: row.borrow_amount,
    repayAmount: row.repay_amount,
    totalInvested: row.total_invested,
    netResult: row.net_result,
    boosterBonus: row.booster_bonus,
    crashRefund: row.crash_refund,
    rescueBonus: row.rescue_bonus,
    debtAdded: row.debt_added,
    settled: row.settled,
    createdAt: toIso(row.created_at),
  };
}

function mapRound4Row(row: PgRound4Row): Round4SubmissionRecord {
  return {
    id: row.id,
    roomCode: row.room_code,
    teamId: row.team_id,
    allocation: row.allocation_json,
    insurancePlan: row.insurance_plan,
    investedAmount: row.invested_amount,
    grossResult: row.gross_result,
    insurancePremium: row.insurance_premium,
    insuranceRefund: row.insurance_refund,
    boosterBonus: row.booster_bonus,
    crashRefund: row.crash_refund,
    rescueBonus: row.rescue_bonus,
    netResult: row.net_result,
    debtAdded: row.debt_added,
    settled: row.settled,
    createdAt: toIso(row.created_at),
  };
}

function mapBonus1Row(row: PgBonus1PlayRow): Bonus1PlayRecord {
  return {
    id: row.id,
    roomCode: row.room_code,
    teamId: row.team_id,
    status: row.status,
    participantNumber: row.participant_number,
    entryFee: row.entry_fee,
    dice: row.dice_json,
    isWinner: row.is_winner,
    revealedCount: row.revealed_count,
    payout: row.payout,
    completed: row.completed,
    createdAt: toIso(row.created_at),
  };
}

function computeNetWorth(cash: number, fixedDeposit: number, debt: number) {
  const fdMaturityValue = fixedDeposit > 0 ? FIXED_DEPOSIT_MATURITY : 0;
  return {
    fdMaturityValue,
    finalNetWorth: cash + fdMaturityValue - debt,
  };
}

export class PostgresRoomStore implements RoomStore {
  public readonly driver = 'postgres' as const;
  private pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      max: 20,
      idleTimeoutMillis: 30_000,
    });
  }

  async init(defaultRoomCode: string): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        stage TEXT NOT NULL DEFAULT 'LOBBY',
        is_open BOOLEAN NOT NULL DEFAULT TRUE,
        round1_level TEXT NOT NULL DEFAULT 'LEVEL_1',
        round1_settled BOOLEAN NOT NULL DEFAULT FALSE,
        round2_settled BOOLEAN NOT NULL DEFAULT FALSE,
        round2_outcome_json JSONB,
        round3_settled BOOLEAN NOT NULL DEFAULT FALSE,
        round3_outcome TEXT,
        round4_settled BOOLEAN NOT NULL DEFAULT FALSE,
        round4_outcome TEXT,
        finalized BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE rooms ADD COLUMN IF NOT EXISTS round1_level TEXT NOT NULL DEFAULT 'LEVEL_1';
      ALTER TABLE rooms ADD COLUMN IF NOT EXISTS round1_settled BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE rooms ADD COLUMN IF NOT EXISTS round2_settled BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE rooms ADD COLUMN IF NOT EXISTS round2_outcome_json JSONB;
      ALTER TABLE rooms ADD COLUMN IF NOT EXISTS round3_settled BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE rooms ADD COLUMN IF NOT EXISTS round3_outcome TEXT;
      ALTER TABLE rooms ADD COLUMN IF NOT EXISTS round4_settled BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE rooms ADD COLUMN IF NOT EXISTS round4_outcome TEXT;
      ALTER TABLE rooms ADD COLUMN IF NOT EXISTS finalized BOOLEAN NOT NULL DEFAULT FALSE;

      CREATE TABLE IF NOT EXISTS teams (
        id UUID PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        team_number INTEGER NOT NULL,
        team_code TEXT NOT NULL,
        team_name TEXT NOT NULL,
        normalized_team_name TEXT NOT NULL,
        players_json JSONB NOT NULL,
        client_session_id TEXT NOT NULL,
        cash INTEGER NOT NULL,
        fixed_deposit INTEGER NOT NULL DEFAULT 0,
        debt INTEGER NOT NULL DEFAULT 0,
        product_type TEXT NOT NULL DEFAULT 'NONE',
        product_locked BOOLEAN NOT NULL DEFAULT FALSE,
        bankruptcy_used BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (room_code, team_number),
        UNIQUE (room_code, normalized_team_name),
        UNIQUE (room_code, client_session_id)
      );

      ALTER TABLE teams ADD COLUMN IF NOT EXISTS product_type TEXT NOT NULL DEFAULT 'NONE';
      ALTER TABLE teams ADD COLUMN IF NOT EXISTS product_locked BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE teams ADD COLUMN IF NOT EXISTS bankruptcy_used BOOLEAN NOT NULL DEFAULT FALSE;

      CREATE TABLE IF NOT EXISTS ledger_entries (
        id UUID PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        stage TEXT NOT NULL,
        entry_type TEXT NOT NULL,
        amount INTEGER NOT NULL,
        balance_after INTEGER NOT NULL,
        description TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS round1_submissions (
        id UUID PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        level TEXT NOT NULL,
        assignments_json JSONB NOT NULL,
        total_cost INTEGER NOT NULL,
        deals_profit INTEGER NOT NULL,
        bonus_profit INTEGER NOT NULL,
        total_profit INTEGER NOT NULL,
        booster_bonus INTEGER NOT NULL DEFAULT 0,
        settled BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (room_code, team_id)
      );

      CREATE TABLE IF NOT EXISTS round2_submissions (
        id UUID PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        option_id TEXT NOT NULL,
        stake INTEGER NOT NULL,
        won BOOLEAN,
        outcome_json JSONB,
        net_result INTEGER NOT NULL DEFAULT 0,
        booster_bonus INTEGER NOT NULL DEFAULT 0,
        crash_refund INTEGER NOT NULL DEFAULT 0,
        rescue_bonus INTEGER NOT NULL DEFAULT 0,
        settled BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (room_code, team_id)
      );

      ALTER TABLE round2_submissions ADD COLUMN IF NOT EXISTS outcome_json JSONB;

      CREATE TABLE IF NOT EXISTS round3_submissions (
        id UUID PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        option_id TEXT NOT NULL,
        borrow_amount INTEGER NOT NULL,
        repay_amount INTEGER NOT NULL,
        total_invested INTEGER NOT NULL,
        net_result INTEGER NOT NULL DEFAULT 0,
        booster_bonus INTEGER NOT NULL DEFAULT 0,
        crash_refund INTEGER NOT NULL DEFAULT 0,
        rescue_bonus INTEGER NOT NULL DEFAULT 0,
        debt_added INTEGER NOT NULL DEFAULT 0,
        settled BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (room_code, team_id)
      );

      CREATE TABLE IF NOT EXISTS round4_submissions (
        id UUID PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        allocation_json JSONB NOT NULL,
        insurance_plan TEXT NOT NULL,
        invested_amount INTEGER NOT NULL,
        gross_result INTEGER NOT NULL DEFAULT 0,
        insurance_premium INTEGER NOT NULL DEFAULT 0,
        insurance_refund INTEGER NOT NULL DEFAULT 0,
        booster_bonus INTEGER NOT NULL DEFAULT 0,
        crash_refund INTEGER NOT NULL DEFAULT 0,
        rescue_bonus INTEGER NOT NULL DEFAULT 0,
        net_result INTEGER NOT NULL DEFAULT 0,
        debt_added INTEGER NOT NULL DEFAULT 0,
        settled BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (room_code, team_id)
      );

      CREATE TABLE IF NOT EXISTS bonus1_blocks (
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        block_index INTEGER NOT NULL,
        winning_slot INTEGER NOT NULL,
        PRIMARY KEY (room_code, block_index)
      );

      CREATE TABLE IF NOT EXISTS bonus1_plays (
        id UUID PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        status TEXT NOT NULL,
        participant_number INTEGER,
        entry_fee INTEGER NOT NULL DEFAULT 0,
        dice_json JSONB NOT NULL,
        is_winner BOOLEAN NOT NULL DEFAULT FALSE,
        revealed_count INTEGER NOT NULL DEFAULT 0,
        payout INTEGER NOT NULL DEFAULT 0,
        completed BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (room_code, team_id)
      );

      CREATE TABLE IF NOT EXISTS final_bonus_plays (
        id UUID PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        team_id UUID NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        questions_json JSONB NOT NULL,
        review_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        started_at TIMESTAMPTZ NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        finished_at TIMESTAMPTZ,
        attempted_count INTEGER NOT NULL DEFAULT 0,
        correct_count INTEGER NOT NULL DEFAULT 0,
        reward INTEGER NOT NULL DEFAULT 0,
        completed BOOLEAN NOT NULL DEFAULT FALSE,
        UNIQUE (room_code, team_id)
      );
    `);

    const cleanCode = normalizeRoomCode(defaultRoomCode);
    await this.pool.query(
      `INSERT INTO rooms (code, stage, is_open, round1_level, round1_settled, round2_settled, round3_settled, round4_settled, finalized)
       VALUES ($1, 'LOBBY', TRUE, 'LEVEL_1', FALSE, FALSE, FALSE, FALSE, FALSE)
       ON CONFLICT (code) DO NOTHING`,
      [cleanCode]
    );
  }

  async getRoom(code: string): Promise<RoomRecord | null> {
    const cleanCode = normalizeRoomCode(code);
    const res = await this.pool.query<PgRoomRow & { team_count: string }>(
      `SELECT r.*, COUNT(t.id) AS team_count
       FROM rooms r
       LEFT JOIN teams t ON t.room_code = r.code
       WHERE r.code = $1
       GROUP BY r.code`,
      [cleanCode]
    );

    const row = res.rows[0];
    if (!row) return null;
    return mapRoomRow(row, Number(row.team_count));
  }

  async createOrOpenRoom(code: string): Promise<RoomRecord> {
    const cleanCode = normalizeRoomCode(code);
    await this.pool.query(
      `INSERT INTO rooms (code, stage, is_open, round1_level, round1_settled, round2_settled, round3_settled, round4_settled, finalized)
       VALUES ($1, 'LOBBY', TRUE, 'LEVEL_1', FALSE, FALSE, FALSE, FALSE, FALSE)
       ON CONFLICT (code) DO NOTHING`,
      [cleanCode]
    );
    const room = await this.getRoom(cleanCode);
    if (!room) {
      throw new StoreError(500, 'ROOM_CREATE_FAILED', 'Could not create room.');
    }
    return room;
  }

  async setRoomRegistrationOpen(
    code: string,
    isOpen: boolean
  ): Promise<RoomRecord> {
    const cleanCode = normalizeRoomCode(code);
    const res = await this.pool.query(
      `UPDATE rooms SET is_open = $1 WHERE code = $2 RETURNING code`,
      [isOpen, cleanCode]
    );
    if (res.rowCount === 0) {
      throw new StoreError(404, 'ROOM_NOT_FOUND', `Room "${cleanCode}" not found.`);
    }
    return (await this.getRoom(cleanCode))!;
  }

  async setRoomStage(code: string, stage: RoomStage): Promise<RoomRecord> {
    const cleanCode = normalizeRoomCode(code);
    const res = await this.pool.query(
      `UPDATE rooms SET stage = $1 WHERE code = $2 RETURNING code`,
      [stage, cleanCode]
    );
    if (res.rowCount === 0) {
      throw new StoreError(404, 'ROOM_NOT_FOUND', `Room "${cleanCode}" not found.`);
    }
    return (await this.getRoom(cleanCode))!;
  }

  async setRound1Level(
    code: string,
    level: Round1LevelId
  ): Promise<RoomRecord> {
    const cleanCode = normalizeRoomCode(code);
    const subRes = await this.pool.query<{ total: string }>(
      `SELECT COUNT(*) AS total FROM round1_submissions WHERE room_code = $1`,
      [cleanCode]
    );
    if (Number(subRes.rows[0].total) > 0) {
      throw new StoreError(
        409,
        'ROUND1_HAS_SUBMISSIONS',
        'Cannot change Round 1 difficulty after teams have already submitted.'
      );
    }

    const res = await this.pool.query(
      `UPDATE rooms SET round1_level = $1 WHERE code = $2 RETURNING code`,
      [level, cleanCode]
    );
    if (res.rowCount === 0) {
      throw new StoreError(404, 'ROOM_NOT_FOUND', `Room "${cleanCode}" not found.`);
    }
    return (await this.getRoom(cleanCode))!;
  }

  async deleteTeam(
    roomCode: string,
    teamId: string
  ): Promise<{ room: RoomRecord; deletedTeamId: string; deletedTeamCode: string }> {
    const cleanCode = normalizeRoomCode(roomCode);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const res = await client.query<{ id: string; team_code: string }>(
        `DELETE FROM teams WHERE room_code = $1 AND id = $2 RETURNING id, team_code`,
        [cleanCode, teamId]
      );
      if (res.rowCount === 0) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team not found in this room.');
      }
      const roomRes = await client.query<PgRoomRow>(
        `SELECT * FROM rooms WHERE code = $1`,
        [cleanCode]
      );
      const countRes = await client.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM teams WHERE room_code = $1`,
        [cleanCode]
      );
      await client.query('COMMIT');
      return {
        room: mapRoomRow(roomRes.rows[0], Number(countRes.rows[0].total)),
        deletedTeamId: res.rows[0].id,
        deletedTeamCode: res.rows[0].team_code,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async resetRoom(
    code: string
  ): Promise<{ room: RoomRecord; clearedTeamIds: string[] }> {
    const cleanCode = normalizeRoomCode(code);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const roomRes = await client.query<PgRoomRow>(
        `SELECT * FROM rooms WHERE code = $1 FOR UPDATE`,
        [cleanCode]
      );
      if (!roomRes.rows[0]) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', `Room "${cleanCode}" not found.`);
      }

      const deleted = await client.query<{ id: string }>(
        `DELETE FROM teams WHERE room_code = $1 RETURNING id`,
        [cleanCode]
      );
      const clearedTeamIds = deleted.rows.map((r) => r.id);

      await client.query(`DELETE FROM bonus1_blocks WHERE room_code = $1`, [
        cleanCode,
      ]);

      const updatedRoomRes = await client.query<PgRoomRow>(
        `UPDATE rooms
         SET stage = 'LOBBY',
             is_open = TRUE,
             round1_settled = FALSE,
             round2_settled = FALSE,
             round2_outcome_json = NULL,
             round3_settled = FALSE,
             round3_outcome = NULL,
             round4_settled = FALSE,
             round4_outcome = NULL,
             finalized = FALSE
         WHERE code = $1
         RETURNING *`,
        [cleanCode]
      );
      await client.query('COMMIT');
      return {
        room: mapRoomRow(updatedRoomRes.rows[0], 0),
        clearedTeamIds,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getTeamBySession(
    roomCode: string,
    clientSessionId: string
  ): Promise<TeamRecord | null> {
    const cleanCode = normalizeRoomCode(roomCode);
    const res = await this.pool.query<PgTeamRow>(
      `SELECT * FROM teams WHERE room_code = $1 AND client_session_id = $2`,
      [cleanCode, clientSessionId]
    );
    return res.rows[0] ? mapTeamRow(res.rows[0]) : null;
  }

  async getTeamLedger(
    roomCode: string,
    teamId: string
  ): Promise<LedgerEntryRecord[]> {
    const cleanCode = normalizeRoomCode(roomCode);
    const res = await this.pool.query<{
      id: string;
      stage: RoomStage;
      entry_type: string;
      amount: number;
      balance_after: number;
      description: string;
      created_at: Date | string;
    }>(
      `SELECT id, stage, entry_type, amount, balance_after, description, created_at
       FROM ledger_entries
       WHERE room_code = $1 AND team_id = $2
       ORDER BY created_at ASC`,
      [cleanCode, teamId]
    );

    return res.rows.map((r) => ({
      id: r.id,
      stage: r.stage,
      entryType: r.entry_type,
      amount: r.amount,
      balanceAfter: r.balance_after,
      description: r.description,
      createdAt: toIso(r.created_at),
    }));
  }

  async joinTeam(input: JoinTeamInput): Promise<JoinTeamResult> {
    const cleanCode = normalizeRoomCode(input.roomCode);
    const cleanTeamName = input.teamName.trim().replace(/\s+/g, ' ');
    const normalizedName = normalizeTeamName(cleanTeamName);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const roomRes = await client.query<PgRoomRow>(
        `SELECT * FROM rooms WHERE code = $1 FOR UPDATE`,
        [cleanCode]
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new StoreError(
          404,
          'ROOM_NOT_FOUND',
          `Room "${cleanCode}" was not found. Check the code with the organiser.`
        );
      }

      const sessionRes = await client.query<PgTeamRow>(
        `SELECT * FROM teams WHERE room_code = $1 AND client_session_id = $2`,
        [cleanCode, input.clientSessionId]
      );
      if (sessionRes.rows[0]) {
        const countRes = await client.query<{ total: string }>(
          `SELECT COUNT(*) AS total FROM teams WHERE room_code = $1`,
          [cleanCode]
        );
        await client.query('COMMIT');
        return {
          room: mapRoomRow(roomRow, Number(countRes.rows[0].total)),
          team: mapTeamRow(sessionRes.rows[0]),
          isRejoin: true,
        };
      }

      if (!roomRow.is_open) {
        throw new StoreError(
          403,
          'ROOM_CLOSED',
          'Room registration is closed by the organiser.'
        );
      }

      const dupRes = await client.query<{ team_code: string }>(
        `SELECT team_code FROM teams WHERE room_code = $1 AND normalized_team_name = $2`,
        [cleanCode, normalizedName]
      );
      if (dupRes.rows[0]) {
        throw new StoreError(
          409,
          'TEAM_NAME_TAKEN',
          `Team name "${cleanTeamName}" is already taken (${dupRes.rows[0].team_code}). Please choose another name.`
        );
      }

      const maxRes = await client.query<{ max_num: number }>(
        `SELECT COALESCE(MAX(team_number), 0)::int AS max_num FROM teams WHERE room_code = $1`,
        [cleanCode]
      );
      const nextNumber = maxRes.rows[0].max_num + 1;
      const teamCode = formatTeamCode(nextNumber);
      const teamId = randomUUID();

      const insertRes = await client.query<PgTeamRow>(
        `INSERT INTO teams (
          id, room_code, team_number, team_code, team_name,
          normalized_team_name, players_json, client_session_id,
          cash, fixed_deposit, debt, product_type, product_locked, bankruptcy_used
        ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, 0, 0, 'NONE', FALSE, FALSE)
        RETURNING *`,
        [
          teamId,
          cleanCode,
          nextNumber,
          teamCode,
          cleanTeamName,
          normalizedName,
          JSON.stringify(input.players),
          input.clientSessionId,
          STARTING_CASH,
        ]
      );

      await client.query(
        `INSERT INTO ledger_entries (
          id, room_code, team_id, stage, entry_type, amount, balance_after, description
        ) VALUES ($1, $2, $3, 'LOBBY', 'STARTING_CAPITAL', $4, $5, 'Initial competition capital')`,
        [randomUUID(), cleanCode, teamId, STARTING_CASH, STARTING_CASH]
      );

      const countRes = await client.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM teams WHERE room_code = $1`,
        [cleanCode]
      );

      await client.query('COMMIT');

      return {
        room: mapRoomRow(roomRow, Number(countRes.rows[0].total)),
        team: mapTeamRow(insertRes.rows[0]),
        isRejoin: false,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async selectProduct(
    roomCode: string,
    clientSessionId: string,
    productType: ProductType
  ): Promise<{ team: TeamRecord; productSubmittedCount: number }> {
    const cleanCode = normalizeRoomCode(roomCode);
    const product = PRODUCT_CATALOG[productType];

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const roomRes = await client.query<{ code: string; stage: RoomStage }>(
        `SELECT code, stage FROM rooms WHERE code = $1`,
        [cleanCode]
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', 'Room not found.');
      }

      if (roomRow.stage !== 'PRODUCT_MARKET') {
        throw new StoreError(
          403,
          'STAGE_LOCKED',
          'Product Market is not currently open.'
        );
      }

      const teamRes = await client.query<PgTeamRow>(
        `SELECT * FROM teams WHERE room_code = $1 AND client_session_id = $2 FOR UPDATE`,
        [cleanCode, clientSessionId]
      );
      const teamRow = teamRes.rows[0];
      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      if (teamRow.product_locked) {
        if (teamRow.product_type === productType) {
          const countRes = await client.query<{ total: string }>(
            `SELECT COUNT(*) AS total FROM teams WHERE room_code = $1 AND product_locked = TRUE`,
            [cleanCode]
          );
          await client.query('COMMIT');
          return {
            team: mapTeamRow(teamRow),
            productSubmittedCount: Number(countRes.rows[0].total),
          };
        }
        throw new StoreError(
          409,
          'PRODUCT_ALREADY_LOCKED',
          'Your Product Market choice is already locked and cannot be changed.'
        );
      }

      if (teamRow.cash < product.cost) {
        throw new StoreError(
          400,
          'INSUFFICIENT_CASH',
          'Not enough cash to purchase this product.'
        );
      }

      const nextCash = teamRow.cash - product.cost;
      const nextFd = teamRow.fixed_deposit + product.lockedDeposit;

      const updatedRes = await client.query<PgTeamRow>(
        `UPDATE teams
         SET cash = $1, fixed_deposit = $2, product_type = $3, product_locked = TRUE
         WHERE id = $4
         RETURNING *`,
        [nextCash, nextFd, productType, teamRow.id]
      );

      await client.query(
        `INSERT INTO ledger_entries (
          id, room_code, team_id, stage, entry_type, amount, balance_after, description
        ) VALUES ($1, $2, $3, 'PRODUCT_MARKET', 'PRODUCT_PURCHASE', $4, $5, $6)`,
        [
          randomUUID(),
          cleanCode,
          teamRow.id,
          -product.cost,
          nextCash,
          `Product Market selection: ${product.name}`,
        ]
      );

      const countRes = await client.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM teams WHERE room_code = $1 AND product_locked = TRUE`,
        [cleanCode]
      );

      await client.query('COMMIT');

      return {
        team: mapTeamRow(updatedRes.rows[0]),
        productSubmittedCount: Number(countRes.rows[0].total),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getRound1Submission(
    roomCode: string,
    teamId: string
  ): Promise<Round1SubmissionRecord | null> {
    const cleanCode = normalizeRoomCode(roomCode);
    const res = await this.pool.query<PgRound1Row>(
      `SELECT * FROM round1_submissions WHERE room_code = $1 AND team_id = $2`,
      [cleanCode, teamId]
    );
    return res.rows[0] ? mapRound1Row(res.rows[0]) : null;
  }

  async submitRound1(
    roomCode: string,
    clientSessionId: string,
    assignments: DealAssignment[]
  ): Promise<{
    submission: Round1SubmissionRecord;
    round1SubmittedCount: number;
  }> {
    const cleanCode = normalizeRoomCode(roomCode);
    const sortedAssignments = [...assignments].sort((a, b) =>
      a.dealId.localeCompare(b.dealId)
    );

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const roomRes = await client.query<{
        code: string;
        stage: RoomStage;
        round1_level: Round1LevelId;
        round1_settled: boolean;
      }>(
        `SELECT code, stage, round1_level, round1_settled FROM rooms WHERE code = $1`,
        [cleanCode]
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', 'Room not found.');
      }
      if (roomRow.stage !== 'ROUND_1') {
        throw new StoreError(
          403,
          'STAGE_LOCKED',
          'Round 1 is not currently accepting submissions.'
        );
      }
      if (roomRow.round1_settled) {
        throw new StoreError(
          403,
          'ROUND1_SETTLED',
          'Round 1 has already been settled by the organiser.'
        );
      }

      const teamRes = await client.query<PgTeamRow>(
        `SELECT * FROM teams WHERE room_code = $1 AND client_session_id = $2 FOR UPDATE`,
        [cleanCode, clientSessionId]
      );
      const teamRow = teamRes.rows[0];
      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const existingRes = await client.query<PgRound1Row>(
        `SELECT * FROM round1_submissions WHERE room_code = $1 AND team_id = $2`,
        [cleanCode, teamRow.id]
      );
      if (existingRes.rows[0]) {
        const existingSorted = [...existingRes.rows[0].assignments_json].sort(
          (a, b) => a.dealId.localeCompare(b.dealId)
        );
        if (JSON.stringify(existingSorted) === JSON.stringify(sortedAssignments)) {
          const countRes = await client.query<{ total: string }>(
            `SELECT COUNT(*) AS total FROM round1_submissions WHERE room_code = $1`,
            [cleanCode]
          );
          await client.query('COMMIT');
          return {
            submission: mapRound1Row(existingRes.rows[0]),
            round1SubmittedCount: Number(countRes.rows[0].total),
          };
        }
        throw new StoreError(
          409,
          'ROUND1_ALREADY_SUBMITTED',
          'Your Round 1 selection is already locked and cannot be changed.'
        );
      }

      const config = ROUND1_PRESETS[roomRow.round1_level];
      const evaluation = evaluateRound1Selection(config, sortedAssignments);
      if (!evaluation.valid) {
        throw new StoreError(
          400,
          'INVALID_ROUND1_SELECTION',
          evaluation.errors[0] ?? 'Invalid deal combination.'
        );
      }

      const subId = randomUUID();
      const insertRes = await client.query<PgRound1Row>(
        `INSERT INTO round1_submissions (
          id, room_code, team_id, level, assignments_json,
          total_cost, deals_profit, bonus_profit, total_profit,
          booster_bonus, settled
        ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, 0, FALSE)
        RETURNING *`,
        [
          subId,
          cleanCode,
          teamRow.id,
          roomRow.round1_level,
          JSON.stringify(sortedAssignments),
          evaluation.totalCost,
          evaluation.dealsProfit,
          evaluation.bonusProfit,
          evaluation.totalProfit,
        ]
      );

      const countRes = await client.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM round1_submissions WHERE room_code = $1`,
        [cleanCode]
      );

      await client.query('COMMIT');

      return {
        submission: mapRound1Row(insertRes.rows[0]),
        round1SubmittedCount: Number(countRes.rows[0].total),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async settleRound1(code: string): Promise<{
    room: RoomRecord;
    settledTeams: Array<{
      team: TeamRecord;
      submission: Round1SubmissionRecord;
    }>;
  }> {
    const cleanCode = normalizeRoomCode(code);
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const roomRes = await client.query<PgRoomRow>(
        `SELECT * FROM rooms WHERE code = $1 FOR UPDATE`,
        [cleanCode]
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', `Room "${cleanCode}" not found.`);
      }
      if (roomRow.round1_settled) {
        throw new StoreError(
          409,
          'ROUND1_ALREADY_SETTLED',
          'Round 1 has already been settled.'
        );
      }

      const subRes = await client.query<PgRound1Row>(
        `SELECT * FROM round1_submissions WHERE room_code = $1 FOR UPDATE`,
        [cleanCode]
      );

      const settledTeams: Array<{
        team: TeamRecord;
        submission: Round1SubmissionRecord;
      }> = [];

      for (const subRow of subRes.rows) {
        const teamRes = await client.query<PgTeamRow>(
          `SELECT * FROM teams WHERE id = $1 FOR UPDATE`,
          [subRow.team_id]
        );
        const teamRow = teamRes.rows[0];

        const baseProfit = subRow.total_profit;
        const boosterBonus =
          teamRow.product_type === 'INCOME_BOOSTER' && baseProfit > 0
            ? Math.round(baseProfit * 0.1)
            : 0;
        const afterProfitCash = teamRow.cash + baseProfit;
        const finalCash = afterProfitCash + boosterBonus;

        const updatedTeamRes = await client.query<PgTeamRow>(
          `UPDATE teams SET cash = $1 WHERE id = $2 RETURNING *`,
          [finalCash, teamRow.id]
        );

        const updatedSubRes = await client.query<PgRound1Row>(
          `UPDATE round1_submissions SET settled = TRUE, booster_bonus = $1 WHERE id = $2 RETURNING *`,
          [boosterBonus, subRow.id]
        );

        await client.query(
          `INSERT INTO ledger_entries (
            id, room_code, team_id, stage, entry_type, amount, balance_after, description
          ) VALUES ($1, $2, $3, 'ROUND_1', 'ROUND_1_PROFIT', $4, $5, $6)`,
          [
            randomUUID(),
            cleanCode,
            teamRow.id,
            baseProfit,
            afterProfitCash,
            `Round 1 guaranteed profit (${subRow.level})`,
          ]
        );

        if (boosterBonus > 0) {
          await client.query(
            `INSERT INTO ledger_entries (
              id, room_code, team_id, stage, entry_type, amount, balance_after, description
            ) VALUES ($1, $2, $3, 'ROUND_1', 'INCOME_BOOSTER', $4, $5, 'Income Booster (+10% of Round 1 profit)')`,
            [randomUUID(), cleanCode, teamRow.id, boosterBonus, finalCash]
          );
        }

        settledTeams.push({
          team: mapTeamRow(updatedTeamRes.rows[0]),
          submission: mapRound1Row(updatedSubRes.rows[0]),
        });
      }

      const updatedRoomRes = await client.query<PgRoomRow>(
        `UPDATE rooms SET round1_settled = TRUE WHERE code = $1 RETURNING *`,
        [cleanCode]
      );
      const countRes = await client.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM teams WHERE room_code = $1`,
        [cleanCode]
      );

      await client.query('COMMIT');

      return {
        room: mapRoomRow(updatedRoomRes.rows[0], Number(countRes.rows[0].total)),
        settledTeams,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getRound2Submission(
    roomCode: string,
    teamId: string
  ): Promise<Round2SubmissionRecord | null> {
    const cleanCode = normalizeRoomCode(roomCode);
    const res = await this.pool.query<PgRound2Row>(
      `SELECT * FROM round2_submissions WHERE room_code = $1 AND team_id = $2`,
      [cleanCode, teamId]
    );
    return res.rows[0] ? mapRound2Row(res.rows[0]) : null;
  }

  async submitRound2(
    roomCode: string,
    clientSessionId: string,
    optionId: Round2Option
  ): Promise<{
    submission: Round2SubmissionRecord;
    round2SubmittedCount: number;
  }> {
    const cleanCode = normalizeRoomCode(roomCode);
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const roomRes = await client.query<PgRoomRow>(
        `SELECT * FROM rooms WHERE code = $1`,
        [cleanCode]
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', 'Room not found.');
      }
      if (roomRow.stage !== 'ROUND_2') {
        throw new StoreError(
          403,
          'STAGE_LOCKED',
          'Round 2 is not currently accepting bets.'
        );
      }
      if (roomRow.round2_settled) {
        throw new StoreError(
          403,
          'ROUND2_SETTLED',
          'Round 2 has already been settled by the organiser.'
        );
      }

      const teamRes = await client.query<PgTeamRow>(
        `SELECT * FROM teams WHERE room_code = $1 AND client_session_id = $2 FOR UPDATE`,
        [cleanCode, clientSessionId]
      );
      const teamRow = teamRes.rows[0];
      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const existingRes = await client.query<PgRound2Row>(
        `SELECT * FROM round2_submissions WHERE room_code = $1 AND team_id = $2`,
        [cleanCode, teamRow.id]
      );
      if (existingRes.rows[0]) {
        if (existingRes.rows[0].option_id === optionId) {
          const countRes = await client.query<{ total: string }>(
            `SELECT COUNT(*) AS total FROM round2_submissions WHERE room_code = $1`,
            [cleanCode]
          );
          await client.query('COMMIT');
          return {
            submission: mapRound2Row(existingRes.rows[0]),
            round2SubmittedCount: Number(countRes.rows[0].total),
          };
        }
        throw new StoreError(
          409,
          'ROUND2_ALREADY_SUBMITTED',
          'Your Round 2 choice is already locked and cannot be changed.'
        );
      }

      const stake = optionId === 'SKIP' ? 0 : ROUND2_STAKE;
      if (stake > 0 && teamRow.cash < stake) {
        throw new StoreError(
          400,
          'INSUFFICIENT_CASH',
          'You need at least ₹5,000 available cash to place a Round 2 bet. Select Skip instead.'
        );
      }

      const subId = randomUUID();
      const isSkip = optionId === 'SKIP';
      const insertRes = await client.query<PgRound2Row>(
        `INSERT INTO round2_submissions (
          id, room_code, team_id, option_id, stake, won, outcome_json,
          net_result, booster_bonus, crash_refund, rescue_bonus, settled
        ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 0, 0, 0, 0, $8)
        RETURNING *`,
        [
          subId,
          cleanCode,
          teamRow.id,
          optionId,
          stake,
          isSkip ? true : null,
          isSkip ? '{}' : null,
          isSkip,
        ]
      );

      const countRes = await client.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM round2_submissions WHERE room_code = $1`,
        [cleanCode]
      );

      await client.query('COMMIT');

      return {
        submission: mapRound2Row(insertRes.rows[0]),
        round2SubmittedCount: Number(countRes.rows[0].total),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private async applyRound2TeamSettlementPg(
    client: { query: Pool['query'] },
    cleanCode: string,
    teamRow: PgTeamRow,
    subRow: PgRound2Row,
    playedOutcome: Round2TeamOutcome,
    won: boolean,
    netChange: number
  ): Promise<{ team: TeamRecord; submission: Round2SubmissionRecord }> {
    const {
      boosterBonus,
      crashRefund,
      rescueTriggered,
      rescueBonus,
      cashAfterBet,
      cashAfterProducts,
      finalCash,
    } = computeRound2Settlement(
      teamRow.cash,
      teamRow.product_type,
      teamRow.bankruptcy_used,
      netChange
    );

    const updatedTeamRes = await client.query<PgTeamRow>(
      `UPDATE teams SET cash = $1, bankruptcy_used = $2 WHERE id = $3 RETURNING *`,
      [
        finalCash,
        rescueTriggered ? true : teamRow.bankruptcy_used,
        teamRow.id,
      ]
    );

    const updatedSubRes = await client.query<PgRound2Row>(
      `UPDATE round2_submissions
       SET won = $1, outcome_json = $2::jsonb, net_result = $3, booster_bonus = $4, crash_refund = $5, rescue_bonus = $6, settled = TRUE
       WHERE id = $7
       RETURNING *`,
      [
        won,
        JSON.stringify(playedOutcome),
        netChange,
        boosterBonus,
        crashRefund,
        rescueBonus,
        subRow.id,
      ]
    );

    if (netChange !== 0) {
      await client.query(
        `INSERT INTO ledger_entries (
          id, room_code, team_id, stage, entry_type, amount, balance_after, description
        ) VALUES ($1, $2, $3, 'ROUND_2', 'ROUND_2_BET', $4, $5, $6)`,
        [
          randomUUID(),
          cleanCode,
          teamRow.id,
          netChange,
          cashAfterBet,
          `Round 2 (${subRow.option_id}) ${won ? 'win' : 'loss'}`,
        ]
      );
    }

    if (boosterBonus > 0) {
      await client.query(
        `INSERT INTO ledger_entries (
          id, room_code, team_id, stage, entry_type, amount, balance_after, description
        ) VALUES ($1, $2, $3, 'ROUND_2', 'INCOME_BOOSTER', $4, $5, 'Income Booster (+10% of Round 2 profit)')`,
        [
          randomUUID(),
          cleanCode,
          teamRow.id,
          boosterBonus,
          cashAfterBet + boosterBonus,
        ]
      );
    }

    if (crashRefund > 0) {
      await client.query(
        `INSERT INTO ledger_entries (
          id, room_code, team_id, stage, entry_type, amount, balance_after, description
        ) VALUES ($1, $2, $3, 'ROUND_2', 'CRASH_INSURANCE', $4, $5, 'Crash Insurance (25% loss refund)')`,
        [randomUUID(), cleanCode, teamRow.id, crashRefund, cashAfterProducts]
      );
    }

    if (rescueBonus > 0) {
      await client.query(
        `INSERT INTO ledger_entries (
          id, room_code, team_id, stage, entry_type, amount, balance_after, description
        ) VALUES ($1, $2, $3, 'ROUND_2', 'BANKRUPTCY_RESCUE', $4, $5, 'Bankruptcy Rescue (+₹10,000 one-time)')`,
        [randomUUID(), cleanCode, teamRow.id, rescueBonus, finalCash]
      );
    }

    return {
      team: mapTeamRow(updatedTeamRes.rows[0]),
      submission: mapRound2Row(updatedSubRes.rows[0]),
    };
  }

  async playRound2(
    roomCode: string,
    clientSessionId: string,
    pickedSlot?: number
  ): Promise<{ submission: Round2SubmissionRecord; team: TeamRecord }> {
    const cleanCode = normalizeRoomCode(roomCode);
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const roomRes = await client.query<PgRoomRow>(
        `SELECT * FROM rooms WHERE code = $1`,
        [cleanCode]
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', `Room "${cleanCode}" not found.`);
      }
      if (roomRow.stage !== 'ROUND_2') {
        throw new StoreError(
          403,
          'STAGE_LOCKED',
          'Round 2 dice & cards are only active during Round 2.'
        );
      }
      if (roomRow.round2_settled) {
        throw new StoreError(
          403,
          'ROUND2_SETTLED',
          'Round 2 has already been closed by the organiser.'
        );
      }

      const teamRes = await client.query<PgTeamRow>(
        `SELECT * FROM teams WHERE room_code = $1 AND client_session_id = $2 FOR UPDATE`,
        [cleanCode, clientSessionId]
      );
      const teamRow = teamRes.rows[0];
      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const subRes = await client.query<PgRound2Row>(
        `SELECT * FROM round2_submissions WHERE room_code = $1 AND team_id = $2 FOR UPDATE`,
        [cleanCode, teamRow.id]
      );
      const subRow = subRes.rows[0];
      if (!subRow) {
        throw new StoreError(
          400,
          'ROUND2_NOT_LOCKED',
          'Lock your Round 2 bet option before rolling or picking a card.'
        );
      }

      if (subRow.settled) {
        await client.query('COMMIT');
        return {
          submission: mapRound2Row(subRow),
          team: mapTeamRow(teamRow),
        };
      }

      const { outcome, won, netChange } = generateRound2TeamPlay(
        subRow.option_id,
        pickedSlot
      );
      const settled = await this.applyRound2TeamSettlementPg(
        client,
        cleanCode,
        teamRow,
        subRow,
        outcome,
        won,
        netChange
      );
      await client.query('COMMIT');
      return settled;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async settleRound2(
    code: string,
    outcome: Round2Outcome | null = null
  ): Promise<{
    room: RoomRecord;
    settledTeams: Array<{
      team: TeamRecord;
      submission: Round2SubmissionRecord;
    }>;
  }> {
    const cleanCode = normalizeRoomCode(code);
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const roomRes = await client.query<PgRoomRow>(
        `SELECT * FROM rooms WHERE code = $1 FOR UPDATE`,
        [cleanCode]
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', `Room "${cleanCode}" not found.`);
      }
      if (roomRow.round2_settled) {
        throw new StoreError(
          409,
          'ROUND2_ALREADY_SETTLED',
          'Round 2 has already been settled.'
        );
      }

      const subRes = await client.query<PgRound2Row>(
        `SELECT * FROM round2_submissions WHERE room_code = $1 AND settled = FALSE FOR UPDATE`,
        [cleanCode]
      );

      const settledTeams: Array<{
        team: TeamRecord;
        submission: Round2SubmissionRecord;
      }> = [];

      for (const subRow of subRes.rows) {
        const teamRes = await client.query<PgTeamRow>(
          `SELECT * FROM teams WHERE id = $1 FOR UPDATE`,
          [subRow.team_id]
        );
        const teamRow = teamRes.rows[0];

        const playResult = outcome
          ? {
              outcome: teamOutcomeFromGlobal(subRow.option_id, outcome),
              ...evaluateRound2Bet(subRow.option_id, outcome),
            }
          : generateRound2TeamPlay(subRow.option_id);

        settledTeams.push(
          await this.applyRound2TeamSettlementPg(
            client,
            cleanCode,
            teamRow,
            subRow,
            playResult.outcome,
            playResult.won,
            playResult.netChange
          )
        );
      }

      const updatedRoomRes = await client.query<PgRoomRow>(
        `UPDATE rooms SET round2_settled = TRUE, round2_outcome_json = $1::jsonb WHERE code = $2 RETURNING *`,
        [outcome ? JSON.stringify(outcome) : null, cleanCode]
      );
      const countRes = await client.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM teams WHERE room_code = $1`,
        [cleanCode]
      );

      await client.query('COMMIT');

      return {
        room: mapRoomRow(updatedRoomRes.rows[0], Number(countRes.rows[0].total)),
        settledTeams,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getRound3Submission(
    roomCode: string,
    teamId: string
  ): Promise<Round3SubmissionRecord | null> {
    const cleanCode = normalizeRoomCode(roomCode);
    const res = await this.pool.query<PgRound3Row>(
      `SELECT * FROM round3_submissions WHERE room_code = $1 AND team_id = $2`,
      [cleanCode, teamId]
    );
    return res.rows[0] ? mapRound3Row(res.rows[0]) : null;
  }

  async submitRound3(
    roomCode: string,
    clientSessionId: string,
    optionId: Round3LoanOption
  ): Promise<{
    submission: Round3SubmissionRecord;
    round3SubmittedCount: number;
  }> {
    const cleanCode = normalizeRoomCode(roomCode);
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const roomRes = await client.query<PgRoomRow>(
        `SELECT * FROM rooms WHERE code = $1`,
        [cleanCode]
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', 'Room not found.');
      }
      if (roomRow.stage !== 'ROUND_3') {
        throw new StoreError(
          403,
          'STAGE_LOCKED',
          'Round 3 is not currently accepting submissions.'
        );
      }
      if (roomRow.round3_settled) {
        throw new StoreError(
          403,
          'ROUND3_SETTLED',
          'Round 3 has already been settled by the organiser.'
        );
      }

      const teamRes = await client.query<PgTeamRow>(
        `SELECT * FROM teams WHERE room_code = $1 AND client_session_id = $2 FOR UPDATE`,
        [cleanCode, clientSessionId]
      );
      const teamRow = teamRes.rows[0];
      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const existingRes = await client.query<PgRound3Row>(
        `SELECT * FROM round3_submissions WHERE room_code = $1 AND team_id = $2`,
        [cleanCode, teamRow.id]
      );
      if (existingRes.rows[0]) {
        if (existingRes.rows[0].option_id === optionId) {
          const countRes = await client.query<{ total: string }>(
            `SELECT COUNT(*) AS total FROM round3_submissions WHERE room_code = $1`,
            [cleanCode]
          );
          await client.query('COMMIT');
          return {
            submission: mapRound3Row(existingRes.rows[0]),
            round3SubmittedCount: Number(countRes.rows[0].total),
          };
        }
        throw new StoreError(
          409,
          'ROUND3_ALREADY_SUBMITTED',
          'Your Round 3 loan choice is already locked and cannot be changed.'
        );
      }

      if (optionId !== 'SKIP' && teamRow.cash < ROUND3_OWN_INVESTMENT) {
        throw new StoreError(
          400,
          'INSUFFICIENT_CASH',
          'You need at least ₹50,000 available cash to enter Round 3. Choose Sit Out instead.'
        );
      }

      const meta = ROUND3_OPTIONS[optionId];
      const subId = randomUUID();
      const insertRes = await client.query<PgRound3Row>(
        `INSERT INTO round3_submissions (
          id, room_code, team_id, option_id, borrow_amount, repay_amount,
          total_invested, net_result, booster_bonus, crash_refund,
          rescue_bonus, debt_added, settled
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 0, 0, 0, 0, 0, FALSE)
        RETURNING *`,
        [
          subId,
          cleanCode,
          teamRow.id,
          optionId,
          meta.borrowAmount,
          meta.repayAmount,
          meta.totalInvested,
        ]
      );

      const countRes = await client.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM round3_submissions WHERE room_code = $1`,
        [cleanCode]
      );

      await client.query('COMMIT');

      return {
        submission: mapRound3Row(insertRes.rows[0]),
        round3SubmittedCount: Number(countRes.rows[0].total),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async settleRound3(
    code: string,
    outcome: Round3MarketOutcome
  ): Promise<{
    room: RoomRecord;
    settledTeams: Array<{
      team: TeamRecord;
      submission: Round3SubmissionRecord;
    }>;
  }> {
    const cleanCode = normalizeRoomCode(code);
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const roomRes = await client.query<PgRoomRow>(
        `SELECT * FROM rooms WHERE code = $1 FOR UPDATE`,
        [cleanCode]
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', `Room "${cleanCode}" not found.`);
      }
      if (roomRow.round3_settled) {
        throw new StoreError(
          409,
          'ROUND3_ALREADY_SETTLED',
          'Round 3 has already been settled.'
        );
      }

      const subRes = await client.query<PgRound3Row>(
        `SELECT * FROM round3_submissions WHERE room_code = $1 FOR UPDATE`,
        [cleanCode]
      );

      const settledTeams: Array<{
        team: TeamRecord;
        submission: Round3SubmissionRecord;
      }> = [];

      for (const subRow of subRes.rows) {
        const teamRes = await client.query<PgTeamRow>(
          `SELECT * FROM teams WHERE id = $1 FOR UPDATE`,
          [subRow.team_id]
        );
        const teamRow = teamRes.rows[0];

        const openingCash = teamRow.cash;
        const netResult = evaluateRound3Result(subRow.option_id, outcome);

        const boosterBonus =
          teamRow.product_type === 'INCOME_BOOSTER' && netResult > 0
            ? Math.round(netResult * 0.1)
            : 0;

        const lossAmount = netResult < 0 ? -netResult : 0;
        const crashRefund =
          teamRow.product_type === 'CRASH_INSURANCE' &&
          lossAmount > 0.4 * openingCash
            ? Math.min(20_000, Math.round(lossAmount * 0.25))
            : 0;

        const rawCash = openingCash + netResult + boosterBonus + crashRefund;
        const debtAdded = rawCash < 0 ? -rawCash : 0;
        const cashAfterDebtFloor = Math.max(0, rawCash);

        const rescueTriggered =
          teamRow.product_type === 'BANKRUPTCY_RESCUE' &&
          !teamRow.bankruptcy_used &&
          rawCash <= 0;
        const rescueBonus = rescueTriggered ? 10_000 : 0;

        const finalCash = cashAfterDebtFloor + rescueBonus;
        const finalDebt = teamRow.debt + debtAdded;

        const updatedTeamRes = await client.query<PgTeamRow>(
          `UPDATE teams SET cash = $1, debt = $2, bankruptcy_used = $3 WHERE id = $4 RETURNING *`,
          [
            finalCash,
            finalDebt,
            rescueTriggered ? true : teamRow.bankruptcy_used,
            teamRow.id,
          ]
        );

        const updatedSubRes = await client.query<PgRound3Row>(
          `UPDATE round3_submissions
           SET net_result = $1, booster_bonus = $2, crash_refund = $3, rescue_bonus = $4, debt_added = $5, settled = TRUE
           WHERE id = $6
           RETURNING *`,
          [
            netResult,
            boosterBonus,
            crashRefund,
            rescueBonus,
            debtAdded,
            subRow.id,
          ]
        );

        if (netResult !== 0) {
          await client.query(
            `INSERT INTO ledger_entries (
              id, room_code, team_id, stage, entry_type, amount, balance_after, description
            ) VALUES ($1, $2, $3, 'ROUND_3', 'ROUND_3_LEVERAGE', $4, $5, $6)`,
            [
              randomUUID(),
              cleanCode,
              teamRow.id,
              netResult,
              Math.max(0, openingCash + netResult),
              `Round 3 (${subRow.option_id}, ${outcome})`,
            ]
          );
        }

        if (boosterBonus > 0) {
          await client.query(
            `INSERT INTO ledger_entries (
              id, room_code, team_id, stage, entry_type, amount, balance_after, description
            ) VALUES ($1, $2, $3, 'ROUND_3', 'INCOME_BOOSTER', $4, $5, 'Income Booster (+10% of Round 3 profit)')`,
            [
              randomUUID(),
              cleanCode,
              teamRow.id,
              boosterBonus,
              cashAfterDebtFloor,
            ]
          );
        }

        if (crashRefund > 0) {
          await client.query(
            `INSERT INTO ledger_entries (
              id, room_code, team_id, stage, entry_type, amount, balance_after, description
            ) VALUES ($1, $2, $3, 'ROUND_3', 'CRASH_INSURANCE', $4, $5, 'Crash Insurance (25% loss refund)')`,
            [
              randomUUID(),
              cleanCode,
              teamRow.id,
              crashRefund,
              cashAfterDebtFloor,
            ]
          );
        }

        if (rescueBonus > 0) {
          await client.query(
            `INSERT INTO ledger_entries (
              id, room_code, team_id, stage, entry_type, amount, balance_after, description
            ) VALUES ($1, $2, $3, 'ROUND_3', 'BANKRUPTCY_RESCUE', $4, $5, 'Bankruptcy Rescue (+₹10,000; debt remains)')`,
            [randomUUID(), cleanCode, teamRow.id, rescueBonus, finalCash]
          );
        }

        settledTeams.push({
          team: mapTeamRow(updatedTeamRes.rows[0]),
          submission: mapRound3Row(updatedSubRes.rows[0]),
        });
      }

      const updatedRoomRes = await client.query<PgRoomRow>(
        `UPDATE rooms SET round3_settled = TRUE, round3_outcome = $1 WHERE code = $2 RETURNING *`,
        [outcome, cleanCode]
      );
      const countRes = await client.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM teams WHERE room_code = $1`,
        [cleanCode]
      );

      await client.query('COMMIT');

      return {
        room: mapRoomRow(updatedRoomRes.rows[0], Number(countRes.rows[0].total)),
        settledTeams,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getRound4Submission(
    roomCode: string,
    teamId: string
  ): Promise<Round4SubmissionRecord | null> {
    const cleanCode = normalizeRoomCode(roomCode);
    const res = await this.pool.query<PgRound4Row>(
      `SELECT * FROM round4_submissions WHERE room_code = $1 AND team_id = $2`,
      [cleanCode, teamId]
    );
    return res.rows[0] ? mapRound4Row(res.rows[0]) : null;
  }

  async submitRound4(
    roomCode: string,
    clientSessionId: string,
    allocation: Round4Allocation,
    insurancePlan: Round4InsurancePlan
  ): Promise<{
    submission: Round4SubmissionRecord;
    round4SubmittedCount: number;
  }> {
    const cleanCode = normalizeRoomCode(roomCode);
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const roomRes = await client.query<PgRoomRow>(
        `SELECT * FROM rooms WHERE code = $1`,
        [cleanCode]
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', 'Room not found.');
      }
      if (roomRow.stage !== 'ROUND_4') {
        throw new StoreError(
          403,
          'STAGE_LOCKED',
          'Round 4 is not currently accepting allocations.'
        );
      }
      if (roomRow.round4_settled) {
        throw new StoreError(
          403,
          'ROUND4_SETTLED',
          'Round 4 has already been settled by the organiser.'
        );
      }

      const teamRes = await client.query<PgTeamRow>(
        `SELECT * FROM teams WHERE room_code = $1 AND client_session_id = $2 FOR UPDATE`,
        [cleanCode, clientSessionId]
      );
      const teamRow = teamRes.rows[0];
      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const existingRes = await client.query<PgRound4Row>(
        `SELECT * FROM round4_submissions WHERE room_code = $1 AND team_id = $2`,
        [cleanCode, teamRow.id]
      );
      if (existingRes.rows[0]) {
        if (
          existingRes.rows[0].insurance_plan === insurancePlan &&
          JSON.stringify(existingRes.rows[0].allocation_json) ===
            JSON.stringify(allocation)
        ) {
          const countRes = await client.query<{ total: string }>(
            `SELECT COUNT(*) AS total FROM round4_submissions WHERE room_code = $1`,
            [cleanCode]
          );
          await client.query('COMMIT');
          return {
            submission: mapRound4Row(existingRes.rows[0]),
            round4SubmittedCount: Number(countRes.rows[0].total),
          };
        }
        throw new StoreError(
          409,
          'ROUND4_ALREADY_SUBMITTED',
          'Your Round 4 portfolio is already locked and cannot be changed.'
        );
      }

      const totalAllocated =
        allocation.stable +
        allocation.growth +
        allocation.highRisk +
        allocation.cash;

      if (totalAllocated !== teamRow.cash) {
        throw new StoreError(
          400,
          'ALLOCATION_MISMATCH',
          `Total allocation (₹${totalAllocated.toLocaleString('en-IN')}) must equal your available cash (₹${teamRow.cash.toLocaleString('en-IN')}).`
        );
      }

      const investedAmount =
        allocation.stable + allocation.growth + allocation.highRisk;
      const subId = randomUUID();

      const insertRes = await client.query<PgRound4Row>(
        `INSERT INTO round4_submissions (
          id, room_code, team_id, allocation_json, insurance_plan,
          invested_amount, gross_result, insurance_premium, insurance_refund,
          booster_bonus, crash_refund, rescue_bonus, net_result, debt_added, settled
        ) VALUES ($1, $2, $3, $4::jsonb, $5, $6, 0, 0, 0, 0, 0, 0, 0, 0, FALSE)
        RETURNING *`,
        [
          subId,
          cleanCode,
          teamRow.id,
          JSON.stringify(allocation),
          insurancePlan,
          investedAmount,
        ]
      );

      const countRes = await client.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM round4_submissions WHERE room_code = $1`,
        [cleanCode]
      );

      await client.query('COMMIT');

      return {
        submission: mapRound4Row(insertRes.rows[0]),
        round4SubmittedCount: Number(countRes.rows[0].total),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async settleRound4(
    code: string,
    market: Round4MarketCondition
  ): Promise<{
    room: RoomRecord;
    settledTeams: Array<{
      team: TeamRecord;
      submission: Round4SubmissionRecord;
    }>;
  }> {
    const cleanCode = normalizeRoomCode(code);
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const roomRes = await client.query<PgRoomRow>(
        `SELECT * FROM rooms WHERE code = $1 FOR UPDATE`,
        [cleanCode]
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', `Room "${cleanCode}" not found.`);
      }
      if (roomRow.round4_settled) {
        throw new StoreError(
          409,
          'ROUND4_ALREADY_SETTLED',
          'Round 4 has already been settled.'
        );
      }

      const subRes = await client.query<PgRound4Row>(
        `SELECT * FROM round4_submissions WHERE room_code = $1 FOR UPDATE`,
        [cleanCode]
      );

      const settledTeams: Array<{
        team: TeamRecord;
        submission: Round4SubmissionRecord;
      }> = [];

      for (const subRow of subRes.rows) {
        const teamRes = await client.query<PgTeamRow>(
          `SELECT * FROM teams WHERE id = $1 FOR UPDATE`,
          [subRow.team_id]
        );
        const teamRow = teamRes.rows[0];

        const openingCash = teamRow.cash;
        const evalRes = evaluateRound4Outcome(
          subRow.allocation_json,
          subRow.insurance_plan,
          market
        );

        const boosterBonus =
          teamRow.product_type === 'INCOME_BOOSTER' &&
          evalRes.afterPlanResult > 0
            ? Math.round(evalRes.afterPlanResult * 0.1)
            : 0;

        const crashRefund =
          teamRow.product_type === 'CRASH_INSURANCE' &&
          evalRes.remainingLoss > 0.4 * openingCash
            ? Math.min(20_000, Math.round(evalRes.remainingLoss * 0.25))
            : 0;

        const rawCash =
          openingCash + evalRes.afterPlanResult + boosterBonus + crashRefund;
        const debtAdded = rawCash < 0 ? -rawCash : 0;
        const cashAfterDebtFloor = Math.max(0, rawCash);

        const rescueTriggered =
          teamRow.product_type === 'BANKRUPTCY_RESCUE' &&
          !teamRow.bankruptcy_used &&
          rawCash <= 0;
        const rescueBonus = rescueTriggered ? 10_000 : 0;

        const finalCash = cashAfterDebtFloor + rescueBonus;
        const finalDebt = teamRow.debt + debtAdded;
        const netResult =
          evalRes.afterPlanResult + boosterBonus + crashRefund + rescueBonus;

        const updatedTeamRes = await client.query<PgTeamRow>(
          `UPDATE teams SET cash = $1, debt = $2, bankruptcy_used = $3 WHERE id = $4 RETURNING *`,
          [
            finalCash,
            finalDebt,
            rescueTriggered ? true : teamRow.bankruptcy_used,
            teamRow.id,
          ]
        );

        const updatedSubRes = await client.query<PgRound4Row>(
          `UPDATE round4_submissions
           SET gross_result = $1, insurance_premium = $2, insurance_refund = $3,
               booster_bonus = $4, crash_refund = $5, rescue_bonus = $6,
               net_result = $7, debt_added = $8, settled = TRUE
           WHERE id = $9
           RETURNING *`,
          [
            evalRes.grossResult,
            evalRes.insurancePremium,
            evalRes.insuranceRefund,
            boosterBonus,
            crashRefund,
            rescueBonus,
            netResult,
            debtAdded,
            subRow.id,
          ]
        );

        await client.query(
          `INSERT INTO ledger_entries (
            id, room_code, team_id, stage, entry_type, amount, balance_after, description
          ) VALUES ($1, $2, $3, 'ROUND_4', 'ROUND_4_PORTFOLIO', $4, $5, $6)`,
          [
            randomUUID(),
            cleanCode,
            teamRow.id,
            evalRes.afterPlanResult,
            Math.max(0, openingCash + evalRes.afterPlanResult),
            `Round 4 (${market}, ${subRow.insurance_plan})`,
          ]
        );

        if (boosterBonus > 0) {
          await client.query(
            `INSERT INTO ledger_entries (
              id, room_code, team_id, stage, entry_type, amount, balance_after, description
            ) VALUES ($1, $2, $3, 'ROUND_4', 'INCOME_BOOSTER', $4, $5, 'Income Booster (+10% of Round 4 profit)')`,
            [
              randomUUID(),
              cleanCode,
              teamRow.id,
              boosterBonus,
              cashAfterDebtFloor,
            ]
          );
        }

        if (crashRefund > 0) {
          await client.query(
            `INSERT INTO ledger_entries (
              id, room_code, team_id, stage, entry_type, amount, balance_after, description
            ) VALUES ($1, $2, $3, 'ROUND_4', 'CRASH_INSURANCE', $4, $5, 'Product Market Crash Insurance (25% refund)')`,
            [
              randomUUID(),
              cleanCode,
              teamRow.id,
              crashRefund,
              cashAfterDebtFloor,
            ]
          );
        }

        if (rescueBonus > 0) {
          await client.query(
            `INSERT INTO ledger_entries (
              id, room_code, team_id, stage, entry_type, amount, balance_after, description
            ) VALUES ($1, $2, $3, 'ROUND_4', 'BANKRUPTCY_RESCUE', $4, $5, 'Bankruptcy Rescue (+₹10,000)')`,
            [randomUUID(), cleanCode, teamRow.id, rescueBonus, finalCash]
          );
        }

        settledTeams.push({
          team: mapTeamRow(updatedTeamRes.rows[0]),
          submission: mapRound4Row(updatedSubRes.rows[0]),
        });
      }

      const updatedRoomRes = await client.query<PgRoomRow>(
        `UPDATE rooms SET round4_settled = TRUE, round4_outcome = $1 WHERE code = $2 RETURNING *`,
        [market, cleanCode]
      );
      const countRes = await client.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM teams WHERE room_code = $1`,
        [cleanCode]
      );

      await client.query('COMMIT');

      return {
        room: mapRoomRow(updatedRoomRes.rows[0], Number(countRes.rows[0].total)),
        settledTeams,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async awardBonus(
    roomCode: string,
    teamId: string,
    amount: number,
    label: string
  ): Promise<{ team: TeamRecord }> {
    const cleanCode = normalizeRoomCode(roomCode);
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const roomRes = await client.query<{ stage: RoomStage }>(
        `SELECT stage FROM rooms WHERE code = $1`,
        [cleanCode]
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', 'Room not found.');
      }

      const teamRes = await client.query<PgTeamRow>(
        `SELECT * FROM teams WHERE room_code = $1 AND id = $2 FOR UPDATE`,
        [cleanCode, teamId]
      );
      const teamRow = teamRes.rows[0];
      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team not found.');
      }

      if (teamRow.cash + amount < 0) {
        throw new StoreError(
          400,
          'INSUFFICIENT_CASH',
          `${teamRow.team_code} does not have enough cash for a ₹${Math.abs(amount).toLocaleString('en-IN')} bonus stake.`
        );
      }

      const nextCash = teamRow.cash + amount;
      const updatedRes = await client.query<PgTeamRow>(
        `UPDATE teams SET cash = $1 WHERE id = $2 RETURNING *`,
        [nextCash, teamRow.id]
      );

      await client.query(
        `INSERT INTO ledger_entries (
          id, room_code, team_id, stage, entry_type, amount, balance_after, description
        ) VALUES ($1, $2, $3, $4, 'BONUS_CHALLENGE', $5, $6, $7)`,
        [
          randomUUID(),
          cleanCode,
          teamRow.id,
          roomRow.stage,
          amount,
          nextCash,
          label,
        ]
      );

      await client.query('COMMIT');
      return { team: mapTeamRow(updatedRes.rows[0]) };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getBonus1Play(
    roomCode: string,
    teamId: string
  ): Promise<Bonus1PlayRecord | null> {
    const cleanCode = normalizeRoomCode(roomCode);
    const res = await this.pool.query<PgBonus1PlayRow>(
      `SELECT * FROM bonus1_plays WHERE room_code = $1 AND team_id = $2`,
      [cleanCode, teamId]
    );
    return res.rows[0] ? mapBonus1Row(res.rows[0]) : null;
  }

  async enterBonus1(
    roomCode: string,
    clientSessionId: string,
    action: 'PARTICIPATE' | 'WALK_AWAY'
  ): Promise<{ play: Bonus1PlayRecord; team: TeamRecord }> {
    const cleanCode = normalizeRoomCode(roomCode);
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const roomRes = await client.query<{ stage: RoomStage }>(
        `SELECT stage FROM rooms WHERE code = $1 FOR UPDATE`,
        [cleanCode]
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', 'Room not found.');
      }
      if (roomRow.stage !== 'BONUS_1') {
        throw new StoreError(
          400,
          'INVALID_STAGE',
          'Bonus 1 challenge is only open during Bonus Break 1.'
        );
      }

      const teamRes = await client.query<PgTeamRow>(
        `SELECT * FROM teams WHERE room_code = $1 AND client_session_id = $2 FOR UPDATE`,
        [cleanCode, clientSessionId]
      );
      const teamRow = teamRes.rows[0];
      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const existingRes = await client.query<PgBonus1PlayRow>(
        `SELECT * FROM bonus1_plays WHERE room_code = $1 AND team_id = $2`,
        [cleanCode, teamRow.id]
      );
      if (existingRes.rows[0]) {
        throw new StoreError(
          409,
          'BONUS1_ALREADY_ENTERED',
          'Your team has already locked its Bonus 1 choice.'
        );
      }

      const playId = randomUUID();

      if (action === 'WALK_AWAY') {
        const insertedRes = await client.query<PgBonus1PlayRow>(
          `INSERT INTO bonus1_plays (
            id, room_code, team_id, status, participant_number, entry_fee,
            dice_json, is_winner, revealed_count, payout, completed
          ) VALUES ($1, $2, $3, 'WALKED_AWAY', NULL, 0, '[1,2,3]'::jsonb, FALSE, 0, 0, TRUE)
          RETURNING *`,
          [playId, cleanCode, teamRow.id]
        );
        await client.query('COMMIT');
        return {
          play: mapBonus1Row(insertedRes.rows[0]),
          team: mapTeamRow(teamRow),
        };
      }

      if (teamRow.cash < BONUS1_ENTRY_FEE) {
        throw new StoreError(
          400,
          'INSUFFICIENT_CASH',
          `You need at least ₹${BONUS1_ENTRY_FEE.toLocaleString('en-IN')} cash to participate in Bonus 1.`
        );
      }

      const nextCash = teamRow.cash - BONUS1_ENTRY_FEE;
      const updatedTeamRes = await client.query<PgTeamRow>(
        `UPDATE teams SET cash = $1 WHERE id = $2 RETURNING *`,
        [nextCash, teamRow.id]
      );

      await client.query(
        `INSERT INTO ledger_entries (
          id, room_code, team_id, stage, entry_type, amount, balance_after, description
        ) VALUES ($1, $2, $3, 'BONUS_1', 'BONUS_CHALLENGE', $4, $5, $6)`,
        [
          randomUUID(),
          cleanCode,
          teamRow.id,
          -BONUS1_ENTRY_FEE,
          nextCash,
          'Bonus 1 Entry Fee — Triple Dice Jackpot',
        ]
      );

      const maxRes = await client.query<{ max_num: string | number }>(
        `SELECT COALESCE(MAX(participant_number), 0) AS max_num
         FROM bonus1_plays
         WHERE room_code = $1 AND status = 'PARTICIPATING'`,
        [cleanCode]
      );
      const participantNumber = Number(maxRes.rows[0]?.max_num ?? 0) + 1;
      const zeroIdx = participantNumber - 1;
      const blockIndex = Math.floor(zeroIdx / BONUS1_BLOCK_SIZE);
      const slotInBlock = zeroIdx % BONUS1_BLOCK_SIZE;

      const chosenSlot = randomInt(0, BONUS1_BLOCK_SIZE);
      await client.query(
        `INSERT INTO bonus1_blocks (room_code, block_index, winning_slot)
         VALUES ($1, $2, $3)
         ON CONFLICT (room_code, block_index) DO NOTHING`,
        [cleanCode, blockIndex, chosenSlot]
      );
      const blockRes = await client.query<{ winning_slot: number }>(
        `SELECT winning_slot FROM bonus1_blocks WHERE room_code = $1 AND block_index = $2`,
        [cleanCode, blockIndex]
      );
      const isWinner = slotInBlock === blockRes.rows[0].winning_slot;
      const dice = generateBonus1Dice(isWinner);

      const insertedRes = await client.query<PgBonus1PlayRow>(
        `INSERT INTO bonus1_plays (
          id, room_code, team_id, status, participant_number, entry_fee,
          dice_json, is_winner, revealed_count, payout, completed
        ) VALUES ($1, $2, $3, 'PARTICIPATING', $4, $5, $6::jsonb, $7, 0, 0, FALSE)
        RETURNING *`,
        [
          playId,
          cleanCode,
          teamRow.id,
          participantNumber,
          BONUS1_ENTRY_FEE,
          JSON.stringify(dice),
          isWinner,
        ]
      );

      await client.query('COMMIT');
      return {
        play: mapBonus1Row(insertedRes.rows[0]),
        team: mapTeamRow(updatedTeamRes.rows[0]),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async rollBonus1(
    roomCode: string,
    clientSessionId: string
  ): Promise<{ play: Bonus1PlayRecord; team: TeamRecord }> {
    const cleanCode = normalizeRoomCode(roomCode);
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const roomRes = await client.query<{ stage: RoomStage }>(
        `SELECT stage FROM rooms WHERE code = $1`,
        [cleanCode]
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', 'Room not found.');
      }
      if (roomRow.stage !== 'BONUS_1') {
        throw new StoreError(
          400,
          'INVALID_STAGE',
          'Bonus 1 dice rolling is only active during Bonus Break 1.'
        );
      }

      const teamRes = await client.query<PgTeamRow>(
        `SELECT * FROM teams WHERE room_code = $1 AND client_session_id = $2 FOR UPDATE`,
        [cleanCode, clientSessionId]
      );
      const teamRow = teamRes.rows[0];
      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const playRes = await client.query<PgBonus1PlayRow>(
        `SELECT * FROM bonus1_plays WHERE room_code = $1 AND team_id = $2 FOR UPDATE`,
        [cleanCode, teamRow.id]
      );
      const existing = playRes.rows[0];
      if (!existing || existing.status !== 'PARTICIPATING') {
        throw new StoreError(
          400,
          'BONUS1_NOT_ENTERED',
          'Choose Participate before rolling the die.'
        );
      }

      if (existing.completed || existing.revealed_count >= 3) {
        await client.query('COMMIT');
        return { play: mapBonus1Row(existing), team: mapTeamRow(teamRow) };
      }

      const nextRevealed = existing.revealed_count + 1;
      const isFinalRoll = nextRevealed >= 3;
      const payout = isFinalRoll && existing.is_winner ? BONUS1_PAYOUT : 0;

      const updatedPlayRes = await client.query<PgBonus1PlayRow>(
        `UPDATE bonus1_plays
         SET revealed_count = $1, payout = $2, completed = $3
         WHERE id = $4
         RETURNING *`,
        [nextRevealed, payout, isFinalRoll, existing.id]
      );

      let updatedTeamRow = teamRow;
      if (payout > 0) {
        const nextCash = teamRow.cash + payout;
        const updatedTeamRes = await client.query<PgTeamRow>(
          `UPDATE teams SET cash = $1 WHERE id = $2 RETURNING *`,
          [nextCash, teamRow.id]
        );
        updatedTeamRow = updatedTeamRes.rows[0];
        await client.query(
          `INSERT INTO ledger_entries (
            id, room_code, team_id, stage, entry_type, amount, balance_after, description
          ) VALUES ($1, $2, $3, 'BONUS_1', 'BONUS_CHALLENGE', $4, $5, $6)`,
          [
            randomUUID(),
            cleanCode,
            teamRow.id,
            payout,
            nextCash,
            'Bonus 1 Win — Triple Dice Jackpot (₹2,500 Payout)',
          ]
        );
      }

      await client.query('COMMIT');
      return {
        play: mapBonus1Row(updatedPlayRes.rows[0]),
        team: mapTeamRow(updatedTeamRow),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  private mapFinalBonusRow(row: {
    id: string;
    room_code: string;
    team_id: string;
    questions_json: FinalBonusQuestion[];
    review_json: FinalBonusReviewItem[];
    started_at: Date | string;
    expires_at: Date | string;
    finished_at: Date | string | null;
    attempted_count: number;
    correct_count: number;
    reward: number;
    completed: boolean;
  }): FinalBonusPlayRecord {
    return {
      id: row.id,
      roomCode: row.room_code,
      teamId: row.team_id,
      questions: row.questions_json,
      review: row.review_json,
      startedAt: toIso(row.started_at),
      expiresAt: toIso(row.expires_at),
      finishedAt: row.finished_at ? toIso(row.finished_at) : null,
      attemptedCount: row.attempted_count,
      correctCount: row.correct_count,
      reward: row.reward,
      completed: row.completed,
    };
  }

  async getFinalBonusPlay(
    roomCode: string,
    teamId: string
  ): Promise<FinalBonusPlayRecord | null> {
    const cleanCode = normalizeRoomCode(roomCode);
    const res = await this.pool.query<
      Parameters<PostgresRoomStore['mapFinalBonusRow']>[0]
    >(
      `SELECT * FROM final_bonus_plays WHERE room_code = $1 AND team_id = $2`,
      [cleanCode, teamId]
    );
    return res.rows[0] ? this.mapFinalBonusRow(res.rows[0]) : null;
  }

  async startFinalBonus(
    roomCode: string,
    clientSessionId: string
  ): Promise<{ play: FinalBonusPlayRecord; team: TeamRecord }> {
    const cleanCode = normalizeRoomCode(roomCode);
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const roomRes = await client.query<{ stage: RoomStage }>(
        `SELECT stage FROM rooms WHERE code = $1`,
        [cleanCode]
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', 'Room not found.');
      }
      if (roomRow.stage !== 'FINAL_BONUS') {
        throw new StoreError(
          400,
          'INVALID_STAGE',
          'Final Bonus Fast Fingers is only open during the Final Bonus stage.'
        );
      }

      const teamRes = await client.query<PgTeamRow>(
        `SELECT * FROM teams WHERE room_code = $1 AND client_session_id = $2 FOR UPDATE`,
        [cleanCode, clientSessionId]
      );
      const teamRow = teamRes.rows[0];
      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const existingRes = await client.query<
        Parameters<PostgresRoomStore['mapFinalBonusRow']>[0]
      >(
        `SELECT * FROM final_bonus_plays WHERE room_code = $1 AND team_id = $2 FOR UPDATE`,
        [cleanCode, teamRow.id]
      );
      if (existingRes.rows[0]) {
        await client.query('COMMIT');
        return {
          play: this.mapFinalBonusRow(existingRes.rows[0]),
          team: mapTeamRow(teamRow),
        };
      }

      const nowMs = Date.now();
      const startedAt = new Date(nowMs).toISOString();
      const expiresAt = new Date(nowMs + FINAL_BONUS_DURATION_MS).toISOString();
      const questions = generateFinalBonusQuestions();
      const playId = randomUUID();

      const insertedRes = await client.query<
        Parameters<PostgresRoomStore['mapFinalBonusRow']>[0]
      >(
        `INSERT INTO final_bonus_plays (
          id, room_code, team_id, questions_json, review_json,
          started_at, expires_at, finished_at, attempted_count, correct_count, reward, completed
        ) VALUES ($1, $2, $3, $4::jsonb, '[]'::jsonb, $5, $6, NULL, 0, 0, 0, FALSE)
        RETURNING *`,
        [
          playId,
          cleanCode,
          teamRow.id,
          JSON.stringify(questions),
          startedAt,
          expiresAt,
        ]
      );

      await client.query('COMMIT');
      return {
        play: this.mapFinalBonusRow(insertedRes.rows[0]),
        team: mapTeamRow(teamRow),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async finishFinalBonus(
    roomCode: string,
    clientSessionId: string,
    responses: FinalBonusResponseItem[]
  ): Promise<{ play: FinalBonusPlayRecord; team: TeamRecord }> {
    const cleanCode = normalizeRoomCode(roomCode);
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const roomRes = await client.query<{ stage: RoomStage }>(
        `SELECT stage FROM rooms WHERE code = $1`,
        [cleanCode]
      );
      if (!roomRes.rows[0]) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', 'Room not found.');
      }

      const teamRes = await client.query<PgTeamRow>(
        `SELECT * FROM teams WHERE room_code = $1 AND client_session_id = $2 FOR UPDATE`,
        [cleanCode, clientSessionId]
      );
      const teamRow = teamRes.rows[0];
      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const existingRes = await client.query<
        Parameters<PostgresRoomStore['mapFinalBonusRow']>[0]
      >(
        `SELECT * FROM final_bonus_plays WHERE room_code = $1 AND team_id = $2 FOR UPDATE`,
        [cleanCode, teamRow.id]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new StoreError(
          400,
          'FINAL_BONUS_NOT_STARTED',
          'Start the 60-second Fast Fingers sprint before submitting.'
        );
      }

      if (existing.completed) {
        await client.query('COMMIT');
        return {
          play: this.mapFinalBonusRow(existing),
          team: mapTeamRow(teamRow),
        };
      }

      const graded = gradeFinalBonusResponses(existing.questions_json, responses);
      const finishedAt = new Date().toISOString();

      const updatedPlayRes = await client.query<
        Parameters<PostgresRoomStore['mapFinalBonusRow']>[0]
      >(
        `UPDATE final_bonus_plays
         SET review_json = $1::jsonb, finished_at = $2, attempted_count = $3, correct_count = $4, reward = $5, completed = TRUE
         WHERE id = $6
         RETURNING *`,
        [
          JSON.stringify(graded.review),
          finishedAt,
          graded.attemptedCount,
          graded.correctCount,
          graded.reward,
          existing.id,
        ]
      );

      let updatedTeamRow = teamRow;
      if (graded.reward > 0) {
        const nextCash = teamRow.cash + graded.reward;
        const updatedTeamRes = await client.query<PgTeamRow>(
          `UPDATE teams SET cash = $1 WHERE id = $2 RETURNING *`,
          [nextCash, teamRow.id]
        );
        updatedTeamRow = updatedTeamRes.rows[0];
        await client.query(
          `INSERT INTO ledger_entries (
            id, room_code, team_id, stage, entry_type, amount, balance_after, description
          ) VALUES ($1, $2, $3, 'FINAL_BONUS', 'BONUS_CHALLENGE', $4, $5, $6)`,
          [
            randomUUID(),
            cleanCode,
            teamRow.id,
            graded.reward,
            nextCash,
            `Final Bonus Fast Fingers (${graded.correctCount} correct × ₹100)`,
          ]
        );
      }

      await client.query('COMMIT');
      return {
        play: this.mapFinalBonusRow(updatedPlayRes.rows[0]),
        team: mapTeamRow(updatedTeamRow),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async finalizeRoom(code: string): Promise<{
    room: RoomRecord;
    leaderboard: LeaderboardEntry[];
  }> {
    const cleanCode = normalizeRoomCode(code);
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const roomRes = await client.query<PgRoomRow>(
        `SELECT * FROM rooms WHERE code = $1 FOR UPDATE`,
        [cleanCode]
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', `Room "${cleanCode}" not found.`);
      }

      if (!roomRow.finalized) {
        const fdRes = await client.query<PgTeamRow>(
          `SELECT * FROM teams WHERE room_code = $1 AND fixed_deposit > 0`,
          [cleanCode]
        );
        for (const t of fdRes.rows) {
          await client.query(
            `INSERT INTO ledger_entries (
              id, room_code, team_id, stage, entry_type, amount, balance_after, description
            ) VALUES ($1, $2, $3, 'FINISHED', 'FD_MATURITY', $4, $5, 'Fixed Deposit maturity value added to Final Net Worth')`,
            [
              randomUUID(),
              cleanCode,
              t.id,
              FIXED_DEPOSIT_MATURITY,
              t.cash + FIXED_DEPOSIT_MATURITY,
            ]
          );
        }

        await client.query(
          `UPDATE rooms SET stage = 'FINISHED', is_open = FALSE, finalized = TRUE WHERE code = $1`,
          [cleanCode]
        );
      }

      const updatedRoomRes = await client.query<PgRoomRow>(
        `SELECT * FROM rooms WHERE code = $1`,
        [cleanCode]
      );
      const countRes = await client.query<{ total: string }>(
        `SELECT COUNT(*) AS total FROM teams WHERE room_code = $1`,
        [cleanCode]
      );

      await client.query('COMMIT');

      const leaderboard = await this.getLeaderboard(cleanCode);
      return {
        room: mapRoomRow(updatedRoomRes.rows[0], Number(countRes.rows[0].total)),
        leaderboard,
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getLeaderboard(code: string): Promise<LeaderboardEntry[]> {
    const cleanCode = normalizeRoomCode(code);
    const res = await this.pool.query<PgTeamRow>(
      `SELECT * FROM teams WHERE room_code = $1`,
      [cleanCode]
    );

    const ranked = res.rows
      .map((row) => {
        const { fdMaturityValue, finalNetWorth } = computeNetWorth(
          row.cash,
          row.fixed_deposit,
          row.debt
        );
        return {
          teamId: row.id,
          teamCode: row.team_code,
          teamName: row.team_name,
          availableCash: row.cash,
          fdMaturityValue,
          outstandingDebt: row.debt,
          finalNetWorth,
        };
      })
      .sort((a, b) => {
        if (b.finalNetWorth !== a.finalNetWorth) {
          return b.finalNetWorth - a.finalNetWorth;
        }
        if (b.availableCash !== a.availableCash) {
          return b.availableCash - a.availableCash;
        }
        return a.teamCode.localeCompare(b.teamCode);
      });

    return ranked.map((entry, idx) => ({
      rank: idx + 1,
      ...entry,
    }));
  }

  async listOrganiserTeams(roomCode: string): Promise<{
    room: RoomRecord;
    teams: OrganiserTeamSummary[];
    productSubmittedCount: number;
    round1SubmittedCount: number;
    round2SubmittedCount: number;
    round3SubmittedCount: number;
    round4SubmittedCount: number;
    bonus1Stats: Bonus1AdminStats;
    finalBonusStats: FinalBonusAdminStats;
  }> {
    const cleanCode = normalizeRoomCode(roomCode);
    const room = await this.getRoom(cleanCode);
    if (!room) {
      throw new StoreError(404, 'ROOM_NOT_FOUND', `Room "${cleanCode}" not found.`);
    }

    const res = await this.pool.query<{
      id: string;
      team_code: string;
      team_name: string;
      players_json: string[];
      cash: number;
      fixed_deposit: number;
      debt: number;
      product_type: ProductType;
      product_locked: boolean;
      created_at: Date | string;
      round1_profit: number | null;
      round1_booster: number | null;
      round1_submitted: boolean;
      round2_option: Round2Option | null;
      round2_net: number | null;
      round2_booster: number | null;
      round2_crash: number | null;
      round2_rescue: number | null;
      round2_submitted: boolean;
      round3_option: Round3LoanOption | null;
      round3_net: number | null;
      round3_booster: number | null;
      round3_crash: number | null;
      round3_rescue: number | null;
      round3_submitted: boolean;
      round4_plan: Round4InsurancePlan | null;
      round4_net: number | null;
      round4_submitted: boolean;
    }>(
      `SELECT
         t.id, t.team_code, t.team_name, t.players_json, t.cash,
         t.fixed_deposit, t.debt, t.product_type, t.product_locked, t.created_at,
         r1.total_profit AS round1_profit,
         r1.booster_bonus AS round1_booster,
         (r1.id IS NOT NULL) AS round1_submitted,
         r2.option_id AS round2_option,
         r2.net_result AS round2_net,
         r2.booster_bonus AS round2_booster,
         r2.crash_refund AS round2_crash,
         r2.rescue_bonus AS round2_rescue,
         (r2.id IS NOT NULL) AS round2_submitted,
         r3.option_id AS round3_option,
         r3.net_result AS round3_net,
         r3.booster_bonus AS round3_booster,
         r3.crash_refund AS round3_crash,
         r3.rescue_bonus AS round3_rescue,
         (r3.id IS NOT NULL) AS round3_submitted,
         r4.insurance_plan AS round4_plan,
         r4.net_result AS round4_net,
         (r4.id IS NOT NULL) AS round4_submitted
       FROM teams t
       LEFT JOIN round1_submissions r1
         ON r1.team_id = t.id AND r1.room_code = t.room_code
       LEFT JOIN round2_submissions r2
         ON r2.team_id = t.id AND r2.room_code = t.room_code
       LEFT JOIN round3_submissions r3
         ON r3.team_id = t.id AND r3.room_code = t.room_code
       LEFT JOIN round4_submissions r4
         ON r4.team_id = t.id AND r4.room_code = t.room_code
       WHERE t.room_code = $1
       ORDER BY t.team_number ASC`,
      [cleanCode]
    );

    const teams: OrganiserTeamSummary[] = res.rows.map((row) => ({
      id: row.id,
      teamCode: row.team_code,
      teamName: row.team_name,
      playerCount: row.players_json.length,
      cash: row.cash,
      fixedDeposit: row.fixed_deposit,
      debt: row.debt,
      finalNetWorth: computeNetWorth(
        row.cash,
        row.fixed_deposit,
        row.debt
      ).finalNetWorth,
      productType: row.product_type,
      productLocked: row.product_locked,
      round1Submitted: row.round1_submitted,
      round1Profit:
        row.round1_profit !== null
          ? row.round1_profit + (row.round1_booster ?? 0)
          : null,
      round2Submitted: row.round2_submitted,
      round2Option: row.round2_option,
      round2Net:
        row.round2_net !== null
          ? row.round2_net +
            (row.round2_booster ?? 0) +
            (row.round2_crash ?? 0) +
            (row.round2_rescue ?? 0)
          : null,
      round3Submitted: row.round3_submitted,
      round3Option: row.round3_option,
      round3Net:
        row.round3_net !== null
          ? row.round3_net +
            (row.round3_booster ?? 0) +
            (row.round3_crash ?? 0) +
            (row.round3_rescue ?? 0)
          : null,
      round4Submitted: row.round4_submitted,
      round4Plan: row.round4_plan,
      round4Net: row.round4_net,
      createdAt: toIso(row.created_at),
    }));

    const bonus1Res = await this.pool.query<{
      status: Bonus1Status;
      is_winner: boolean;
      completed: boolean;
      dice_json: [number, number, number];
      team_code: string;
      team_name: string;
    }>(
      `SELECT b.status, b.is_winner, b.completed, b.dice_json, t.team_code, t.team_name
       FROM bonus1_plays b
       JOIN teams t ON t.id = b.team_id
       WHERE b.room_code = $1
       ORDER BY b.participant_number ASC`,
      [cleanCode]
    );

    const bonus1Rows = bonus1Res.rows;
    const bonus1Stats: Bonus1AdminStats = {
      participatingCount: bonus1Rows.filter(
        (r) => r.status === 'PARTICIPATING'
      ).length,
      walkedAwayCount: bonus1Rows.filter((r) => r.status === 'WALKED_AWAY')
        .length,
      completedCount: bonus1Rows.filter(
        (r) => r.status === 'PARTICIPATING' && r.completed
      ).length,
      winnersCount: bonus1Rows.filter((r) => r.is_winner && r.completed).length,
      winners: bonus1Rows
        .filter((r) => r.is_winner && r.completed)
        .map((r) => ({
          teamCode: r.team_code,
          teamName: r.team_name,
          dice: r.dice_json,
        })),
    };

    const finalBonusRes = await this.pool.query<{
      completed: boolean;
      correct_count: number;
      reward: number;
    }>(
      `SELECT completed, correct_count, reward
       FROM final_bonus_plays
       WHERE room_code = $1`,
      [cleanCode]
    );
    const fbRows = finalBonusRes.rows;
    const finalBonusStats: FinalBonusAdminStats = {
      startedCount: fbRows.length,
      completedCount: fbRows.filter((r) => r.completed).length,
      topCorrectCount: fbRows.reduce(
        (max, r) => (r.completed && r.correct_count > max ? r.correct_count : max),
        0
      ),
      totalRewardCredited: fbRows.reduce(
        (sum, r) => sum + (r.completed ? r.reward : 0),
        0
      ),
    };

    return {
      room,
      teams,
      productSubmittedCount: teams.filter((t) => t.productLocked).length,
      round1SubmittedCount: teams.filter((t) => t.round1Submitted).length,
      round2SubmittedCount: teams.filter((t) => t.round2Submitted).length,
      round3SubmittedCount: teams.filter((t) => t.round3Submitted).length,
      round4SubmittedCount: teams.filter((t) => t.round4Submitted).length,
      bonus1Stats,
      finalBonusStats,
    };
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}
