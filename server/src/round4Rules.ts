export type Round4MarketCondition = 'NORMAL' | 'SMALL_DIP' | 'HEAVY_CRASH';
export type Round4InsurancePlan = 'NONE' | 'HALF_SHIELD' | 'CRASH_SHIELD';

export interface Round4Allocation {
  stable: number;
  growth: number;
  highRisk: number;
  cash: number;
}

export const ASSET_RETURNS: Record<
  Round4MarketCondition,
  { stable: number; growth: number; highRisk: number; cash: number }
> = {
  NORMAL: { stable: 0.05, growth: 0.25, highRisk: 0.5, cash: 0 },
  SMALL_DIP: { stable: 0.05, growth: -0.05, highRisk: -0.2, cash: 0 },
  HEAVY_CRASH: { stable: 0.05, growth: -0.2, highRisk: -0.5, cash: 0 },
};

export interface Round4InsuranceMeta {
  id: Round4InsurancePlan;
  name: string;
  premiumRate: number;
  summary: string;
}

export const ROUND4_INSURANCE_PLANS: Record<
  Round4InsurancePlan,
  Round4InsuranceMeta
> = {
  NONE: {
    id: 'NONE',
    name: 'Plan 0 — None',
    premiumRate: 0,
    summary: '0% upfront fee. No refund; team bears the full portfolio loss.',
  },
  HALF_SHIELD: {
    id: 'HALF_SHIELD',
    name: 'Plan 1 — Half Shield',
    premiumRate: 0.1,
    summary: 'Costs 10% of invested amount; refunds 50% of gross portfolio loss.',
  },
  CRASH_SHIELD: {
    id: 'CRASH_SHIELD',
    name: 'Plan 2 — Crash Shield',
    premiumRate: 0.06,
    summary:
      'Costs 6% of invested amount; refunds portfolio loss exceeding 20% of invested amount.',
  },
};

export function isValidRound4Plan(value: unknown): value is Round4InsurancePlan {
  return typeof value === 'string' && value in ROUND4_INSURANCE_PLANS;
}

export function isValidRound4Market(
  value: unknown
): value is Round4MarketCondition {
  return (
    value === 'NORMAL' || value === 'SMALL_DIP' || value === 'HEAVY_CRASH'
  );
}

export function evaluateRound4Outcome(
  allocation: Round4Allocation,
  plan: Round4InsurancePlan,
  market: Round4MarketCondition
): {
  investedAmount: number;
  grossResult: number;
  insurancePremium: number;
  insuranceRefund: number;
  afterPlanResult: number;
  remainingLoss: number;
} {
  const investedAmount =
    allocation.stable + allocation.growth + allocation.highRisk;
  const rates = ASSET_RETURNS[market];

  const grossResult = Math.round(
    allocation.stable * rates.stable +
      allocation.growth * rates.growth +
      allocation.highRisk * rates.highRisk
  );

  const insurancePremium = Math.round(
    investedAmount * ROUND4_INSURANCE_PLANS[plan].premiumRate
  );

  const grossLoss = grossResult < 0 ? -grossResult : 0;
  let insuranceRefund = 0;

  if (plan === 'HALF_SHIELD' && grossLoss > 0) {
    insuranceRefund = Math.round(grossLoss * 0.5);
  } else if (plan === 'CRASH_SHIELD' && grossLoss > 0) {
    const deductible = Math.round(investedAmount * 0.2);
    insuranceRefund = Math.max(0, grossLoss - deductible);
  }

  const afterPlanResult = grossResult - insurancePremium + insuranceRefund;
  const remainingLoss = Math.max(0, grossLoss - insuranceRefund);

  return {
    investedAmount,
    grossResult,
    insurancePremium,
    insuranceRefund,
    afterPlanResult,
    remainingLoss,
  };
}
