import type {
  FinalBonusAdminStats,
  FinalBonusPlayRecord,
  FinalBonusResponseItem,
} from './finalBonusRules.js';
import type { ProductType } from './products.js';
import type { DealAssignment, Round1LevelId } from './round1Presets.js';
import type {
  Round2Option,
  Round2Outcome,
  Round2TeamOutcome,
} from './round2Rules.js';
import type { Round3LoanOption, Round3MarketOutcome } from './round3Rules.js';
import type {
  Round4Allocation,
  Round4InsurancePlan,
  Round4MarketCondition,
} from './round4Rules.js';

export const STARTING_CASH = 100_000;
export const FIXED_DEPOSIT_MATURITY = 21_600;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

export type RoomStage =
  | 'LOBBY'
  | 'PRODUCT_MARKET'
  | 'ROUND_1'
  | 'BONUS_1'
  | 'ROUND_2'
  | 'ROUND_3'
  | 'ROUND_4'
  | 'FINAL_BONUS'
  | 'FINISHED';

export const STAGE_ORDER: RoomStage[] = [
  'LOBBY',
  'PRODUCT_MARKET',
  'ROUND_1',
  'BONUS_1',
  'ROUND_2',
  'ROUND_3',
  'ROUND_4',
  'FINAL_BONUS',
  'FINISHED',
];

export interface RoomRecord {
  code: string;
  stage: RoomStage;
  isOpen: boolean;
  round1Level: Round1LevelId;
  round1Settled: boolean;
  round2Settled: boolean;
  round2Outcome: Round2Outcome | null;
  round3Settled: boolean;
  round3Outcome: Round3MarketOutcome | null;
  round4Settled: boolean;
  round4Outcome: Round4MarketCondition | null;
  finalized: boolean;
  teamCount: number;
  createdAt: string;
}

export interface TeamRecord {
  id: string;
  roomCode: string;
  teamNumber: number;
  teamCode: string;
  teamName: string;
  players: string[];
  clientSessionId: string;
  cash: number;
  fixedDeposit: number;
  debt: number;
  productType: ProductType;
  productLocked: boolean;
  bankruptcyUsed: boolean;
  createdAt: string;
}

export interface Round1SubmissionRecord {
  id: string;
  roomCode: string;
  teamId: string;
  level: Round1LevelId;
  assignments: DealAssignment[];
  totalCost: number;
  dealsProfit: number;
  bonusProfit: number;
  totalProfit: number;
  boosterBonus: number;
  settled: boolean;
  createdAt: string;
}

export interface Round2SubmissionRecord {
  id: string;
  roomCode: string;
  teamId: string;
  optionId: Round2Option;
  stake: number;
  won: boolean | null;
  playedOutcome: Round2TeamOutcome | null;
  netResult: number;
  boosterBonus: number;
  crashRefund: number;
  rescueBonus: number;
  settled: boolean;
  createdAt: string;
}

export interface Round3SubmissionRecord {
  id: string;
  roomCode: string;
  teamId: string;
  optionId: Round3LoanOption;
  borrowAmount: number;
  repayAmount: number;
  totalInvested: number;
  netResult: number;
  boosterBonus: number;
  crashRefund: number;
  rescueBonus: number;
  debtAdded: number;
  settled: boolean;
  createdAt: string;
}

export interface Round4SubmissionRecord {
  id: string;
  roomCode: string;
  teamId: string;
  allocation: Round4Allocation;
  insurancePlan: Round4InsurancePlan;
  investedAmount: number;
  grossResult: number;
  insurancePremium: number;
  insuranceRefund: number;
  boosterBonus: number;
  crashRefund: number;
  rescueBonus: number;
  netResult: number;
  debtAdded: number;
  settled: boolean;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  teamId: string;
  teamCode: string;
  teamName: string;
  availableCash: number;
  fdMaturityValue: number;
  outstandingDebt: number;
  finalNetWorth: number;
}

