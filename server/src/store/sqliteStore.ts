import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomInt, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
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

interface SqliteTeamRow {
  id: string;
  room_code: string;
  team_number: number;
  team_code: string;
  team_name: string;
  players_json: string;
  client_session_id: string;
  cash: number;
  fixed_deposit: number;
  debt: number;
  product_type: ProductType;
  product_locked: number;
  bankruptcy_used: number;
  created_at: string;
}

interface SqliteRoomRow {
  code: string;
  stage: RoomStage;
  is_open: number;
  round1_level: Round1LevelId;
  round1_settled: number;
  round2_settled: number;
  round2_outcome_json: string | null;
  round3_settled: number;
  round3_outcome: Round3MarketOutcome | null;
  round4_settled: number;
  round4_outcome: Round4MarketCondition | null;
  finalized: number;
  created_at: string;
}

interface SqliteRound1Row {
  id: string;
  room_code: string;
  team_id: string;
  level: Round1LevelId;
  assignments_json: string;
  total_cost: number;
  deals_profit: number;
  bonus_profit: number;
  total_profit: number;
  booster_bonus: number;
  settled: number;
  created_at: string;
}

interface SqliteRound2Row {
  id: string;
  room_code: string;
  team_id: string;
  option_id: Round2Option;
  stake: number;
  won: number | null;
  outcome_json: string | null;
  net_result: number;
  booster_bonus: number;
  crash_refund: number;
  rescue_bonus: number;
  settled: number;
  created_at: string;
}

interface SqliteRound3Row {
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
  settled: number;
  created_at: string;
}

interface SqliteRound4Row {
  id: string;
  room_code: string;
  team_id: string;
  allocation_json: string;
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
  settled: number;
  created_at: string;
}

interface SqliteBonus1PlayRow {
  id: string;
  room_code: string;
  team_id: string;
  status: Bonus1Status;
  participant_number: number | null;
  entry_fee: number;
  dice_json: string;
  is_winner: number;
  revealed_count: number;
  payout: number;
  completed: number;
  created_at: string;
}

function mapTeamRow(row: SqliteTeamRow): TeamRecord {
  return {
    id: row.id,
    roomCode: row.room_code,
    teamNumber: row.team_number,
    teamCode: row.team_code,
    teamName: row.team_name,
    players: JSON.parse(row.players_json) as string[],
    clientSessionId: row.client_session_id,
    cash: row.cash,
    fixedDeposit: row.fixed_deposit,
    debt: row.debt,
    productType: row.product_type,
    productLocked: Boolean(row.product_locked),
    bankruptcyUsed: Boolean(row.bankruptcy_used),
    createdAt: row.created_at,
  };
}

function mapRoomRow(row: SqliteRoomRow, teamCount: number): RoomRecord {
  return {
    code: row.code,
    stage: row.stage,
    isOpen: Boolean(row.is_open),
    round1Level: row.round1_level,
    round1Settled: Boolean(row.round1_settled),
    round2Settled: Boolean(row.round2_settled),
    round2Outcome: row.round2_outcome_json
      ? (JSON.parse(row.round2_outcome_json) as Round2Outcome)
      : null,
    round3Settled: Boolean(row.round3_settled),
    round3Outcome: row.round3_outcome,
    round4Settled: Boolean(row.round4_settled),
    round4Outcome: row.round4_outcome,
    finalized: Boolean(row.finalized),
    teamCount,
    createdAt: row.created_at,
  };
}

function mapRound1Row(row: SqliteRound1Row): Round1SubmissionRecord {
  return {
    id: row.id,
    roomCode: row.room_code,
    teamId: row.team_id,
    level: row.level,
    assignments: JSON.parse(row.assignments_json) as DealAssignment[],
    totalCost: row.total_cost,
    dealsProfit: row.deals_profit,
    bonusProfit: row.bonus_profit,
    totalProfit: row.total_profit,
    boosterBonus: row.booster_bonus,
    settled: Boolean(row.settled),
    createdAt: row.created_at,
  };
}

function mapRound2Row(row: SqliteRound2Row): Round2SubmissionRecord {
  return {
    id: row.id,
    roomCode: row.room_code,
    teamId: row.team_id,
    optionId: row.option_id,
    stake: row.stake,
    won: row.won === null ? null : Boolean(row.won),
    playedOutcome: row.outcome_json
      ? (JSON.parse(row.outcome_json) as Round2TeamOutcome)
      : null,
    netResult: row.net_result,
    boosterBonus: row.booster_bonus,
    crashRefund: row.crash_refund,
    rescueBonus: row.rescue_bonus,
    settled: Boolean(row.settled),
    createdAt: row.created_at,
  };
}

function mapRound3Row(row: SqliteRound3Row): Round3SubmissionRecord {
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
    settled: Boolean(row.settled),
    createdAt: row.created_at,
  };
}

function mapRound4Row(row: SqliteRound4Row): Round4SubmissionRecord {
  return {
    id: row.id,
    roomCode: row.room_code,
    teamId: row.team_id,
    allocation: JSON.parse(row.allocation_json) as Round4Allocation,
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
    settled: Boolean(row.settled),
    createdAt: row.created_at,
  };
}

function mapBonus1Row(row: SqliteBonus1PlayRow): Bonus1PlayRecord {
  return {
    id: row.id,
    roomCode: row.room_code,
    teamId: row.team_id,
    status: row.status,
    participantNumber: row.participant_number,
    entryFee: row.entry_fee,
    dice: JSON.parse(row.dice_json) as [number, number, number],
    isWinner: Boolean(row.is_winner),
    revealedCount: row.revealed_count,
    payout: row.payout,
    completed: Boolean(row.completed),
    createdAt: row.created_at,
  };
}

function computeNetWorth(cash: number, fixedDeposit: number, debt: number) {
  const fdMaturityValue = fixedDeposit > 0 ? FIXED_DEPOSIT_MATURITY : 0;
  return {
    fdMaturityValue,
    finalNetWorth: cash + fdMaturityValue - debt,
  };
}

export class SqliteRoomStore implements RoomStore {
  public readonly driver = 'sqlite' as const;
  private db: DatabaseSync;

  constructor(dbPath: string) {
    mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.db.exec('PRAGMA foreign_keys = ON;');
  }

