export type Round3LoanOption = 'NO_LOAN' | 'SMALL' | 'MEDIUM' | 'LARGE' | 'SKIP';
export type Round3MarketOutcome = 'BOOM' | 'CRASH';

export const ROUND3_OWN_INVESTMENT = 50_000;
export const ROUND3_BOOM_RETURN = 0.3;
export const ROUND3_CRASH_RETURN = -0.5;

export interface Round3OptionMeta {
  id: Round3LoanOption;
  title: string;
  ownCashRequired: number;
  borrowAmount: number;
  repayAmount: number;
  interestCost: number;
  totalInvested: number;
  boomResult: number;
  crashResult: number;
  averageResult: number;
  description: string;
}

export const ROUND3_OPTIONS: Record<Round3LoanOption, Round3OptionMeta> = {
  NO_LOAN: {
    id: 'NO_LOAN',
    title: 'No Loan (Own Money Only)',
    ownCashRequired: ROUND3_OWN_INVESTMENT,
    borrowAmount: 0,
    repayAmount: 0,
    interestCost: 0,
    totalInvested: 50_000,
    boomResult: 15_000,
    crashResult: -25_000,
    averageResult: 7_000,
    description: 'Invest ₹50,000 of your own cash with ₹0 bank borrowing.',
  },
  SMALL: {
    id: 'SMALL',
    title: 'Small Loan (+₹20,000)',
    ownCashRequired: ROUND3_OWN_INVESTMENT,
    borrowAmount: 20_000,
    repayAmount: 22_000,
    interestCost: 2_000,
    totalInvested: 70_000,
    boomResult: 19_000,
    crashResult: -37_000,
    averageResult: 7_800,
    description: 'Borrow ₹20,000 (10% interest, repay ₹22,000). Total ₹70,000 invested.',
  },
  MEDIUM: {
    id: 'MEDIUM',
    title: 'Medium Loan (+₹50,000)',
    ownCashRequired: ROUND3_OWN_INVESTMENT,
    borrowAmount: 50_000,
    repayAmount: 57_500,
    interestCost: 7_500,
    totalInvested: 100_000,
    boomResult: 22_500,
    crashResult: -57_500,
    averageResult: 6_500,
    description: 'Borrow ₹50,000 (15% interest, repay ₹57,500). Total ₹1,00,000 invested.',
  },
  LARGE: {
    id: 'LARGE',
    title: 'Large Loan (+₹1,00,000)',
    ownCashRequired: ROUND3_OWN_INVESTMENT,
    borrowAmount: 100_000,
    repayAmount: 120_000,
    interestCost: 20_000,
    totalInvested: 150_000,
    boomResult: 25_000,
    crashResult: -95_000,
    averageResult: 1_000,
    description: 'Borrow ₹1,00,000 (20% interest, repay ₹1,20,000). Total ₹1,50,000 invested.',
  },
  SKIP: {
    id: 'SKIP',
    title: 'Sit Out Round 3',
    ownCashRequired: 0,
    borrowAmount: 0,
    repayAmount: 0,
    interestCost: 0,
    totalInvested: 0,
    boomResult: 0,
    crashResult: 0,
    averageResult: 0,
    description: 'Available only if cash is below ₹50,000.',
  },
};

export function isValidRound3Option(value: unknown): value is Round3LoanOption {
  return typeof value === 'string' && value in ROUND3_OPTIONS;
}

export function isValidRound3Outcome(
  value: unknown
): value is Round3MarketOutcome {
  return value === 'BOOM' || value === 'CRASH';
}

export function evaluateRound3Result(
  optionId: Round3LoanOption,
  marketOutcome: Round3MarketOutcome
): number {
  if (optionId === 'SKIP') return 0;
  const meta = ROUND3_OPTIONS[optionId];
  const marketReturn =
    marketOutcome === 'BOOM' ? ROUND3_BOOM_RETURN : ROUND3_CRASH_RETURN;
  return Math.round(meta.totalInvested * marketReturn) - meta.interestCost;
}