export interface LedgerEntryRecord {
  id: string;
  stage: RoomStage;
  entryType: string;
  amount: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
}

export type Bonus1Status = 'PARTICIPATING' | 'WALKED_AWAY';

export interface Bonus1PlayRecord {
  id: string;
  roomCode: string;
  teamId: string;
  status: Bonus1Status;
  participantNumber: number | null;
  entryFee: number;
  dice: [number, number, number];
  isWinner: boolean;
  revealedCount: number;
  payout: number;
  completed: boolean;
  createdAt: string;
}

export interface Bonus1PlayerView {
  status: Bonus1Status;
  entryFee: number;
  revealedCount: number;
  revealedRolls: number[];
  completed: boolean;
  won: boolean;
  payout: number;
}

export interface Bonus1AdminStats {
  participatingCount: number;
  walkedAwayCount: number;
  completedCount: number;
  winnersCount: number;
  winners: Array<{
    teamCode: string;
    teamName: string;
    dice: [number, number, number];
  }>;
}

export interface OrganiserTeamSummary {
  id: string;
  teamCode: string;
  teamName: string;
  playerCount: number;
  cash: number;
  fixedDeposit: number;
  debt: number;
  finalNetWorth: number;
  productType: ProductType;
  productLocked: boolean;
  round1Submitted: boolean;
  round1Profit: number | null;
  round2Submitted: boolean;
  round2Option: Round2Option | null;
  round2Net: number | null;
  round3Submitted: boolean;
  round3Option: Round3LoanOption | null;
  round3Net: number | null;
  round4Submitted: boolean;
  round4Plan: Round4InsurancePlan | null;
  round4Net: number | null;
  createdAt: string;
}

export interface JoinTeamInput {
  roomCode: string;
  teamName: string;
  players: string[];
  clientSessionId: string;
}

export interface JoinTeamResult {
  room: RoomRecord;
  team: TeamRecord;
  isRejoin: boolean;
}

