export type ProductType =
  | 'NONE'
  | 'INCOME_BOOSTER'
  | 'CRASH_INSURANCE'
  | 'BANKRUPTCY_RESCUE'
  | 'FIXED_DEPOSIT';

export interface ProductInfo {
  type: ProductType;
  name: string;
  cost: number;
  costLabel: string;
  lockedDeposit: number;
  maturityValue: number;
  shortBenefit: string;
  ruleDetail: string;
}

export const PRODUCT_OPTIONS: ProductInfo[] = [
  {
    type: 'INCOME_BOOSTER',
    name: 'Income Booster',
    cost: 8_000,
    costLabel: 'Cost: ₹8,000',
    lockedDeposit: 0,
    maturityValue: 0,
    shortBenefit: 'Adds +10% of your positive profit in every profitable round.',
    ruleDetail: 'No payout cap. Does not pay on losses or total capital.',
  },
  {
    type: 'CRASH_INSURANCE',
    name: 'Crash Insurance',
    cost: 6_000,
    costLabel: 'Cost: ₹6,000',
    lockedDeposit: 0,
    maturityValue: 0,
    shortBenefit: 'Refunds 25% of an eligible big round loss (max ₹20,000/round).',
    ruleDetail: 'Triggers when eligible loss strictly exceeds 40% of opening cash.',
  },
  {
    type: 'BANKRUPTCY_RESCUE',
    name: 'Bankruptcy Rescue',
    cost: 5_000,
    costLabel: 'Cost: ₹5,000',
    lockedDeposit: 0,
    maturityValue: 0,
    shortBenefit: 'Adds ₹10,000 emergency cash once if cash reaches ₹0 or below.',
    ruleDetail: 'One-time rescue only. Outstanding debt is still payable.',
  },
  {
    type: 'FIXED_DEPOSIT',
    name: 'Fixed Deposit',
    cost: 20_000,
    costLabel: 'Locks: ₹20,000',
    lockedDeposit: 20_000,
    maturityValue: 21_600,
    shortBenefit: 'Locks ₹20,000 safely and returns ₹21,600 at final settlement.',
    ruleDetail: 'Locked ₹20,000 cannot be spent during the 4 rounds.',
  },
  {
    type: 'NONE',
    name: 'No Product',
    cost: 0,
    costLabel: 'Cost: ₹0',
    lockedDeposit: 0,
    maturityValue: 0,
    shortBenefit: 'Skip buying any product and keep your full ₹1,00,000 cash.',
    ruleDetail: 'Maximum liquidity for Round 1 deals and investments.',
  },
];

export const PRODUCT_BY_TYPE: Record<ProductType, ProductInfo> =
  Object.fromEntries(PRODUCT_OPTIONS.map((p) => [p.type, p])) as Record<
    ProductType,
    ProductInfo
  >;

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

export const STAGE_LABELS: Record<RoomStage, string> = {
  LOBBY: 'Waiting Lobby',
  PRODUCT_MARKET: 'Pre-Game: Product Market',
  ROUND_1: 'Round 1 — Investment Optimizer',
  BONUS_1: 'Bonus Break 1 — Triple Dice Jackpot',
  ROUND_2: 'Round 2 — Probability Casino',
  ROUND_3: 'Round 3 — The Leverage Trap',
  ROUND_4: 'Round 4 — Portfolio Insurance',
  FINAL_BONUS: 'Final Bonus — Fast Fingers (60s)',
  FINISHED: 'Final Settlement',
};

export type Round1LevelId = 'LEVEL_1';
export type WalletId = 'W1';

export interface Round1Wallet {
  id: WalletId;
  name: string;
  budget: number;
}

export interface Round1Deal {
  id: string;
  name: string;
  cost: number;
  profitPercent: number;
  allowedWallets: WalletId[];
}

export interface Round1Config {
  level: Round1LevelId;
  title: string;
  subtitle: string;
  wallets: Round1Wallet[];
  deals: Round1Deal[];
}