  private ensureColumn(table: string, column: string, alterSql: string) {
    const cols = this.db
      .prepare(`PRAGMA table_info(${table})`)
      .all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === column)) {
      this.db.exec(alterSql);
    }
  }

  async init(defaultRoomCode: string): Promise<void> {
    // Switching a brand-new DB to WAL can momentarily return SQLITE_BUSY if two processes start together
    for (let attempt = 0; attempt < 15; attempt += 1) {
      try {
        this.db.exec('PRAGMA journal_mode = WAL;');
        break;
      } catch (err) {
        const isBusy =
          typeof err === 'object' &&
          err !== null &&
          (err as { errcode?: number }).errcode === 5;
        if (!isBusy || attempt === 14) throw err;
        await new Promise((r) => setTimeout(r, 100));
      }
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        stage TEXT NOT NULL DEFAULT 'LOBBY',
        is_open INTEGER NOT NULL DEFAULT 1,
        round1_level TEXT NOT NULL DEFAULT 'LEVEL_1',
        round1_settled INTEGER NOT NULL DEFAULT 0,
        round2_settled INTEGER NOT NULL DEFAULT 0,
        round2_outcome_json TEXT,
        round3_settled INTEGER NOT NULL DEFAULT 0,
        round3_outcome TEXT,
        round4_settled INTEGER NOT NULL DEFAULT 0,
        round4_outcome TEXT,
        finalized INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS teams (
        id TEXT PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        team_number INTEGER NOT NULL,
        team_code TEXT NOT NULL,
        team_name TEXT NOT NULL,
        normalized_team_name TEXT NOT NULL,
        players_json TEXT NOT NULL,
        client_session_id TEXT NOT NULL,
        cash INTEGER NOT NULL,
        fixed_deposit INTEGER NOT NULL DEFAULT 0,
        debt INTEGER NOT NULL DEFAULT 0,
        product_type TEXT NOT NULL DEFAULT 'NONE',
        product_locked INTEGER NOT NULL DEFAULT 0,
        bankruptcy_used INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        UNIQUE (room_code, team_number),
        UNIQUE (room_code, normalized_team_name),
        UNIQUE (room_code, client_session_id)
      );

      CREATE TABLE IF NOT EXISTS ledger_entries (
        id TEXT PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        stage TEXT NOT NULL,
        entry_type TEXT NOT NULL,
        amount INTEGER NOT NULL,
        balance_after INTEGER NOT NULL,
        description TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS round1_submissions (
        id TEXT PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        level TEXT NOT NULL,
        assignments_json TEXT NOT NULL,
        total_cost INTEGER NOT NULL,
        deals_profit INTEGER NOT NULL,
        bonus_profit INTEGER NOT NULL,
        total_profit INTEGER NOT NULL,
        booster_bonus INTEGER NOT NULL DEFAULT 0,
        settled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        UNIQUE (room_code, team_id)
      );

      CREATE TABLE IF NOT EXISTS round2_submissions (
        id TEXT PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        option_id TEXT NOT NULL,
        stake INTEGER NOT NULL,
        won INTEGER,
        outcome_json TEXT,
        net_result INTEGER NOT NULL DEFAULT 0,
        booster_bonus INTEGER NOT NULL DEFAULT 0,
        crash_refund INTEGER NOT NULL DEFAULT 0,
        rescue_bonus INTEGER NOT NULL DEFAULT 0,
        settled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        UNIQUE (room_code, team_id)
      );

      CREATE TABLE IF NOT EXISTS round3_submissions (
        id TEXT PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        option_id TEXT NOT NULL,
        borrow_amount INTEGER NOT NULL,
        repay_amount INTEGER NOT NULL,
        total_invested INTEGER NOT NULL,
        net_result INTEGER NOT NULL DEFAULT 0,
        booster_bonus INTEGER NOT NULL DEFAULT 0,
        crash_refund INTEGER NOT NULL DEFAULT 0,
        rescue_bonus INTEGER NOT NULL DEFAULT 0,
        debt_added INTEGER NOT NULL DEFAULT 0,
        settled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        UNIQUE (room_code, team_id)
      );

      CREATE TABLE IF NOT EXISTS round4_submissions (
        id TEXT PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        allocation_json TEXT NOT NULL,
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
        settled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        UNIQUE (room_code, team_id)
      );

      CREATE TABLE IF NOT EXISTS bonus1_blocks (
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        block_index INTEGER NOT NULL,
        winning_slot INTEGER NOT NULL,
        PRIMARY KEY (room_code, block_index)
      );

      CREATE TABLE IF NOT EXISTS bonus1_plays (
        id TEXT PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        status TEXT NOT NULL,
        participant_number INTEGER,
        entry_fee INTEGER NOT NULL DEFAULT 0,
        dice_json TEXT NOT NULL,
        is_winner INTEGER NOT NULL DEFAULT 0,
        revealed_count INTEGER NOT NULL DEFAULT 0,
        payout INTEGER NOT NULL DEFAULT 0,
        completed INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        UNIQUE (room_code, team_id)
      );

      CREATE TABLE IF NOT EXISTS final_bonus_plays (
        id TEXT PRIMARY KEY,
        room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
        team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
        questions_json TEXT NOT NULL,
        review_json TEXT NOT NULL DEFAULT '[]',
        started_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        finished_at TEXT,
        attempted_count INTEGER NOT NULL DEFAULT 0,
        correct_count INTEGER NOT NULL DEFAULT 0,
        reward INTEGER NOT NULL DEFAULT 0,
        completed INTEGER NOT NULL DEFAULT 0,
        UNIQUE (room_code, team_id)
      );
    `);

    this.ensureColumn(
      'rooms',
      'round1_level',
      "ALTER TABLE rooms ADD COLUMN round1_level TEXT NOT NULL DEFAULT 'LEVEL_1';"
    );
    this.ensureColumn(
      'rooms',
      'round1_settled',
      'ALTER TABLE rooms ADD COLUMN round1_settled INTEGER NOT NULL DEFAULT 0;'
    );
    this.ensureColumn(
      'rooms',
      'round2_settled',
      'ALTER TABLE rooms ADD COLUMN round2_settled INTEGER NOT NULL DEFAULT 0;'
    );
    this.ensureColumn(
      'rooms',
      'round2_outcome_json',
      'ALTER TABLE rooms ADD COLUMN round2_outcome_json TEXT;'
    );
    this.ensureColumn(
      'round2_submissions',
      'outcome_json',
      'ALTER TABLE round2_submissions ADD COLUMN outcome_json TEXT;'
    );
    this.ensureColumn(
      'rooms',
      'round3_settled',
      'ALTER TABLE rooms ADD COLUMN round3_settled INTEGER NOT NULL DEFAULT 0;'
    );
    this.ensureColumn(
      'rooms',
      'round3_outcome',
      'ALTER TABLE rooms ADD COLUMN round3_outcome TEXT;'
    );
    this.ensureColumn(
      'rooms',
      'round4_settled',
      'ALTER TABLE rooms ADD COLUMN round4_settled INTEGER NOT NULL DEFAULT 0;'
    );
    this.ensureColumn(
      'rooms',
      'round4_outcome',
      'ALTER TABLE rooms ADD COLUMN round4_outcome TEXT;'
    );
    this.ensureColumn(
      'rooms',
      'finalized',
      'ALTER TABLE rooms ADD COLUMN finalized INTEGER NOT NULL DEFAULT 0;'
    );
    this.ensureColumn(
      'teams',
      'product_type',
      "ALTER TABLE teams ADD COLUMN product_type TEXT NOT NULL DEFAULT 'NONE';"
    );
    this.ensureColumn(
      'teams',
      'product_locked',
      'ALTER TABLE teams ADD COLUMN product_locked INTEGER NOT NULL DEFAULT 0;'
    );
    this.ensureColumn(
      'teams',
      'bankruptcy_used',
      'ALTER TABLE teams ADD COLUMN bankruptcy_used INTEGER NOT NULL DEFAULT 0;'
    );

    const cleanCode = normalizeRoomCode(defaultRoomCode);
    this.db
      .prepare(
        `INSERT OR IGNORE INTO rooms (code, stage, is_open, round1_level, round1_settled, round2_settled, round3_settled, round4_settled, finalized, created_at)
         VALUES (?, 'LOBBY', 1, 'LEVEL_1', 0, 0, 0, 0, 0, ?)`
      )
      .run(cleanCode, new Date().toISOString());
  }

  private countTeams(roomCode: string): number {
    const row = this.db
      .prepare('SELECT COUNT(*) as total FROM teams WHERE room_code = ?')
      .get(roomCode) as { total: number };
    return row.total;
  }

  private countSubmittedProducts(roomCode: string): number {
    const row = this.db
      .prepare(
        'SELECT COUNT(*) as total FROM teams WHERE room_code = ? AND product_locked = 1'
      )
      .get(roomCode) as { total: number };
    return row.total;
  }

  private countRoundSubmissions(table: string, roomCode: string): number {
    const row = this.db
      .prepare(`SELECT COUNT(*) as total FROM ${table} WHERE room_code = ?`)
      .get(roomCode) as { total: number };
    return row.total;
  }

  async getRoom(code: string): Promise<RoomRecord | null> {
    const cleanCode = normalizeRoomCode(code);
    const row = this.db
      .prepare('SELECT * FROM rooms WHERE code = ?')
      .get(cleanCode) as unknown as SqliteRoomRow | undefined;

    if (!row) return null;
    return mapRoomRow(row, this.countTeams(row.code));
  }

  async createOrOpenRoom(code: string): Promise<RoomRecord> {
    const cleanCode = normalizeRoomCode(code);
    this.db
      .prepare(
        `INSERT OR IGNORE INTO rooms (code, stage, is_open, round1_level, round1_settled, round2_settled, round3_settled, round4_settled, finalized, created_at)
         VALUES (?, 'LOBBY', 1, 'LEVEL_1', 0, 0, 0, 0, 0, ?)`
      )
      .run(cleanCode, new Date().toISOString());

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
    const result = this.db
      .prepare('UPDATE rooms SET is_open = ? WHERE code = ?')
      .run(isOpen ? 1 : 0, cleanCode);

    if (result.changes === 0) {
      throw new StoreError(404, 'ROOM_NOT_FOUND', `Room "${cleanCode}" not found.`);
    }

    return (await this.getRoom(cleanCode))!;
  }

  async setRoomStage(code: string, stage: RoomStage): Promise<RoomRecord> {
    const cleanCode = normalizeRoomCode(code);
    const result = this.db
      .prepare('UPDATE rooms SET stage = ? WHERE code = ?')
      .run(stage, cleanCode);

    if (result.changes === 0) {
      throw new StoreError(404, 'ROOM_NOT_FOUND', `Room "${cleanCode}" not found.`);
    }

    return (await this.getRoom(cleanCode))!;
  }

  async setRound1Level(
    code: string,
    level: Round1LevelId
  ): Promise<RoomRecord> {
    const cleanCode = normalizeRoomCode(code);
    const existingSubs = this.countRoundSubmissions('round1_submissions', cleanCode);
    if (existingSubs > 0) {
      throw new StoreError(
        409,
        'ROUND1_HAS_SUBMISSIONS',
        'Cannot change Round 1 difficulty after teams have already submitted.'
      );
    }

    const result = this.db
      .prepare('UPDATE rooms SET round1_level = ? WHERE code = ?')
      .run(level, cleanCode);

    if (result.changes === 0) {
      throw new StoreError(404, 'ROOM_NOT_FOUND', `Room "${cleanCode}" not found.`);
    }

    return (await this.getRoom(cleanCode))!;
  }

  async deleteTeam(
    roomCode: string,
    teamId: string
  ): Promise<{ room: RoomRecord; deletedTeamId: string; deletedTeamCode: string }> {
    const cleanCode = normalizeRoomCode(roomCode);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const teamRow = this.db
        .prepare('SELECT id, team_code FROM teams WHERE room_code = ? AND id = ?')
        .get(cleanCode, teamId) as { id: string; team_code: string } | undefined;

      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team not found in this room.');
      }

      this.db
        .prepare('DELETE FROM teams WHERE room_code = ? AND id = ?')
        .run(cleanCode, teamId);

      const roomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow;
      const teamCount = this.countTeams(cleanCode);
      this.db.exec('COMMIT');

      return {
        room: mapRoomRow(roomRow, teamCount),
        deletedTeamId: teamRow.id,
        deletedTeamCode: teamRow.team_code,
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
    }
  }

  async resetRoom(
    code: string
  ): Promise<{ room: RoomRecord; clearedTeamIds: string[] }> {
    const cleanCode = normalizeRoomCode(code);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow | undefined;

      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', `Room "${cleanCode}" not found.`);
      }

      const teamRows = this.db
        .prepare('SELECT id FROM teams WHERE room_code = ?')
        .all(cleanCode) as Array<{ id: string }>;
      const clearedTeamIds = teamRows.map((t) => t.id);

      this.db.prepare('DELETE FROM teams WHERE room_code = ?').run(cleanCode);
      this.db
        .prepare('DELETE FROM bonus1_blocks WHERE room_code = ?')
        .run(cleanCode);
      this.db
        .prepare(
          `UPDATE rooms
           SET stage = 'LOBBY',
               is_open = 1,
               round1_settled = 0,
               round2_settled = 0,
               round2_outcome_json = NULL,
               round3_settled = 0,
               round3_outcome = NULL,
               round4_settled = 0,
               round4_outcome = NULL,
               finalized = 0
           WHERE code = ?`
        )
        .run(cleanCode);

      const updatedRoomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow;
      this.db.exec('COMMIT');

      return {
        room: mapRoomRow(updatedRoomRow, 0),
        clearedTeamIds,
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
    }
  }

  async getTeamBySession(
    roomCode: string,
    clientSessionId: string
  ): Promise<TeamRecord | null> {
    const cleanCode = normalizeRoomCode(roomCode);
    const row = this.db
      .prepare(
        'SELECT * FROM teams WHERE room_code = ? AND client_session_id = ?'
      )
      .get(cleanCode, clientSessionId) as unknown as SqliteTeamRow | undefined;

    return row ? mapTeamRow(row) : null;
  }

  async getTeamLedger(
    roomCode: string,
    teamId: string
  ): Promise<LedgerEntryRecord[]> {
    const cleanCode = normalizeRoomCode(roomCode);
    const rows = this.db
      .prepare(
        `SELECT id, stage, entry_type, amount, balance_after, description, created_at
         FROM ledger_entries
         WHERE room_code = ? AND team_id = ?
         ORDER BY created_at ASC`
      )
      .all(cleanCode, teamId) as Array<{
      id: string;
      stage: RoomStage;
      entry_type: string;
      amount: number;
      balance_after: number;
      description: string;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      stage: r.stage,
      entryType: r.entry_type,
      amount: r.amount,
      balanceAfter: r.balance_after,
      description: r.description,
      createdAt: r.created_at,
    }));
  }

  async joinTeam(input: JoinTeamInput): Promise<JoinTeamResult> {
    const cleanCode = normalizeRoomCode(input.roomCode);
    const cleanTeamName = input.teamName.trim().replace(/\s+/g, ' ');
    const normalizedName = normalizeTeamName(cleanTeamName);

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow | undefined;

      if (!roomRow) {
        throw new StoreError(
          404,
          'ROOM_NOT_FOUND',
          `Room "${cleanCode}" was not found. Check the code with the organiser.`
        );
      }

      const existingSession = this.db
        .prepare(
          'SELECT * FROM teams WHERE room_code = ? AND client_session_id = ?'
        )
        .get(cleanCode, input.clientSessionId) as unknown as
        | SqliteTeamRow
        | undefined;

      if (existingSession) {
        const count = this.countTeams(roomRow.code);
        this.db.exec('COMMIT');
        return {
          room: mapRoomRow(roomRow, count),
          team: mapTeamRow(existingSession),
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

      const duplicateName = this.db
        .prepare(
          'SELECT team_code FROM teams WHERE room_code = ? AND normalized_team_name = ?'
        )
        .get(cleanCode, normalizedName) as { team_code: string } | undefined;

      if (duplicateName) {
        throw new StoreError(
          409,
          'TEAM_NAME_TAKEN',
          `Team name "${cleanTeamName}" is already taken (${duplicateName.team_code}). Please choose another name.`
        );
      }

      const maxRow = this.db
        .prepare(
          'SELECT COALESCE(MAX(team_number), 0) as max_num FROM teams WHERE room_code = ?'
        )
        .get(cleanCode) as { max_num: number };

      const nextNumber = maxRow.max_num + 1;
      const teamCode = formatTeamCode(nextNumber);
      const teamId = randomUUID();
      const createdAt = new Date().toISOString();

      this.db
        .prepare(
          `INSERT INTO teams (
            id, room_code, team_number, team_code, team_name,
            normalized_team_name, players_json, client_session_id,
            cash, fixed_deposit, debt, product_type, product_locked,
            bankruptcy_used, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'NONE', 0, 0, ?)`
        )
        .run(
          teamId,
          cleanCode,
          nextNumber,
          teamCode,
          cleanTeamName,
          normalizedName,
          JSON.stringify(input.players),
          input.clientSessionId,
          STARTING_CASH,
          createdAt
        );

      this.db
        .prepare(
          `INSERT INTO ledger_entries (
            id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
          ) VALUES (?, ?, ?, 'LOBBY', 'STARTING_CAPITAL', ?, ?, 'Initial competition capital', ?)`
        )
        .run(
          randomUUID(),
          cleanCode,
          teamId,
          STARTING_CASH,
          STARTING_CASH,
          createdAt
        );

      const totalTeams = this.countTeams(cleanCode);
      this.db.exec('COMMIT');

      return {
        room: mapRoomRow(roomRow, totalTeams),
        team: {
          id: teamId,
          roomCode: cleanCode,
          teamNumber: nextNumber,
          teamCode,
          teamName: cleanTeamName,
          players: input.players,
          clientSessionId: input.clientSessionId,
          cash: STARTING_CASH,
          fixedDeposit: 0,
          debt: 0,
          productType: 'NONE',
          productLocked: false,
          bankruptcyUsed: false,
          createdAt,
        },
        isRejoin: false,
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
    }
  }

  async selectProduct(
    roomCode: string,
    clientSessionId: string,
    productType: ProductType
  ): Promise<{ team: TeamRecord; productSubmittedCount: number }> {
    const cleanCode = normalizeRoomCode(roomCode);
    const product = PRODUCT_CATALOG[productType];

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT code, stage FROM rooms WHERE code = ?')
        .get(cleanCode) as { code: string; stage: RoomStage } | undefined;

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

      const teamRow = this.db
        .prepare(
          'SELECT * FROM teams WHERE room_code = ? AND client_session_id = ?'
        )
        .get(cleanCode, clientSessionId) as unknown as
        | SqliteTeamRow
        | undefined;

      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      if (teamRow.product_locked) {
        if (teamRow.product_type === productType) {
          const count = this.countSubmittedProducts(cleanCode);
          this.db.exec('COMMIT');
          return { team: mapTeamRow(teamRow), productSubmittedCount: count };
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
      const now = new Date().toISOString();

      this.db
        .prepare(
          `UPDATE teams
           SET cash = ?, fixed_deposit = ?, product_type = ?, product_locked = 1
           WHERE id = ?`
        )
        .run(nextCash, nextFd, productType, teamRow.id);

      this.db
        .prepare(
          `INSERT INTO ledger_entries (
            id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
          ) VALUES (?, ?, ?, 'PRODUCT_MARKET', 'PRODUCT_PURCHASE', ?, ?, ?, ?)`
        )
        .run(
          randomUUID(),
          cleanCode,
          teamRow.id,
          -product.cost,
          nextCash,
          `Product Market selection: ${product.name}`,
          now
        );

      const updatedRow = this.db
        .prepare('SELECT * FROM teams WHERE id = ?')
        .get(teamRow.id) as unknown as SqliteTeamRow;
      const submittedCount = this.countSubmittedProducts(cleanCode);

      this.db.exec('COMMIT');

      return {
        team: mapTeamRow(updatedRow),
        productSubmittedCount: submittedCount,
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
    }
  }

  async getRound1Submission(
    roomCode: string,
    teamId: string
  ): Promise<Round1SubmissionRecord | null> {
    const cleanCode = normalizeRoomCode(roomCode);
    const row = this.db
      .prepare(
        'SELECT * FROM round1_submissions WHERE room_code = ? AND team_id = ?'
      )
      .get(cleanCode, teamId) as unknown as SqliteRound1Row | undefined;
    return row ? mapRound1Row(row) : null;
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

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare(
          'SELECT code, stage, round1_level, round1_settled FROM rooms WHERE code = ?'
        )
        .get(cleanCode) as
        | {
            code: string;
            stage: RoomStage;
            round1_level: Round1LevelId;
            round1_settled: number;
          }
        | undefined;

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

      const teamRow = this.db
        .prepare(
          'SELECT * FROM teams WHERE room_code = ? AND client_session_id = ?'
        )
        .get(cleanCode, clientSessionId) as unknown as
        | SqliteTeamRow
        | undefined;

      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const existing = this.db
        .prepare(
          'SELECT * FROM round1_submissions WHERE room_code = ? AND team_id = ?'
        )
        .get(cleanCode, teamRow.id) as unknown as SqliteRound1Row | undefined;

      const sortedAssignments = [...assignments].sort((a, b) =>
        a.dealId.localeCompare(b.dealId)
      );

      if (existing) {
        const existingSerialized = JSON.stringify(
          (JSON.parse(existing.assignments_json) as DealAssignment[]).sort((a, b) =>
            a.dealId.localeCompare(b.dealId)
          )
        );
        if (existingSerialized === JSON.stringify(sortedAssignments)) {
          const count = this.countRoundSubmissions('round1_submissions', cleanCode);
          this.db.exec('COMMIT');
          return { submission: mapRound1Row(existing), round1SubmittedCount: count };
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

      const submissionId = randomUUID();
      const createdAt = new Date().toISOString();

      this.db
        .prepare(
          `INSERT INTO round1_submissions (
            id, room_code, team_id, level, assignments_json,
            total_cost, deals_profit, bonus_profit, total_profit,
            booster_bonus, settled, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`
        )
        .run(
          submissionId,
          cleanCode,
          teamRow.id,
          roomRow.round1_level,
          JSON.stringify(sortedAssignments),
          evaluation.totalCost,
          evaluation.dealsProfit,
          evaluation.bonusProfit,
          evaluation.totalProfit,
          createdAt
        );

      const round1SubmittedCount = this.countRoundSubmissions(
        'round1_submissions',
        cleanCode
      );
      this.db.exec('COMMIT');

      return {
        submission: {
          id: submissionId,
          roomCode: cleanCode,
          teamId: teamRow.id,
          level: roomRow.round1_level,
          assignments: sortedAssignments,
          totalCost: evaluation.totalCost,
          dealsProfit: evaluation.dealsProfit,
          bonusProfit: evaluation.bonusProfit,
          totalProfit: evaluation.totalProfit,
          boosterBonus: 0,
          settled: false,
          createdAt,
        },
        round1SubmittedCount,
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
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

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow | undefined;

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

      const subRows = this.db
        .prepare('SELECT * FROM round1_submissions WHERE room_code = ?')
        .all(cleanCode) as unknown as SqliteRound1Row[];

      const now = new Date().toISOString();
      const settledTeams: Array<{
        team: TeamRecord;
        submission: Round1SubmissionRecord;
      }> = [];

      for (const subRow of subRows) {
        const teamRow = this.db
          .prepare('SELECT * FROM teams WHERE id = ?')
          .get(subRow.team_id) as unknown as SqliteTeamRow;

        const baseProfit = subRow.total_profit;
        const boosterBonus =
          teamRow.product_type === 'INCOME_BOOSTER' && baseProfit > 0
            ? Math.round(baseProfit * 0.1)
            : 0;

        const afterProfitCash = teamRow.cash + baseProfit;
        const finalCash = afterProfitCash + boosterBonus;

        this.db
          .prepare('UPDATE teams SET cash = ? WHERE id = ?')
          .run(finalCash, teamRow.id);

        this.db
          .prepare(
            `UPDATE round1_submissions SET settled = 1, booster_bonus = ? WHERE id = ?`
          )
          .run(boosterBonus, subRow.id);

        this.db
          .prepare(
            `INSERT INTO ledger_entries (
              id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
            ) VALUES (?, ?, ?, 'ROUND_1', 'ROUND_1_PROFIT', ?, ?, ?, ?)`
          )
          .run(
            randomUUID(),
            cleanCode,
            teamRow.id,
            baseProfit,
            afterProfitCash,
            `Round 1 guaranteed profit (${subRow.level})`,
            now
          );

        if (boosterBonus > 0) {
          this.db
            .prepare(
              `INSERT INTO ledger_entries (
                id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
              ) VALUES (?, ?, ?, 'ROUND_1', 'INCOME_BOOSTER', ?, ?, 'Income Booster (+10% of Round 1 profit)', ?)`
            )
            .run(randomUUID(), cleanCode, teamRow.id, boosterBonus, finalCash, now);
        }

        const updatedTeam = this.db
          .prepare('SELECT * FROM teams WHERE id = ?')
          .get(teamRow.id) as unknown as SqliteTeamRow;
        const updatedSub = this.db
          .prepare('SELECT * FROM round1_submissions WHERE id = ?')
          .get(subRow.id) as unknown as SqliteRound1Row;

        settledTeams.push({
          team: mapTeamRow(updatedTeam),
          submission: mapRound1Row(updatedSub),
        });
      }

      this.db
        .prepare('UPDATE rooms SET round1_settled = 1 WHERE code = ?')
        .run(cleanCode);

      const updatedRoomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow;
      const totalTeams = this.countTeams(cleanCode);

      this.db.exec('COMMIT');

      return {
        room: mapRoomRow(updatedRoomRow, totalTeams),
        settledTeams,
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
    }
  }

  async getRound2Submission(
    roomCode: string,
    teamId: string
  ): Promise<Round2SubmissionRecord | null> {
    const cleanCode = normalizeRoomCode(roomCode);
    const row = this.db
      .prepare(
        'SELECT * FROM round2_submissions WHERE room_code = ? AND team_id = ?'
      )
      .get(cleanCode, teamId) as unknown as SqliteRound2Row | undefined;
    return row ? mapRound2Row(row) : null;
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

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow | undefined;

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

      const teamRow = this.db
        .prepare(
          'SELECT * FROM teams WHERE room_code = ? AND client_session_id = ?'
        )
        .get(cleanCode, clientSessionId) as unknown as
        | SqliteTeamRow
        | undefined;

      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const existing = this.db
        .prepare(
          'SELECT * FROM round2_submissions WHERE room_code = ? AND team_id = ?'
        )
        .get(cleanCode, teamRow.id) as unknown as SqliteRound2Row | undefined;

      if (existing) {
        if (existing.option_id === optionId) {
          const count = this.countRoundSubmissions('round2_submissions', cleanCode);
          this.db.exec('COMMIT');
          return {
            submission: mapRound2Row(existing),
            round2SubmittedCount: count,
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
      const createdAt = new Date().toISOString();
      const isSkip = optionId === 'SKIP';

      this.db
        .prepare(
          `INSERT INTO round2_submissions (
            id, room_code, team_id, option_id, stake, won, outcome_json,
            net_result, booster_bonus, crash_refund, rescue_bonus,
            settled, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, ?, ?)`
        )
        .run(
          subId,
          cleanCode,
          teamRow.id,
          optionId,
          stake,
          isSkip ? 1 : null,
          isSkip ? '{}' : null,
          isSkip ? 1 : 0,
          createdAt
        );

      const round2SubmittedCount = this.countRoundSubmissions(
        'round2_submissions',
        cleanCode
      );
      this.db.exec('COMMIT');

      return {
        submission: {
          id: subId,
          roomCode: cleanCode,
          teamId: teamRow.id,
          optionId,
          stake,
          won: isSkip ? true : null,
          playedOutcome: isSkip ? {} : null,
          netResult: 0,
          boosterBonus: 0,
          crashRefund: 0,
          rescueBonus: 0,
          settled: isSkip,
          createdAt,
        },
        round2SubmittedCount,
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
    }
  }

  private applyRound2TeamSettlementSqlite(
    cleanCode: string,
    teamRow: SqliteTeamRow,
    subRow: SqliteRound2Row,
    playedOutcome: Round2TeamOutcome,
    won: boolean,
    netChange: number,
    now: string
  ): { team: TeamRecord; submission: Round2SubmissionRecord } {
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
      Boolean(teamRow.bankruptcy_used),
      netChange
    );

    this.db
      .prepare(`UPDATE teams SET cash = ?, bankruptcy_used = ? WHERE id = ?`)
      .run(
        finalCash,
        rescueTriggered ? 1 : teamRow.bankruptcy_used,
        teamRow.id
      );

    this.db
      .prepare(
        `UPDATE round2_submissions
         SET won = ?, outcome_json = ?, net_result = ?, booster_bonus = ?, crash_refund = ?, rescue_bonus = ?, settled = 1
         WHERE id = ?`
      )
      .run(
        won ? 1 : 0,
        JSON.stringify(playedOutcome),
        netChange,
        boosterBonus,
        crashRefund,
        rescueBonus,
        subRow.id
      );

    if (netChange !== 0) {
      this.db
        .prepare(
          `INSERT INTO ledger_entries (
            id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
          ) VALUES (?, ?, ?, 'ROUND_2', 'ROUND_2_BET', ?, ?, ?, ?)`
        )
        .run(
          randomUUID(),
          cleanCode,
          teamRow.id,
          netChange,
          cashAfterBet,
          `Round 2 (${subRow.option_id}) ${won ? 'win' : 'loss'}`,
          now
        );
    }

    if (boosterBonus > 0) {
      this.db
        .prepare(
          `INSERT INTO ledger_entries (
            id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
          ) VALUES (?, ?, ?, 'ROUND_2', 'INCOME_BOOSTER', ?, ?, 'Income Booster (+10% of Round 2 profit)', ?)`
        )
        .run(
          randomUUID(),
          cleanCode,
          teamRow.id,
          boosterBonus,
          cashAfterBet + boosterBonus,
          now
        );
    }

    if (crashRefund > 0) {
      this.db
        .prepare(
          `INSERT INTO ledger_entries (
            id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
          ) VALUES (?, ?, ?, 'ROUND_2', 'CRASH_INSURANCE', ?, ?, 'Crash Insurance (25% loss refund)', ?)`
        )
        .run(
          randomUUID(),
          cleanCode,
          teamRow.id,
          crashRefund,
          cashAfterProducts,
          now
        );
    }

    if (rescueBonus > 0) {
      this.db
        .prepare(
          `INSERT INTO ledger_entries (
            id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
          ) VALUES (?, ?, ?, 'ROUND_2', 'BANKRUPTCY_RESCUE', ?, ?, 'Bankruptcy Rescue (+₹10,000 one-time)', ?)`
        )
        .run(randomUUID(), cleanCode, teamRow.id, rescueBonus, finalCash, now);
    }

    const updatedTeam = this.db
      .prepare('SELECT * FROM teams WHERE id = ?')
      .get(teamRow.id) as unknown as SqliteTeamRow;
    const updatedSub = this.db
      .prepare('SELECT * FROM round2_submissions WHERE id = ?')
      .get(subRow.id) as unknown as SqliteRound2Row;

    return {
      team: mapTeamRow(updatedTeam),
      submission: mapRound2Row(updatedSub),
    };
  }

  async playRound2(
    roomCode: string,
    clientSessionId: string,
    pickedSlot?: number
  ): Promise<{ submission: Round2SubmissionRecord; team: TeamRecord }> {
    const cleanCode = normalizeRoomCode(roomCode);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow | undefined;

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

      const teamRow = this.db
        .prepare(
          'SELECT * FROM teams WHERE room_code = ? AND client_session_id = ?'
        )
        .get(cleanCode, clientSessionId) as unknown as
        | SqliteTeamRow
        | undefined;
      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const subRow = this.db
        .prepare(
          'SELECT * FROM round2_submissions WHERE room_code = ? AND team_id = ?'
        )
        .get(cleanCode, teamRow.id) as unknown as SqliteRound2Row | undefined;

      if (!subRow) {
        throw new StoreError(
          400,
          'ROUND2_NOT_LOCKED',
          'Lock your Round 2 bet option before rolling or picking a card.'
        );
      }

      if (subRow.settled) {
        this.db.exec('COMMIT');
        return {
          submission: mapRound2Row(subRow),
          team: mapTeamRow(teamRow),
        };
      }

      const { outcome, won, netChange } = generateRound2TeamPlay(
        subRow.option_id,
        pickedSlot
      );
      const settled = this.applyRound2TeamSettlementSqlite(
        cleanCode,
        teamRow,
        subRow,
        outcome,
        won,
        netChange,
        new Date().toISOString()
      );
      this.db.exec('COMMIT');
      return settled;
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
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

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow | undefined;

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

      const subRows = this.db
        .prepare(
          'SELECT * FROM round2_submissions WHERE room_code = ? AND settled = 0'
        )
        .all(cleanCode) as unknown as SqliteRound2Row[];

      const now = new Date().toISOString();
      const settledTeams: Array<{
        team: TeamRecord;
        submission: Round2SubmissionRecord;
      }> = [];

      for (const subRow of subRows) {
        const teamRow = this.db
          .prepare('SELECT * FROM teams WHERE id = ?')
          .get(subRow.team_id) as unknown as SqliteTeamRow;

        const playResult = outcome
          ? {
              outcome: teamOutcomeFromGlobal(subRow.option_id, outcome),
              ...evaluateRound2Bet(subRow.option_id, outcome),
            }
          : generateRound2TeamPlay(subRow.option_id);

        settledTeams.push(
          this.applyRound2TeamSettlementSqlite(
            cleanCode,
            teamRow,
            subRow,
            playResult.outcome,
            playResult.won,
            playResult.netChange,
            now
          )
        );
      }

      this.db
        .prepare(
          `UPDATE rooms SET round2_settled = 1, round2_outcome_json = ? WHERE code = ?`
        )
        .run(outcome ? JSON.stringify(outcome) : null, cleanCode);

      const updatedRoomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow;
      const totalTeams = this.countTeams(cleanCode);

      this.db.exec('COMMIT');

      return {
        room: mapRoomRow(updatedRoomRow, totalTeams),
        settledTeams,
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
    }
  }

  async getRound3Submission(
    roomCode: string,
    teamId: string
  ): Promise<Round3SubmissionRecord | null> {
    const cleanCode = normalizeRoomCode(roomCode);
    const row = this.db
      .prepare(
        'SELECT * FROM round3_submissions WHERE room_code = ? AND team_id = ?'
      )
      .get(cleanCode, teamId) as unknown as SqliteRound3Row | undefined;
    return row ? mapRound3Row(row) : null;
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

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow | undefined;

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

      const teamRow = this.db
        .prepare(
          'SELECT * FROM teams WHERE room_code = ? AND client_session_id = ?'
        )
        .get(cleanCode, clientSessionId) as unknown as
        | SqliteTeamRow
        | undefined;

      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const existing = this.db
        .prepare(
          'SELECT * FROM round3_submissions WHERE room_code = ? AND team_id = ?'
        )
        .get(cleanCode, teamRow.id) as unknown as SqliteRound3Row | undefined;

      if (existing) {
        if (existing.option_id === optionId) {
          const count = this.countRoundSubmissions('round3_submissions', cleanCode);
          this.db.exec('COMMIT');
          return {
            submission: mapRound3Row(existing),
            round3SubmittedCount: count,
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
      const createdAt = new Date().toISOString();

      this.db
        .prepare(
          `INSERT INTO round3_submissions (
            id, room_code, team_id, option_id, borrow_amount, repay_amount,
            total_invested, net_result, booster_bonus, crash_refund,
            rescue_bonus, debt_added, settled, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 0, ?)`
        )
        .run(
          subId,
          cleanCode,
          teamRow.id,
          optionId,
          meta.borrowAmount,
          meta.repayAmount,
          meta.totalInvested,
          createdAt
        );

      const round3SubmittedCount = this.countRoundSubmissions(
        'round3_submissions',
        cleanCode
      );
      this.db.exec('COMMIT');

      return {
        submission: {
          id: subId,
          roomCode: cleanCode,
          teamId: teamRow.id,
          optionId,
          borrowAmount: meta.borrowAmount,
          repayAmount: meta.repayAmount,
          totalInvested: meta.totalInvested,
          netResult: 0,
          boosterBonus: 0,
          crashRefund: 0,
          rescueBonus: 0,
          debtAdded: 0,
          settled: false,
          createdAt,
        },
        round3SubmittedCount,
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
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

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow | undefined;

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

      const subRows = this.db
        .prepare('SELECT * FROM round3_submissions WHERE room_code = ?')
        .all(cleanCode) as unknown as SqliteRound3Row[];

      const now = new Date().toISOString();
      const settledTeams: Array<{
        team: TeamRecord;
        submission: Round3SubmissionRecord;
      }> = [];

      for (const subRow of subRows) {
        const teamRow = this.db
          .prepare('SELECT * FROM teams WHERE id = ?')
          .get(subRow.team_id) as unknown as SqliteTeamRow;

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

        this.db
          .prepare(
            `UPDATE teams SET cash = ?, debt = ?, bankruptcy_used = ? WHERE id = ?`
          )
          .run(
            finalCash,
            finalDebt,
            rescueTriggered ? 1 : teamRow.bankruptcy_used,
            teamRow.id
          );

        this.db
          .prepare(
            `UPDATE round3_submissions
             SET net_result = ?, booster_bonus = ?, crash_refund = ?, rescue_bonus = ?, debt_added = ?, settled = 1
             WHERE id = ?`
          )
          .run(
            netResult,
            boosterBonus,
            crashRefund,
            rescueBonus,
            debtAdded,
            subRow.id
          );

        if (netResult !== 0) {
          this.db
            .prepare(
              `INSERT INTO ledger_entries (
                id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
              ) VALUES (?, ?, ?, 'ROUND_3', 'ROUND_3_LEVERAGE', ?, ?, ?, ?)`
            )
            .run(
              randomUUID(),
              cleanCode,
              teamRow.id,
              netResult,
              Math.max(0, openingCash + netResult),
              `Round 3 (${subRow.option_id}, ${outcome})`,
              now
            );
        }

        if (boosterBonus > 0) {
          this.db
            .prepare(
              `INSERT INTO ledger_entries (
                id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
              ) VALUES (?, ?, ?, 'ROUND_3', 'INCOME_BOOSTER', ?, ?, 'Income Booster (+10% of Round 3 profit)', ?)`
            )
            .run(
              randomUUID(),
              cleanCode,
              teamRow.id,
              boosterBonus,
              cashAfterDebtFloor,
              now
            );
        }

        if (crashRefund > 0) {
          this.db
            .prepare(
              `INSERT INTO ledger_entries (
                id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
              ) VALUES (?, ?, ?, 'ROUND_3', 'CRASH_INSURANCE', ?, ?, 'Crash Insurance (25% loss refund)', ?)`
            )
            .run(
              randomUUID(),
              cleanCode,
              teamRow.id,
              crashRefund,
              cashAfterDebtFloor,
              now
            );
        }

        if (rescueBonus > 0) {
          this.db
            .prepare(
              `INSERT INTO ledger_entries (
                id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
              ) VALUES (?, ?, ?, 'ROUND_3', 'BANKRUPTCY_RESCUE', ?, ?, 'Bankruptcy Rescue (+₹10,000; debt remains)', ?)`
            )
            .run(randomUUID(), cleanCode, teamRow.id, rescueBonus, finalCash, now);
        }

        const updatedTeam = this.db
          .prepare('SELECT * FROM teams WHERE id = ?')
          .get(teamRow.id) as unknown as SqliteTeamRow;
        const updatedSub = this.db
          .prepare('SELECT * FROM round3_submissions WHERE id = ?')
          .get(subRow.id) as unknown as SqliteRound3Row;

        settledTeams.push({
          team: mapTeamRow(updatedTeam),
          submission: mapRound3Row(updatedSub),
        });
      }

      this.db
        .prepare(
          `UPDATE rooms SET round3_settled = 1, round3_outcome = ? WHERE code = ?`
        )
        .run(outcome, cleanCode);

      const updatedRoomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow;
      const totalTeams = this.countTeams(cleanCode);

      this.db.exec('COMMIT');

      return {
        room: mapRoomRow(updatedRoomRow, totalTeams),
        settledTeams,
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
    }
  }

  async getRound4Submission(
    roomCode: string,
    teamId: string
  ): Promise<Round4SubmissionRecord | null> {
    const cleanCode = normalizeRoomCode(roomCode);
    const row = this.db
      .prepare(
        'SELECT * FROM round4_submissions WHERE room_code = ? AND team_id = ?'
      )
      .get(cleanCode, teamId) as unknown as SqliteRound4Row | undefined;
    return row ? mapRound4Row(row) : null;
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

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow | undefined;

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

      const teamRow = this.db
        .prepare(
          'SELECT * FROM teams WHERE room_code = ? AND client_session_id = ?'
        )
        .get(cleanCode, clientSessionId) as unknown as
        | SqliteTeamRow
        | undefined;

      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const existing = this.db
        .prepare(
          'SELECT * FROM round4_submissions WHERE room_code = ? AND team_id = ?'
        )
        .get(cleanCode, teamRow.id) as unknown as SqliteRound4Row | undefined;

      if (existing) {
        if (
          existing.insurance_plan === insurancePlan &&
          existing.allocation_json === JSON.stringify(allocation)
        ) {
          const count = this.countRoundSubmissions('round4_submissions', cleanCode);
          this.db.exec('COMMIT');
          return {
            submission: mapRound4Row(existing),
            round4SubmittedCount: count,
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
      const createdAt = new Date().toISOString();

      this.db
        .prepare(
          `INSERT INTO round4_submissions (
            id, room_code, team_id, allocation_json, insurance_plan,
            invested_amount, gross_result, insurance_premium, insurance_refund,
            booster_bonus, crash_refund, rescue_bonus, net_result, debt_added,
            settled, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 0, 0, 0, 0, ?)`
        )
        .run(
          subId,
          cleanCode,
          teamRow.id,
          JSON.stringify(allocation),
          insurancePlan,
          investedAmount,
          createdAt
        );

      const round4SubmittedCount = this.countRoundSubmissions(
        'round4_submissions',
        cleanCode
      );
      this.db.exec('COMMIT');

      return {
        submission: {
          id: subId,
          roomCode: cleanCode,
          teamId: teamRow.id,
          allocation,
          insurancePlan,
          investedAmount,
          grossResult: 0,
          insurancePremium: 0,
          insuranceRefund: 0,
          boosterBonus: 0,
          crashRefund: 0,
          rescueBonus: 0,
          netResult: 0,
          debtAdded: 0,
          settled: false,
          createdAt,
        },
        round4SubmittedCount,
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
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

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow | undefined;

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

      const subRows = this.db
        .prepare('SELECT * FROM round4_submissions WHERE room_code = ?')
        .all(cleanCode) as unknown as SqliteRound4Row[];

      const now = new Date().toISOString();
      const settledTeams: Array<{
        team: TeamRecord;
        submission: Round4SubmissionRecord;
      }> = [];

      for (const subRow of subRows) {
        const teamRow = this.db
          .prepare('SELECT * FROM teams WHERE id = ?')
          .get(subRow.team_id) as unknown as SqliteTeamRow;

        const allocation = JSON.parse(subRow.allocation_json) as Round4Allocation;
        const openingCash = teamRow.cash;

        const evalRes = evaluateRound4Outcome(
          allocation,
          subRow.insurance_plan,
          market
        );

        // Income Booster applies on positive net profit after Round 4 insurance costs
        const boosterBonus =
          teamRow.product_type === 'INCOME_BOOSTER' &&
          evalRes.afterPlanResult > 0
            ? Math.round(evalRes.afterPlanResult * 0.1)
            : 0;

        // Product Market Crash Insurance checked AFTER Round 4 plan's refund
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

        this.db
          .prepare(
            `UPDATE teams SET cash = ?, debt = ?, bankruptcy_used = ? WHERE id = ?`
          )
          .run(
            finalCash,
            finalDebt,
            rescueTriggered ? 1 : teamRow.bankruptcy_used,
            teamRow.id
          );

        this.db
          .prepare(
            `UPDATE round4_submissions
             SET gross_result = ?, insurance_premium = ?, insurance_refund = ?,
                 booster_bonus = ?, crash_refund = ?, rescue_bonus = ?,
                 net_result = ?, debt_added = ?, settled = 1
             WHERE id = ?`
          )
          .run(
            evalRes.grossResult,
            evalRes.insurancePremium,
            evalRes.insuranceRefund,
            boosterBonus,
            crashRefund,
            rescueBonus,
            netResult,
            debtAdded,
            subRow.id
          );

        this.db
          .prepare(
            `INSERT INTO ledger_entries (
              id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
            ) VALUES (?, ?, ?, 'ROUND_4', 'ROUND_4_PORTFOLIO', ?, ?, ?, ?)`
          )
          .run(
            randomUUID(),
            cleanCode,
            teamRow.id,
            evalRes.afterPlanResult,
            Math.max(0, openingCash + evalRes.afterPlanResult),
            `Round 4 (${market}, ${subRow.insurance_plan})`,
            now
          );

        if (boosterBonus > 0) {
          this.db
            .prepare(
              `INSERT INTO ledger_entries (
                id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
              ) VALUES (?, ?, ?, 'ROUND_4', 'INCOME_BOOSTER', ?, ?, 'Income Booster (+10% of Round 4 profit)', ?)`
            )
            .run(
              randomUUID(),
              cleanCode,
              teamRow.id,
              boosterBonus,
              cashAfterDebtFloor,
              now
            );
        }

        if (crashRefund > 0) {
          this.db
            .prepare(
              `INSERT INTO ledger_entries (
                id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
              ) VALUES (?, ?, ?, 'ROUND_4', 'CRASH_INSURANCE', ?, ?, 'Product Market Crash Insurance (25% refund)', ?)`
            )
            .run(
              randomUUID(),
              cleanCode,
              teamRow.id,
              crashRefund,
              cashAfterDebtFloor,
              now
            );
        }

        if (rescueBonus > 0) {
          this.db
            .prepare(
              `INSERT INTO ledger_entries (
                id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
              ) VALUES (?, ?, ?, 'ROUND_4', 'BANKRUPTCY_RESCUE', ?, ?, 'Bankruptcy Rescue (+₹10,000)', ?)`
            )
            .run(randomUUID(), cleanCode, teamRow.id, rescueBonus, finalCash, now);
        }

        const updatedTeam = this.db
          .prepare('SELECT * FROM teams WHERE id = ?')
          .get(teamRow.id) as unknown as SqliteTeamRow;
        const updatedSub = this.db
          .prepare('SELECT * FROM round4_submissions WHERE id = ?')
          .get(subRow.id) as unknown as SqliteRound4Row;

        settledTeams.push({
          team: mapTeamRow(updatedTeam),
          submission: mapRound4Row(updatedSub),
        });
      }

      this.db
        .prepare(
          `UPDATE rooms SET round4_settled = 1, round4_outcome = ? WHERE code = ?`
        )
        .run(market, cleanCode);

      const updatedRoomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow;
      const totalTeams = this.countTeams(cleanCode);

      this.db.exec('COMMIT');

      return {
        room: mapRoomRow(updatedRoomRow, totalTeams),
        settledTeams,
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
    }
  }

  async awardBonus(
    roomCode: string,
    teamId: string,
    amount: number,
    label: string
  ): Promise<{ team: TeamRecord }> {
    const cleanCode = normalizeRoomCode(roomCode);

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT stage FROM rooms WHERE code = ?')
        .get(cleanCode) as { stage: RoomStage } | undefined;

      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', 'Room not found.');
      }

      const teamRow = this.db
        .prepare('SELECT * FROM teams WHERE room_code = ? AND id = ?')
        .get(cleanCode, teamId) as unknown as SqliteTeamRow | undefined;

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
      const now = new Date().toISOString();

      this.db
        .prepare('UPDATE teams SET cash = ? WHERE id = ?')
        .run(nextCash, teamRow.id);

      this.db
        .prepare(
          `INSERT INTO ledger_entries (
            id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
          ) VALUES (?, ?, ?, ?, 'BONUS_CHALLENGE', ?, ?, ?, ?)`
        )
        .run(
          randomUUID(),
          cleanCode,
          teamRow.id,
          roomRow.stage,
          amount,
          nextCash,
          label,
          now
        );

      const updated = this.db
        .prepare('SELECT * FROM teams WHERE id = ?')
        .get(teamRow.id) as unknown as SqliteTeamRow;
      this.db.exec('COMMIT');

      return { team: mapTeamRow(updated) };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
    }
  }

  async getBonus1Play(
    roomCode: string,
    teamId: string
  ): Promise<Bonus1PlayRecord | null> {
    const cleanCode = normalizeRoomCode(roomCode);
    const row = this.db
      .prepare('SELECT * FROM bonus1_plays WHERE room_code = ? AND team_id = ?')
      .get(cleanCode, teamId) as unknown as SqliteBonus1PlayRow | undefined;
    return row ? mapBonus1Row(row) : null;
  }

  async enterBonus1(
    roomCode: string,
    clientSessionId: string,
    action: 'PARTICIPATE' | 'WALK_AWAY'
  ): Promise<{ play: Bonus1PlayRecord; team: TeamRecord }> {
    const cleanCode = normalizeRoomCode(roomCode);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT stage FROM rooms WHERE code = ?')
        .get(cleanCode) as { stage: RoomStage } | undefined;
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

      const teamRow = this.db
        .prepare('SELECT * FROM teams WHERE room_code = ? AND client_session_id = ?')
        .get(cleanCode, clientSessionId) as unknown as SqliteTeamRow | undefined;
      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const existing = this.db
        .prepare('SELECT * FROM bonus1_plays WHERE room_code = ? AND team_id = ?')
        .get(cleanCode, teamRow.id) as unknown as SqliteBonus1PlayRow | undefined;
      if (existing) {
        throw new StoreError(
          409,
          'BONUS1_ALREADY_ENTERED',
          'Your team has already locked its Bonus 1 choice.'
        );
      }

      const now = new Date().toISOString();
      const playId = randomUUID();

      if (action === 'WALK_AWAY') {
        this.db
          .prepare(
            `INSERT INTO bonus1_plays (
              id, room_code, team_id, status, participant_number, entry_fee,
              dice_json, is_winner, revealed_count, payout, completed, created_at
            ) VALUES (?, ?, ?, 'WALKED_AWAY', NULL, 0, '[1,2,3]', 0, 0, 0, 1, ?)`
          )
          .run(playId, cleanCode, teamRow.id, now);

        const created = this.db
          .prepare('SELECT * FROM bonus1_plays WHERE id = ?')
          .get(playId) as unknown as SqliteBonus1PlayRow;
        this.db.exec('COMMIT');
        return { play: mapBonus1Row(created), team: mapTeamRow(teamRow) };
      }

      if (teamRow.cash < BONUS1_ENTRY_FEE) {
        throw new StoreError(
          400,
          'INSUFFICIENT_CASH',
          `You need at least ₹${BONUS1_ENTRY_FEE.toLocaleString('en-IN')} cash to participate in Bonus 1.`
        );
      }

      const nextCash = teamRow.cash - BONUS1_ENTRY_FEE;
      this.db
        .prepare('UPDATE teams SET cash = ? WHERE id = ?')
        .run(nextCash, teamRow.id);

      this.db
        .prepare(
          `INSERT INTO ledger_entries (
            id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
          ) VALUES (?, ?, ?, 'BONUS_1', 'BONUS_CHALLENGE', ?, ?, ?, ?)`
        )
        .run(
          randomUUID(),
          cleanCode,
          teamRow.id,
          -BONUS1_ENTRY_FEE,
          nextCash,
          'Bonus 1 Entry Fee — Triple Dice Jackpot',
          now
        );

      const maxRow = this.db
        .prepare(
          `SELECT COALESCE(MAX(participant_number), 0) AS max_num
           FROM bonus1_plays
           WHERE room_code = ? AND status = 'PARTICIPATING'`
        )
        .get(cleanCode) as { max_num: number };
      const participantNumber = maxRow.max_num + 1;
      const zeroIdx = participantNumber - 1;
      const blockIndex = Math.floor(zeroIdx / BONUS1_BLOCK_SIZE);
      const slotInBlock = zeroIdx % BONUS1_BLOCK_SIZE;

      let blockRow = this.db
        .prepare(
          'SELECT winning_slot FROM bonus1_blocks WHERE room_code = ? AND block_index = ?'
        )
        .get(cleanCode, blockIndex) as { winning_slot: number } | undefined;

      if (!blockRow) {
        const chosenSlot = randomInt(0, BONUS1_BLOCK_SIZE);
        this.db
          .prepare(
            'INSERT INTO bonus1_blocks (room_code, block_index, winning_slot) VALUES (?, ?, ?)'
          )
          .run(cleanCode, blockIndex, chosenSlot);
        blockRow = { winning_slot: chosenSlot };
      }

      const isWinner = slotInBlock === blockRow.winning_slot;
      const dice = generateBonus1Dice(isWinner);

      this.db
        .prepare(
          `INSERT INTO bonus1_plays (
            id, room_code, team_id, status, participant_number, entry_fee,
            dice_json, is_winner, revealed_count, payout, completed, created_at
          ) VALUES (?, ?, ?, 'PARTICIPATING', ?, ?, ?, ?, 0, 0, 0, ?)`
        )
        .run(
          playId,
          cleanCode,
          teamRow.id,
          participantNumber,
          BONUS1_ENTRY_FEE,
          JSON.stringify(dice),
          isWinner ? 1 : 0,
          now
        );

      const created = this.db
        .prepare('SELECT * FROM bonus1_plays WHERE id = ?')
        .get(playId) as unknown as SqliteBonus1PlayRow;
      const updatedTeam = this.db
        .prepare('SELECT * FROM teams WHERE id = ?')
        .get(teamRow.id) as unknown as SqliteTeamRow;
      this.db.exec('COMMIT');

      return {
        play: mapBonus1Row(created),
        team: mapTeamRow(updatedTeam),
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
    }
  }

  async rollBonus1(
    roomCode: string,
    clientSessionId: string
  ): Promise<{ play: Bonus1PlayRecord; team: TeamRecord }> {
    const cleanCode = normalizeRoomCode(roomCode);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT stage FROM rooms WHERE code = ?')
        .get(cleanCode) as { stage: RoomStage } | undefined;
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

      const teamRow = this.db
        .prepare('SELECT * FROM teams WHERE room_code = ? AND client_session_id = ?')
        .get(cleanCode, clientSessionId) as unknown as SqliteTeamRow | undefined;
      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const existing = this.db
        .prepare('SELECT * FROM bonus1_plays WHERE room_code = ? AND team_id = ?')
        .get(cleanCode, teamRow.id) as unknown as SqliteBonus1PlayRow | undefined;
      if (!existing || existing.status !== 'PARTICIPATING') {
        throw new StoreError(
          400,
          'BONUS1_NOT_ENTERED',
          'Choose Participate before rolling the die.'
        );
      }

      if (existing.completed || existing.revealed_count >= 3) {
        this.db.exec('COMMIT');
        return { play: mapBonus1Row(existing), team: mapTeamRow(teamRow) };
      }

      const nextRevealed = existing.revealed_count + 1;
      const isFinalRoll = nextRevealed >= 3;
      const payout = isFinalRoll && existing.is_winner ? BONUS1_PAYOUT : 0;

      this.db
        .prepare(
          'UPDATE bonus1_plays SET revealed_count = ?, payout = ?, completed = ? WHERE id = ?'
        )
        .run(nextRevealed, payout, isFinalRoll ? 1 : 0, existing.id);

      let updatedTeamRow = teamRow;
      if (payout > 0) {
        const nextCash = teamRow.cash + payout;
        const now = new Date().toISOString();
        this.db
          .prepare('UPDATE teams SET cash = ? WHERE id = ?')
          .run(nextCash, teamRow.id);
        this.db
          .prepare(
            `INSERT INTO ledger_entries (
              id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
            ) VALUES (?, ?, ?, 'BONUS_1', 'BONUS_CHALLENGE', ?, ?, ?, ?)`
          )
          .run(
            randomUUID(),
            cleanCode,
            teamRow.id,
            payout,
            nextCash,
            'Bonus 1 Win — Triple Dice Jackpot (₹2,500 Payout)',
            now
          );
        updatedTeamRow = this.db
          .prepare('SELECT * FROM teams WHERE id = ?')
          .get(teamRow.id) as unknown as SqliteTeamRow;
      }

      const updatedPlay = this.db
        .prepare('SELECT * FROM bonus1_plays WHERE id = ?')
        .get(existing.id) as unknown as SqliteBonus1PlayRow;
      this.db.exec('COMMIT');

      return {
        play: mapBonus1Row(updatedPlay),
        team: mapTeamRow(updatedTeamRow),
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
    }
  }

  private mapFinalBonusRow(row: {
    id: string;
    room_code: string;
    team_id: string;
    questions_json: string;
    review_json: string;
    started_at: string;
    expires_at: string;
    finished_at: string | null;
    attempted_count: number;
    correct_count: number;
    reward: number;
    completed: number;
  }): FinalBonusPlayRecord {
    return {
      id: row.id,
      roomCode: row.room_code,
      teamId: row.team_id,
      questions: JSON.parse(row.questions_json) as FinalBonusQuestion[],
      review: JSON.parse(row.review_json) as FinalBonusReviewItem[],
      startedAt: row.started_at,
      expiresAt: row.expires_at,
      finishedAt: row.finished_at,
      attemptedCount: row.attempted_count,
      correctCount: row.correct_count,
      reward: row.reward,
      completed: Boolean(row.completed),
    };
  }

  async getFinalBonusPlay(
    roomCode: string,
    teamId: string
  ): Promise<FinalBonusPlayRecord | null> {
    const cleanCode = normalizeRoomCode(roomCode);
    const row = this.db
      .prepare(
        'SELECT * FROM final_bonus_plays WHERE room_code = ? AND team_id = ?'
      )
      .get(cleanCode, teamId) as
      | Parameters<SqliteRoomStore['mapFinalBonusRow']>[0]
      | undefined;
    return row ? this.mapFinalBonusRow(row) : null;
  }

  async startFinalBonus(
    roomCode: string,
    clientSessionId: string
  ): Promise<{ play: FinalBonusPlayRecord; team: TeamRecord }> {
    const cleanCode = normalizeRoomCode(roomCode);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT stage FROM rooms WHERE code = ?')
        .get(cleanCode) as { stage: RoomStage } | undefined;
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

      const teamRow = this.db
        .prepare(
          'SELECT * FROM teams WHERE room_code = ? AND client_session_id = ?'
        )
        .get(cleanCode, clientSessionId) as unknown as
        | SqliteTeamRow
        | undefined;
      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const existing = this.db
        .prepare(
          'SELECT * FROM final_bonus_plays WHERE room_code = ? AND team_id = ?'
        )
        .get(cleanCode, teamRow.id) as
        | Parameters<SqliteRoomStore['mapFinalBonusRow']>[0]
        | undefined;

      if (existing) {
        this.db.exec('COMMIT');
        return {
          play: this.mapFinalBonusRow(existing),
          team: mapTeamRow(teamRow),
        };
      }

      const nowMs = Date.now();
      const startedAt = new Date(nowMs).toISOString();
      const expiresAt = new Date(nowMs + FINAL_BONUS_DURATION_MS).toISOString();
      const questions = generateFinalBonusQuestions();
      const playId = randomUUID();

      this.db
        .prepare(
          `INSERT INTO final_bonus_plays (
            id, room_code, team_id, questions_json, review_json,
            started_at, expires_at, finished_at, attempted_count, correct_count, reward, completed
          ) VALUES (?, ?, ?, ?, '[]', ?, ?, NULL, 0, 0, 0, 0)`
        )
        .run(
          playId,
          cleanCode,
          teamRow.id,
          JSON.stringify(questions),
          startedAt,
          expiresAt
        );

      const created = this.db
        .prepare('SELECT * FROM final_bonus_plays WHERE id = ?')
        .get(playId) as Parameters<SqliteRoomStore['mapFinalBonusRow']>[0];
      this.db.exec('COMMIT');

      return {
        play: this.mapFinalBonusRow(created),
        team: mapTeamRow(teamRow),
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
    }
  }

  async finishFinalBonus(
    roomCode: string,
    clientSessionId: string,
    responses: FinalBonusResponseItem[]
  ): Promise<{ play: FinalBonusPlayRecord; team: TeamRecord }> {
    const cleanCode = normalizeRoomCode(roomCode);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT stage FROM rooms WHERE code = ?')
        .get(cleanCode) as { stage: RoomStage } | undefined;
      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', 'Room not found.');
      }

      const teamRow = this.db
        .prepare(
          'SELECT * FROM teams WHERE room_code = ? AND client_session_id = ?'
        )
        .get(cleanCode, clientSessionId) as unknown as
        | SqliteTeamRow
        | undefined;
      if (!teamRow) {
        throw new StoreError(404, 'TEAM_NOT_FOUND', 'Team session not found.');
      }

      const existing = this.db
        .prepare(
          'SELECT * FROM final_bonus_plays WHERE room_code = ? AND team_id = ?'
        )
        .get(cleanCode, teamRow.id) as
        | Parameters<SqliteRoomStore['mapFinalBonusRow']>[0]
        | undefined;

      if (!existing) {
        throw new StoreError(
          400,
          'FINAL_BONUS_NOT_STARTED',
          'Start the 60-second Fast Fingers sprint before submitting.'
        );
      }

      if (existing.completed) {
        this.db.exec('COMMIT');
        return {
          play: this.mapFinalBonusRow(existing),
          team: mapTeamRow(teamRow),
        };
      }

      const questions = JSON.parse(
        existing.questions_json
      ) as FinalBonusQuestion[];
      const graded = gradeFinalBonusResponses(questions, responses);
      const finishedAt = new Date().toISOString();

      this.db
        .prepare(
          `UPDATE final_bonus_plays
           SET review_json = ?, finished_at = ?, attempted_count = ?, correct_count = ?, reward = ?, completed = 1
           WHERE id = ?`
        )
        .run(
          JSON.stringify(graded.review),
          finishedAt,
          graded.attemptedCount,
          graded.correctCount,
          graded.reward,
          existing.id
        );

      let updatedTeamRow = teamRow;
      if (graded.reward > 0) {
        const nextCash = teamRow.cash + graded.reward;
        this.db
          .prepare('UPDATE teams SET cash = ? WHERE id = ?')
          .run(nextCash, teamRow.id);
        this.db
          .prepare(
            `INSERT INTO ledger_entries (
              id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
            ) VALUES (?, ?, ?, 'FINAL_BONUS', 'BONUS_CHALLENGE', ?, ?, ?, ?)`
          )
          .run(
            randomUUID(),
            cleanCode,
            teamRow.id,
            graded.reward,
            nextCash,
            `Final Bonus Fast Fingers (${graded.correctCount} correct × ₹100)`,
            finishedAt
          );
        updatedTeamRow = this.db
          .prepare('SELECT * FROM teams WHERE id = ?')
          .get(teamRow.id) as unknown as SqliteTeamRow;
      }

      const updated = this.db
        .prepare('SELECT * FROM final_bonus_plays WHERE id = ?')
        .get(existing.id) as Parameters<SqliteRoomStore['mapFinalBonusRow']>[0];
      this.db.exec('COMMIT');

      return {
        play: this.mapFinalBonusRow(updated),
        team: mapTeamRow(updatedTeamRow),
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
    }
  }

  async finalizeRoom(code: string): Promise<{
    room: RoomRecord;
    leaderboard: LeaderboardEntry[];
  }> {
    const cleanCode = normalizeRoomCode(code);

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const roomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow | undefined;

      if (!roomRow) {
        throw new StoreError(404, 'ROOM_NOT_FOUND', `Room "${cleanCode}" not found.`);
      }

      if (!roomRow.finalized) {
        const now = new Date().toISOString();
        const fdTeams = this.db
          .prepare(
            'SELECT * FROM teams WHERE room_code = ? AND fixed_deposit > 0'
          )
          .all(cleanCode) as unknown as SqliteTeamRow[];

        for (const t of fdTeams) {
          this.db
            .prepare(
              `INSERT INTO ledger_entries (
                id, room_code, team_id, stage, entry_type, amount, balance_after, description, created_at
              ) VALUES (?, ?, ?, 'FINISHED', 'FD_MATURITY', ?, ?, 'Fixed Deposit maturity value added to Final Net Worth', ?)`
            )
            .run(
              randomUUID(),
              cleanCode,
              t.id,
              FIXED_DEPOSIT_MATURITY,
              t.cash + FIXED_DEPOSIT_MATURITY,
              now
            );
        }

        this.db
          .prepare(
            `UPDATE rooms SET stage = 'FINISHED', is_open = 0, finalized = 1 WHERE code = ?`
          )
          .run(cleanCode);
      }

      const updatedRoomRow = this.db
        .prepare('SELECT * FROM rooms WHERE code = ?')
        .get(cleanCode) as unknown as SqliteRoomRow;
      const totalTeams = this.countTeams(cleanCode);

      this.db.exec('COMMIT');

      const leaderboard = await this.getLeaderboard(cleanCode);
      return {
        room: mapRoomRow(updatedRoomRow, totalTeams),
        leaderboard,
      };
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Already rolled back
      }
      throw error;
    }
  }

  async getLeaderboard(code: string): Promise<LeaderboardEntry[]> {
    const cleanCode = normalizeRoomCode(code);
    const rows = this.db
      .prepare('SELECT * FROM teams WHERE room_code = ?')
      .all(cleanCode) as unknown as SqliteTeamRow[];

    const ranked = rows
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
        // Tie-breaker: higher available cash wins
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

    const rows = this.db
      .prepare(
        `SELECT
           t.id, t.team_code, t.team_name, t.players_json, t.cash,
           t.fixed_deposit, t.debt, t.product_type, t.product_locked, t.created_at,
           r1.total_profit AS round1_profit,
           r1.booster_bonus AS round1_booster,
           CASE WHEN r1.id IS NOT NULL THEN 1 ELSE 0 END AS round1_submitted,
           r2.option_id AS round2_option,
           r2.net_result AS round2_net,
           r2.booster_bonus AS round2_booster,
           r2.crash_refund AS round2_crash,
           r2.rescue_bonus AS round2_rescue,
           CASE WHEN r2.id IS NOT NULL THEN 1 ELSE 0 END AS round2_submitted,
           r3.option_id AS round3_option,
           r3.net_result AS round3_net,
           r3.booster_bonus AS round3_booster,
           r3.crash_refund AS round3_crash,
           r3.rescue_bonus AS round3_rescue,
           CASE WHEN r3.id IS NOT NULL THEN 1 ELSE 0 END AS round3_submitted,
           r4.insurance_plan AS round4_plan,
           r4.net_result AS round4_net,
           CASE WHEN r4.id IS NOT NULL THEN 1 ELSE 0 END AS round4_submitted
         FROM teams t
         LEFT JOIN round1_submissions r1
           ON r1.team_id = t.id AND r1.room_code = t.room_code
         LEFT JOIN round2_submissions r2
           ON r2.team_id = t.id AND r2.room_code = t.room_code
         LEFT JOIN round3_submissions r3
           ON r3.team_id = t.id AND r3.room_code = t.room_code
         LEFT JOIN round4_submissions r4
           ON r4.team_id = t.id AND r4.room_code = t.room_code
         WHERE t.room_code = ?
         ORDER BY t.team_number ASC`
      )
      .all(cleanCode) as Array<{
      id: string;
      team_code: string;
      team_name: string;
      players_json: string;
      cash: number;
      fixed_deposit: number;
      debt: number;
      product_type: ProductType;
      product_locked: number;
      created_at: string;
      round1_profit: number | null;
      round1_booster: number | null;
      round1_submitted: number;
      round2_option: Round2Option | null;
      round2_net: number | null;
      round2_booster: number | null;
      round2_crash: number | null;
      round2_rescue: number | null;
      round2_submitted: number;
      round3_option: Round3LoanOption | null;
      round3_net: number | null;
      round3_booster: number | null;
      round3_crash: number | null;
      round3_rescue: number | null;
      round3_submitted: number;
      round4_plan: Round4InsurancePlan | null;
      round4_net: number | null;
      round4_submitted: number;
    }>;

    const teams: OrganiserTeamSummary[] = rows.map((row) => ({
      id: row.id,
      teamCode: row.team_code,
      teamName: row.team_name,
      playerCount: (JSON.parse(row.players_json) as string[]).length,
      cash: row.cash,
      fixedDeposit: row.fixed_deposit,
      debt: row.debt,
      finalNetWorth: computeNetWorth(
        row.cash,
        row.fixed_deposit,
        row.debt
      ).finalNetWorth,
      productType: row.product_type,
      productLocked: Boolean(row.product_locked),
      round1Submitted: Boolean(row.round1_submitted),
      round1Profit:
        row.round1_profit !== null
          ? row.round1_profit + (row.round1_booster ?? 0)
          : null,
      round2Submitted: Boolean(row.round2_submitted),
      round2Option: row.round2_option,
      round2Net:
        row.round2_net !== null
          ? row.round2_net +
            (row.round2_booster ?? 0) +
            (row.round2_crash ?? 0) +
            (row.round2_rescue ?? 0)
          : null,
      round3Submitted: Boolean(row.round3_submitted),
      round3Option: row.round3_option,
      round3Net:
        row.round3_net !== null
          ? row.round3_net +
            (row.round3_booster ?? 0) +
            (row.round3_crash ?? 0) +
            (row.round3_rescue ?? 0)
          : null,
      round4Submitted: Boolean(row.round4_submitted),
      round4Plan: row.round4_plan,
      round4Net: row.round4_net,
      createdAt: row.created_at,
    }));

    const bonus1Rows = this.db
      .prepare(
        `SELECT b.status, b.is_winner, b.completed, b.dice_json, t.team_code, t.team_name
         FROM bonus1_plays b
         JOIN teams t ON t.id = b.team_id
         WHERE b.room_code = ?
         ORDER BY b.participant_number ASC`
      )
      .all(cleanCode) as Array<{
      status: Bonus1Status;
      is_winner: number;
      completed: number;
      dice_json: string;
      team_code: string;
      team_name: string;
    }>;

    const bonus1Stats: Bonus1AdminStats = {
      participatingCount: bonus1Rows.filter(
        (r) => r.status === 'PARTICIPATING'
      ).length,
      walkedAwayCount: bonus1Rows.filter((r) => r.status === 'WALKED_AWAY')
        .length,
      completedCount: bonus1Rows.filter(
        (r) => r.status === 'PARTICIPATING' && Boolean(r.completed)
      ).length,
      winnersCount: bonus1Rows.filter(
        (r) => Boolean(r.is_winner) && Boolean(r.completed)
      ).length,
      winners: bonus1Rows
        .filter((r) => Boolean(r.is_winner) && Boolean(r.completed))
        .map((r) => ({
          teamCode: r.team_code,
          teamName: r.team_name,
          dice: JSON.parse(r.dice_json) as [number, number, number],
        })),
    };

    const finalBonusRows = this.db
      .prepare(
        `SELECT completed, correct_count, reward
         FROM final_bonus_plays
         WHERE room_code = ?`
      )
      .all(cleanCode) as Array<{
      completed: number;
      correct_count: number;
      reward: number;
    }>;

    const finalBonusStats: FinalBonusAdminStats = {
      startedCount: finalBonusRows.length,
      completedCount: finalBonusRows.filter((r) => Boolean(r.completed)).length,
      topCorrectCount: finalBonusRows.reduce(
        (max, r) => (r.completed && r.correct_count > max ? r.correct_count : max),
        0
      ),
      totalRewardCredited: finalBonusRows.reduce(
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
    this.db.close();
  }
}