export interface RoomStore {
  readonly driver: 'sqlite' | 'postgres';
  init(defaultRoomCode: string): Promise<void>;
  getRoom(code: string): Promise<RoomRecord | null>;
  createOrOpenRoom(code: string): Promise<RoomRecord>;
  setRoomRegistrationOpen(code: string, isOpen: boolean): Promise<RoomRecord>;
  setRoomStage(code: string, stage: RoomStage): Promise<RoomRecord>;
  setRound1Level(code: string, level: Round1LevelId): Promise<RoomRecord>;
  deleteTeam(
    roomCode: string,
    teamId: string
  ): Promise<{ room: RoomRecord; deletedTeamId: string; deletedTeamCode: string }>;
  resetRoom(code: string): Promise<{ room: RoomRecord; clearedTeamIds: string[] }>;
  joinTeam(input: JoinTeamInput): Promise<JoinTeamResult>;
  getTeamBySession(roomCode: string, clientSessionId: string): Promise<TeamRecord | null>;
  getTeamLedger(roomCode: string, teamId: string): Promise<LedgerEntryRecord[]>;
  selectProduct(
    roomCode: string,
    clientSessionId: string,
    productType: ProductType
  ): Promise<{ team: TeamRecord; productSubmittedCount: number }>;
  getRound1Submission(
    roomCode: string,
    teamId: string
  ): Promise<Round1SubmissionRecord | null>;
  submitRound1(
    roomCode: string,
    clientSessionId: string,
    assignments: DealAssignment[]
  ): Promise<{
    submission: Round1SubmissionRecord;
    round1SubmittedCount: number;
  }>;
  settleRound1(code: string): Promise<{
    room: RoomRecord;
    settledTeams: Array<{
      team: TeamRecord;
      submission: Round1SubmissionRecord;
    }>;
  }>;
  getRound2Submission(
    roomCode: string,
    teamId: string
  ): Promise<Round2SubmissionRecord | null>;
  submitRound2(
    roomCode: string,
    clientSessionId: string,
    optionId: Round2Option
  ): Promise<{
    submission: Round2SubmissionRecord;
    round2SubmittedCount: number;
  }>;
  playRound2(
    roomCode: string,
    clientSessionId: string,
    pickedSlot?: number
  ): Promise<{
    submission: Round2SubmissionRecord;
    team: TeamRecord;
  }>;
  settleRound2(
    code: string,
    outcome?: Round2Outcome | null
  ): Promise<{
    room: RoomRecord;
    settledTeams: Array<{
      team: TeamRecord;
      submission: Round2SubmissionRecord;
    }>;
  }>;
  getRound3Submission(
    roomCode: string,
    teamId: string
  ): Promise<Round3SubmissionRecord | null>;
  submitRound3(
    roomCode: string,
    clientSessionId: string,
    optionId: Round3LoanOption
  ): Promise<{
    submission: Round3SubmissionRecord;
    round3SubmittedCount: number;
  }>;
  settleRound3(
    code: string,
    outcome: Round3MarketOutcome
  ): Promise<{
    room: RoomRecord;
    settledTeams: Array<{
      team: TeamRecord;
      submission: Round3SubmissionRecord;
    }>;
  }>;
  getRound4Submission(
    roomCode: string,
    teamId: string
  ): Promise<Round4SubmissionRecord | null>;
  submitRound4(
    roomCode: string,
    clientSessionId: string,
    allocation: Round4Allocation,
    insurancePlan: Round4InsurancePlan
  ): Promise<{
    submission: Round4SubmissionRecord;
    round4SubmittedCount: number;
  }>;
  settleRound4(
    code: string,
    market: Round4MarketCondition
  ): Promise<{
    room: RoomRecord;
    settledTeams: Array<{
      team: TeamRecord;
      submission: Round4SubmissionRecord;
    }>;
  }>;
  awardBonus(
    roomCode: string,
    teamId: string,
    amount: number,
    label: string
  ): Promise<{ team: TeamRecord }>;
  getBonus1Play(
    roomCode: string,
    teamId: string
  ): Promise<Bonus1PlayRecord | null>;
  enterBonus1(
    roomCode: string,
    clientSessionId: string,
    action: 'PARTICIPATE' | 'WALK_AWAY'
  ): Promise<{ play: Bonus1PlayRecord; team: TeamRecord }>;
  rollBonus1(
    roomCode: string,
    clientSessionId: string
  ): Promise<{ play: Bonus1PlayRecord; team: TeamRecord }>;
  getFinalBonusPlay(
    roomCode: string,
    teamId: string
  ): Promise<FinalBonusPlayRecord | null>;
  startFinalBonus(
    roomCode: string,
    clientSessionId: string
  ): Promise<{ play: FinalBonusPlayRecord; team: TeamRecord }>;
  finishFinalBonus(
    roomCode: string,
    clientSessionId: string,
    responses: FinalBonusResponseItem[]
  ): Promise<{ play: FinalBonusPlayRecord; team: TeamRecord }>;
  finalizeRoom(code: string): Promise<{
    room: RoomRecord;
    leaderboard: LeaderboardEntry[];
  }>;
  getLeaderboard(code: string): Promise<LeaderboardEntry[]>;
  listOrganiserTeams(roomCode: string): Promise<{
    room: RoomRecord;
    teams: OrganiserTeamSummary[];
    productSubmittedCount: number;
    round1SubmittedCount: number;
    round2SubmittedCount: number;
    round3SubmittedCount: number;
    round4SubmittedCount: number;
    bonus1Stats: Bonus1AdminStats;
    finalBonusStats: FinalBonusAdminStats;
  }>;
  close(): Promise<void>;
}

export class StoreError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'StoreError';
  }
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

export function normalizeTeamName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function formatTeamCode(teamNumber: number): string {
  return `QC-${String(teamNumber).padStart(3, '0')}`;
}
