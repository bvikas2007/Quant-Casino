import { randomInt } from 'node:crypto';
import type { ProductType } from './products.js';

export type Round2Option = 'OPTION_A' | 'OPTION_B' | 'OPTION_C' | 'SKIP';
export type CardColor = 'RED' | 'BLACK';
export type CardSuit = 'HEARTS' | 'DIAMONDS' | 'SPADES' | 'CLUBS';

export const ROUND2_STAKE = 5_000;
export const PRIME_SUMS = new Set([2, 3, 5, 7, 11]);
const CARD_SUITS: CardSuit[] = ['HEARTS', 'DIAMONDS', 'SPADES', 'CLUBS'];
const CARD_RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export interface Round2TeamOutcome {
  singleDie?: number;
  twoDice?: [number, number];
  cardColor?: CardColor;
  cardSuit?: CardSuit;
  cardRank?: string;
  pickedSlot?: number;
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

export const ROUND2_OPTIONS: Record<Round2Option, Round2OptionMeta> = {
  OPTION_A: {
    id: 'OPTION_A',
    title: 'Option A — The Four-Sided Advantage',
    stake: ROUND2_STAKE,
    winNetProfit: 3_000,
    probabilityLabel: '4/6 (66.67%)',
    expectedValueLabel: '+₹333.33',
    ruleSummary: 'Roll 1 die: 1, 2, 3, or 4 wins +₹3,000 net. 5 or 6 loses ₹5,000.',
  },
  OPTION_B: {
    id: 'OPTION_B',
    title: 'Option B — The Prime Sum',
    stake: ROUND2_STAKE,
    winNetProfit: 7_000,
    probabilityLabel: '15/36 (41.67%)',
    expectedValueLabel: '₹0',
    ruleSummary:
      'Roll 2 dice: prime sum (2, 3, 5, 7, 11) wins +₹7,000 net. Otherwise loses ₹5,000.',
  },
  OPTION_C: {
    id: 'OPTION_C',
    title: 'Option C — Red or Black',
    stake: ROUND2_STAKE,
    winNetProfit: 5_000,
    probabilityLabel: '26/52 (50.00%)',
    expectedValueLabel: '₹0',
    ruleSummary:
      'Draw 1 card (52-card deck): Red wins +₹5,000 net. Black loses ₹5,000.',
  },
  SKIP: {
    id: 'SKIP',
    title: 'Skip Round 2 Bet',
    stake: 0,
    winNetProfit: 0,
    probabilityLabel: '100% Safe',
    expectedValueLabel: '₹0',
    ruleSummary: 'Keep your current cash untouched (₹0 stake, ₹0 gain/loss).',
  },
};

export interface Round2Outcome {
  singleDie: number; // 1..6
  twoDice: [number, number]; // each 1..6
  cardColor: CardColor;
}

export function isValidRound2Option(value: unknown): value is Round2Option {
  return typeof value === 'string' && value in ROUND2_OPTIONS;
}

export function isValidRound2Outcome(value: unknown): value is Round2Outcome {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;

  const singleDie = obj.singleDie;
  if (
    typeof singleDie !== 'number' ||
    !Number.isInteger(singleDie) ||
    singleDie < 1 ||
    singleDie > 6
  ) {
    return false;
  }

  if (!Array.isArray(obj.twoDice) || obj.twoDice.length !== 2) {
    return false;
  }
  const [d1, d2] = obj.twoDice as unknown[];
  if (
    typeof d1 !== 'number' ||
    typeof d2 !== 'number' ||
    !Number.isInteger(d1) ||
    !Number.isInteger(d2) ||
    d1 < 1 ||
    d1 > 6 ||
    d2 < 1 ||
    d2 > 6
  ) {
    return false;
  }

  if (obj.cardColor !== 'RED' && obj.cardColor !== 'BLACK') {
    return false;
  }

  return true;
}

/**
 * Evaluates a team's Round 2 bet against the official announced dice/card outcome.
 * Returns the net cash change before Pre-Game product triggers.
 */
export function evaluateRound2Bet(
  option: Round2Option,
  outcome: Round2Outcome
): { won: boolean; netChange: number } {
  switch (option) {
    case 'SKIP':
      return { won: true, netChange: 0 };
    case 'OPTION_A': {
      const won = outcome.singleDie >= 1 && outcome.singleDie <= 4;
      return { won, netChange: won ? 3_000 : -ROUND2_STAKE };
    }
    case 'OPTION_B': {
      const sum = outcome.twoDice[0] + outcome.twoDice[1];
      const won = PRIME_SUMS.has(sum);
      return { won, netChange: won ? 7_000 : -ROUND2_STAKE };
    }
    case 'OPTION_C': {
      const won = outcome.cardColor === 'RED';
      return { won, netChange: won ? 5_000 : -ROUND2_STAKE };
    }
  }
}

export function teamOutcomeFromGlobal(
  option: Round2Option,
  outcome: Round2Outcome
): Round2TeamOutcome {
  switch (option) {
    case 'SKIP':
      return {};
    case 'OPTION_A':
      return { singleDie: outcome.singleDie };
    case 'OPTION_B':
      return { twoDice: outcome.twoDice };
    case 'OPTION_C':
      return {
        cardColor: outcome.cardColor,
        cardSuit: outcome.cardColor === 'RED' ? 'HEARTS' : 'SPADES',
        cardRank: 'A',
      };
  }
}

export function generateRound2TeamPlay(
  option: Round2Option,
  pickedSlot?: number
): { outcome: Round2TeamOutcome; won: boolean; netChange: number } {
  switch (option) {
    case 'SKIP':
      return { outcome: {}, won: true, netChange: 0 };
    case 'OPTION_A': {
      const singleDie = randomInt(1, 7);
      const won = singleDie >= 1 && singleDie <= 4;
      return {
        outcome: { singleDie },
        won,
        netChange: won ? 3_000 : -ROUND2_STAKE,
      };
    }
    case 'OPTION_B': {
      const d1 = randomInt(1, 7);
      const d2 = randomInt(1, 7);
      const won = PRIME_SUMS.has(d1 + d2);
      return {
        outcome: { twoDice: [d1, d2] },
        won,
        netChange: won ? 7_000 : -ROUND2_STAKE,
      };
    }
    case 'OPTION_C': {
      const cardIdx = randomInt(0, 52);
      const suitIdx = Math.floor(cardIdx / 13);
      const cardSuit = CARD_SUITS[suitIdx];
      const cardColor: CardColor = suitIdx < 2 ? 'RED' : 'BLACK';
      const cardRank = CARD_RANKS[cardIdx % 13];
      const won = cardColor === 'RED';
      return {
        outcome: {
          cardColor,
          cardSuit,
          cardRank,
          ...(typeof pickedSlot === 'number' ? { pickedSlot } : {}),
        },
        won,
        netChange: won ? 5_000 : -ROUND2_STAKE,
      };
    }
  }
}

export function computeRound2Settlement(
  openingCash: number,
  productType: ProductType,
  bankruptcyUsed: boolean,
  netChange: number
) {
  const boosterBonus =
    productType === 'INCOME_BOOSTER' && netChange > 0
      ? Math.round(netChange * 0.1)
      : 0;

  const lossAmount = netChange < 0 ? -netChange : 0;
  const crashRefund =
    productType === 'CRASH_INSURANCE' && lossAmount > 0.4 * openingCash
      ? Math.min(20_000, Math.round(lossAmount * 0.25))
      : 0;

  const cashAfterBet = openingCash + netChange;
  const cashAfterProducts = cashAfterBet + boosterBonus + crashRefund;

  const rescueTriggered =
    productType === 'BANKRUPTCY_RESCUE' &&
    !bankruptcyUsed &&
    cashAfterProducts <= 0;
  const rescueBonus = rescueTriggered ? 10_000 : 0;
  const finalCash = cashAfterProducts + rescueBonus;

  return {
    boosterBonus,
    crashRefund,
    rescueTriggered,
    rescueBonus,
    cashAfterBet,
    cashAfterProducts,
    finalCash,
  };
}
