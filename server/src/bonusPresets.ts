export interface BonusChallengePreset {
  id: string;
  name: string;
  category: 'DICE' | 'CARD' | 'LADDER';
  amount: number;
  description: string;
}

export const BONUS_CHALLENGE_PRESETS: BonusChallengePreset[] = [
  {
    id: 'TRIPLE_DICE_JACKPOT',
    name: 'Triple Dice Jackpot (Win)',
    category: 'DICE',
    amount: 2_500,
    description:
      'Pay ₹1,000 fee; roll 3 matching numbers on one die to win ₹2,500 total payout (1/36 odds).',
  },
  {
    id: 'LUCKY_SIX',
    name: 'Lucky Six (Win)',
    category: 'DICE',
    amount: 500,
    description: 'Roll a 6 on one die.',
  },
  {
    id: 'DOUBLE_TROUBLE',
    name: 'Double Trouble (Win)',
    category: 'DICE',
    amount: 2_000,
    description: 'Roll doubles on two dice.',
  },
  {
    id: 'LUCKY_SEVEN',
    name: 'Lucky Seven (Win)',
    category: 'DICE',
    amount: 1_000,
    description: 'Sum of two dice is 7.',
  },
  {
    id: 'HIGH_ROLLER',
    name: 'High Roller (Win)',
    category: 'DICE',
    amount: 3_000,
    description: 'Sum of two dice is 10, 11, or 12.',
  },
  {
    id: 'ROYAL_DRAW',
    name: 'Royal Draw (Win)',
    category: 'CARD',
    amount: 1_500,
    description: 'Draw an Ace from a 52-card deck.',
  },
  {
    id: 'PERFECT_SEQUENCE',
    name: 'Perfect Sequence (Win)',
    category: 'CARD',
    amount: 5_000,
    description: 'Draw 3 consecutive ranks without replacement (Ace low only).',
  },
  {
    id: 'RED_BLACK_WIN',
    name: 'Red or Black (Correct)',
    category: 'CARD',
    amount: 500,
    description: 'Predicted colour matched (+₹500 net).',
  },
  {
    id: 'RED_BLACK_LOSS',
    name: 'Red or Black (Wrong)',
    category: 'CARD',
    amount: -500,
    description: 'Lost ₹500 stake on wrong colour prediction.',
  },
  {
    id: 'LADDER_SAFE',
    name: 'Risk Ladder — Safe (Win)',
    category: 'LADDER',
    amount: 500,
    description: 'Roll 4, 5, or 6 on one die.',
  },
  {
    id: 'LADDER_RISKY',
    name: 'Risk Ladder — Risky (Win)',
    category: 'LADDER',
    amount: 2_000,
    description: 'Roll exactly 6 on one die.',
  },
  {
    id: 'LADDER_EXTREME',
    name: 'Risk Ladder — Extreme (Win)',
    category: 'LADDER',
    amount: 5_000,
    description: 'Roll doubles in 3 consecutive throws (1/216 odds).',
  },
];