export interface DealAssignment {
  dealId: string;
  walletId: WalletId;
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

export interface Round1StateResponse {
  config: Round1Config;
  submission: Round1SubmissionRecord | null;
  round1Settled: boolean;
}

export type Round2Option = 'OPTION_A' | 'OPTION_B' | 'OPTION_C' | 'SKIP';
export type CardColor = 'RED' | 'BLACK';
export type CardSuit = 'HEARTS' | 'DIAMONDS' | 'SPADES' | 'CLUBS';

export interface Round2TeamOutcome {
  singleDie?: number;
  twoDice?: [number, number];
  cardColor?: CardColor;
  cardSuit?: CardSuit;
  cardRank?: string;
  pickedSlot?: number;
}

export interface Round2Outcome {
  singleDie: number;
  twoDice: [number, number];
  cardColor: CardColor;
}

export interface Round2OptionMeta {
  id: Round2Option;
  title: string;
  stake: number;
  winNetProfit: number;
  probabilityLabel: string;
  expectedValueLabel: string;
  ruleSummary: string;
}

export const ROUND2_STAKE = 5_000;

export const ROUND2_OPTION_LIST: Round2OptionMeta[] = [
  {
    id: 'OPTION_A',
    title: 'Option A — The Four-Sided Advantage',
    stake: ROUND2_STAKE,
    winNetProfit: 3_000,
    probabilityLabel: '4/6 (66.67%)',
    expectedValueLabel: '+₹333.33',
    ruleSummary: 'Roll 1 die: 1, 2, 3, or 4 wins +₹3,000 net. 5 or 6 loses ₹5,000.',
  },
  {
    id: 'OPTION_B',
    title: 'Option B — The Prime Sum',
    stake: ROUND2_STAKE,
    winNetProfit: 7_000,
    probabilityLabel: '15/36 (41.67%)',
    expectedValueLabel: '₹0',
    ruleSummary:
      'Roll 2 dice: prime sum (2, 3, 5, 7, 11) wins +₹7,000 net. Otherwise loses ₹5,000.',
  },
  {
    id: 'OPTION_C',
    title: 'Option C — Red or Black',
    stake: ROUND2_STAKE,
    winNetProfit: 5_000,
    probabilityLabel: '26/52 (50.00%)',
    expectedValueLabel: '₹0',
    ruleSummary:
      'Draw 1 card (52-card deck): Red wins +₹5,000 net. Black loses ₹5,000.',
  },
  {
    id: 'SKIP',
    title: 'Skip Round 2 Bet',
    stake: 0,
    winNetProfit: 0,
    probabilityLabel: '100% Safe',
    expectedValueLabel: '₹0',
    ruleSummary: 'Keep your cash untouched (₹0 stake, ₹0 gain or loss).',
  },
];

export const ROUND2_BY_ID: Record<Round2Option, Round2OptionMeta> =
  Object.fromEntries(ROUND2_OPTION_LIST.map((o) => [o.id, o])) as Record<
    Round2Option,
    Round2OptionMeta
  >;

export interface Round2SubmissionRecord {
  id: string;
  roomCode: string;
  teamId: string;
  optionId: Round2Option;
  stake: number;
  won: boolean | null;
  playedOutcome?: Round2TeamOutcome | null;
  netResult: number;
  boosterBonus: number;
  crashRefund: number;
  rescueBonus: number;
  settled: boolean;
  createdAt: string;
}

export interface Round2StateResponse {
  submission: Round2SubmissionRecord | null;
  round2Settled: boolean;
  outcome: Round2Outcome | null;
}

export type Round3LoanOption = 'NO_LOAN' | 'SMALL' | 'MEDIUM' | 'LARGE' | 'SKIP';
export type Round3MarketOutcome = 'BOOM' | 'CRASH';

export const ROUND3_OWN_INVESTMENT = 50_000;

export interface Round3OptionMeta {
  id: Round3LoanOption;
  title: string;
  borrowAmount: number;
  repayAmount: number;
  interestCost: number;
  totalInvested: number;
  boomResult: number;
  crashResult: number;
  averageResult: number;
  description: string;
}

export const ROUND3_OPTION_LIST: Round3OptionMeta[] = [
  {
    id: 'NO_LOAN',
    title: 'No Loan (Own Money Only)',
    borrowAmount: 0,
    repayAmount: 0,
    interestCost: 0,
    totalInvested: 50_000,
    boomResult: 15_000,
    crashResult: -25_000,
    averageResult: 7_000,
    description: 'Invest ₹50,000 of your own cash with ₹0 borrowed.',
  },
  {
    id: 'SMALL',
    title: 'Small Loan (+₹20,000)',
    borrowAmount: 20_000,
    repayAmount: 22_000,
    interestCost: 2_000,
    totalInvested: 70_000,
    boomResult: 19_000,
    crashResult: -37_000,
    averageResult: 7_800,
    description: 'Borrow ₹20,000, repay ₹22,000 (10% interest). Total ₹70,000 invested.',
  },
  {
    id: 'MEDIUM',
    title: 'Medium Loan (+₹50,000)',
    borrowAmount: 50_000,
    repayAmount: 57_500,
    interestCost: 7_500,
    totalInvested: 100_000,
    boomResult: 22_500,
    crashResult: -57_500,
    averageResult: 6_500,
    description: 'Borrow ₹50,000, repay ₹57,500 (15% interest). Total ₹1,00,000 invested.',
  },
  {
    id: 'LARGE',
    title: 'Large Loan (+₹1,00,000)',
    borrowAmount: 100_000,
    repayAmount: 120_000,
    interestCost: 20_000,
    totalInvested: 150_000,
    boomResult: 25_000,
    crashResult: -95_000,
    averageResult: 1_000,
    description: 'Borrow ₹1,00,000, repay ₹1,20,000 (20% interest). Total ₹1,50,000 invested.',
  },
];

export const ROUND3_BY_ID: Record<Round3LoanOption, Round3OptionMeta> = {
  ...Object.fromEntries(ROUND3_OPTION_LIST.map((o) => [o.id, o])),
  SKIP: {
    id: 'SKIP',
    title: 'Sit Out Round 3',
    borrowAmount: 0,
    repayAmount: 0,
    interestCost: 0,
    totalInvested: 0,
    boomResult: 0,
    crashResult: 0,
    averageResult: 0,
    description: 'Cash below ₹50,000 — cannot enter Round 3 investment.',
  },
} as Record<Round3LoanOption, Round3OptionMeta>;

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

export interface Round3StateResponse {
  submission: Round3SubmissionRecord | null;
  round3Settled: boolean;
  outcome: Round3MarketOutcome | null;
}

export type Round4MarketCondition = 'NORMAL' | 'SMALL_DIP' | 'HEAVY_CRASH';
export type Round4InsurancePlan = 'NONE' | 'HALF_SHIELD' | 'CRASH_SHIELD';

export interface Round4Allocation {
  stable: number;
  growth: number;
  highRisk: number;
  cash: number;
}

export const ROUND4_INSURANCE_OPTIONS: Array<{
  id: Round4InsurancePlan;
  name: string;
  premiumRate: number;
  summary: string;
}> = [
  {
    id: 'NONE',
    name: 'Plan 0 — None (0% Fee)',
    premiumRate: 0,
    summary: 'No upfront cost. Bear 100% of any portfolio loss.',
  },
  {
    id: 'HALF_SHIELD',
    name: 'Plan 1 — Half Shield (10% Fee)',
    premiumRate: 0.1,
    summary: 'Costs 10% of invested money; refunds 50% of gross portfolio loss.',
  },
  {
    id: 'CRASH_SHIELD',
    name: 'Plan 2 — Crash Shield (6% Fee)',
    premiumRate: 0.06,
    summary:
      'Costs 6% of invested money; refunds portfolio loss beyond 20% of invested amount.',
  },
];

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

export interface Round4StateResponse {
  submission: Round4SubmissionRecord | null;
  round4Settled: boolean;
  outcome: Round4MarketCondition | null;
}

export interface BonusChallengePreset {
  id: string;
  name: string;
  category: 'DICE' | 'CARD' | 'LADDER';
  amount: number;
  description: string;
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

export interface BonusStateResponse {
  presets: BonusChallengePreset[];
  bonusEntries: LedgerEntryRecord[];
}

export type Bonus1Status = 'PARTICIPATING' | 'WALKED_AWAY';

export interface Bonus1PlayerView {
  status: Bonus1Status;
  entryFee: number;
  revealedCount: number;
  revealedRolls: number[];
  completed: boolean;
  won: boolean;
  payout: number;
}

export interface Bonus1StateResponse {
  play: Bonus1PlayerView | null;
  entryFee: number;
  payout: number;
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

export interface RoundStandingsResponse {
  totalTeams: number;
  top5: LeaderboardEntry[];
  myEntry: LeaderboardEntry | null;
}

export interface FinalStateResponse {
  finalized: boolean;
  totalTeams: number;
  topLeaderboard: LeaderboardEntry[];
  myEntry: LeaderboardEntry | null;
  ledger: LedgerEntryRecord[];
}

export interface RoomState {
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
  createdAt?: string;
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

export interface FinalBonusPublicQuestion {
  idx: number;
  prompt: string;
}

export interface FinalBonusResponseItem {
  idx: number;
  answer: number;
}

export interface FinalBonusReviewItem {
  idx: number;
  prompt: string;
  userAnswer: number | null;
  correctAnswer: number;
  correct: boolean;
}

export interface FinalBonusPlayerView {
  startedAt: string;
  expiresAt: string;
  durationSeconds: number;
  rewardPerCorrect: number;
  questions: FinalBonusPublicQuestion[];
  completed: boolean;
  finishedAt: string | null;
  attemptedCount: number;
  correctCount: number;
  reward: number;
  review: FinalBonusReviewItem[];
}

export interface FinalBonusStateResponse {
  play: FinalBonusPlayerView | null;
  durationSeconds: number;
  rewardPerCorrect: number;
}

export interface FinalBonusAdminStats {
  startedCount: number;
  completedCount: number;
  topCorrectCount: number;
  totalRewardCredited: number;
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

export interface OrganiserRoomSnapshot {
  room: RoomState;
  teams: OrganiserTeamSummary[];
  productSubmittedCount: number;
  round1SubmittedCount: number;
  round2SubmittedCount: number;
  round3SubmittedCount: number;
  round4SubmittedCount: number;
  bonus1Stats?: Bonus1AdminStats;
  finalBonusStats?: FinalBonusAdminStats;
  bonusPresets?: BonusChallengePreset[];
}

export interface TeamEntryPayload {
  roomCode: string;
  teamName: string;
  players: string[];
  clientSessionId: string;
}

export interface JoinRoomResponse {
  room: RoomState;
  team: TeamRecord;
  isRejoin: boolean;
}
