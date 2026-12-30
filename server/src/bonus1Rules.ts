import { randomInt } from 'node:crypto';
import type { Bonus1PlayRecord, Bonus1PlayerView } from './types.js';

export const BONUS1_ENTRY_FEE = 1_000;
export const BONUS1_PAYOUT = 2_500; // Total payout returned on win (+₹1,500 net after ₹1,000 fee)
export const BONUS1_BLOCK_SIZE = 36;

export function generateBonus1Dice(
  isWinner: boolean
): [number, number, number] {
  if (isWinner) {
    const face = randomInt(1, 7);
    return [face, face, face];
  }

  const d1 = randomInt(1, 7);
  const d2 = randomInt(1, 7);
  let d3 = randomInt(1, 7);
  if (d1 === d2 && d2 === d3) {
    // Pick one of the other 5 faces so non-winners never accidentally triple-match
    const offset = randomInt(1, 6);
    d3 = ((d1 - 1 + offset) % 6) + 1;
  }
  return [d1, d2, d3];
}

export function sanitizeBonus1Play(
  record: Bonus1PlayRecord | null
): Bonus1PlayerView | null {
  if (!record) return null;
  const revealedRolls =
    record.status === 'PARTICIPATING'
      ? record.dice.slice(0, record.revealedCount)
      : [];
  return {
    status: record.status,
    entryFee: record.entryFee,
    revealedCount: record.revealedCount,
    revealedRolls,
    completed: record.completed,
    won: record.completed ? record.isWinner : false,
    payout: record.completed ? record.payout : 0,
  };
}
