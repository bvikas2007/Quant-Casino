import { randomInt } from 'node:crypto';

export const FINAL_BONUS_DURATION_SECONDS = 60;
export const FINAL_BONUS_DURATION_MS = FINAL_BONUS_DURATION_SECONDS * 1_000;
export const FINAL_BONUS_REWARD_PER_CORRECT = 100;
export const FINAL_BONUS_QUESTION_COUNT = 120;

export interface FinalBonusQuestion {
  idx: number;
  prompt: string;
  answer: number;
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

export interface FinalBonusPlayRecord {
  id: string;
  roomCode: string;
  teamId: string;
  questions: FinalBonusQuestion[];
  review: FinalBonusReviewItem[];
  startedAt: string;
  expiresAt: string;
  finishedAt: string | null;
  attemptedCount: number;
  correctCount: number;
  reward: number;
  completed: boolean;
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

export interface FinalBonusAdminStats {
  startedCount: number;
  completedCount: number;
  topCorrectCount: number;
  totalRewardCredited: number;
}

function makeMathQuestion(idx: number): FinalBonusQuestion {
  const op = randomInt(0, 4); // 0:+, 1:-, 2:*, 3:/
  switch (op) {
    case 0: {
      const a = randomInt(12, 95);
      const b = randomInt(11, 89);
      return { idx, prompt: `${a} + ${b}`, answer: a + b };
    }
    case 1: {
      const a = randomInt(25, 110);
      const b = randomInt(11, a - 1);
      return { idx, prompt: `${a} − ${b}`, answer: a - b };
    }
    case 2: {
      const a = randomInt(3, 19);
      const b = randomInt(3, 13);
      return { idx, prompt: `${a} × ${b}`, answer: a * b };
    }
    default: {
      const divisor = randomInt(2, 13);
      const quotient = randomInt(2, 18);
      const dividend = divisor * quotient;
      return { idx, prompt: `${dividend} ÷ ${divisor}`, answer: quotient };
    }
  }
}

export function generateFinalBonusQuestions(
  count: number = FINAL_BONUS_QUESTION_COUNT
): FinalBonusQuestion[] {
  const list: FinalBonusQuestion[] = [];
  for (let i = 0; i < count; i += 1) {
    list.push(makeMathQuestion(i));
  }
  return list;
}

export function gradeFinalBonusResponses(
  questions: FinalBonusQuestion[],
  responses: FinalBonusResponseItem[]
): {
  attemptedCount: number;
  correctCount: number;
  reward: number;
  review: FinalBonusReviewItem[];
} {
  const questionByIdx = new Map(questions.map((q) => [q.idx, q]));
  const seen = new Set<number>();
  const review: FinalBonusReviewItem[] = [];
  let correctCount = 0;

  for (const item of responses) {
    if (seen.has(item.idx)) continue;
    const q = questionByIdx.get(item.idx);
    if (!q) continue;
    seen.add(item.idx);
    const isCorrect = item.answer === q.answer;
    if (isCorrect) {
      correctCount += 1;
    }
    review.push({
      idx: q.idx,
      prompt: q.prompt,
      userAnswer: item.answer,
      correctAnswer: q.answer,
      correct: isCorrect,
    });
  }

  return {
    attemptedCount: review.length,
    correctCount,
    reward: correctCount * FINAL_BONUS_REWARD_PER_CORRECT,
    review,
  };
}

export function sanitizeFinalBonusPlay(
  record: FinalBonusPlayRecord | null
): FinalBonusPlayerView | null {
  if (!record) return null;
  return {
    startedAt: record.startedAt,
    expiresAt: record.expiresAt,
    durationSeconds: FINAL_BONUS_DURATION_SECONDS,
    rewardPerCorrect: FINAL_BONUS_REWARD_PER_CORRECT,
    questions: record.completed
      ? []
      : record.questions.map(({ idx, prompt }) => ({ idx, prompt })),
    completed: record.completed,
    finishedAt: record.finishedAt,
    attemptedCount: record.attemptedCount,
    correctCount: record.correctCount,
    reward: record.reward,
    review: record.completed ? record.review : [],
  };
}
