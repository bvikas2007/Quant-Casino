export type ProductType =
  | 'NONE'
  | 'INCOME_BOOSTER'
  | 'CRASH_INSURANCE'
  | 'BANKRUPTCY_RESCUE'
  | 'FIXED_DEPOSIT';

export interface ProductDefinition {
  type: ProductType;
  name: string;
  cost: number;
  lockedDeposit: number;
  maturityValue: number;
  summary: string;
  triggerRule: string;
}

export const PRODUCT_CATALOG: Record<ProductType, ProductDefinition> = {
  NONE: {
    type: 'NONE',
    name: 'No Product',
    cost: 0,
    lockedDeposit: 0,
    maturityValue: 0,
    summary: 'Keep full ₹1,00,000 available for all rounds.',
    triggerRule: 'No fee and no special coverage.',
  },
  INCOME_BOOSTER: {
    type: 'INCOME_BOOSTER',
    name: 'Income Booster',
    cost: 8_000,
    lockedDeposit: 0,
    maturityValue: 0,
    summary: 'Adds an extra 10% on every positive round profit.',
    triggerRule: 'Applies only to positive net round profit; no payout cap.',
  },
  CRASH_INSURANCE: {
    type: 'CRASH_INSURANCE',
    name: 'Crash Insurance',
    cost: 6_000,
    lockedDeposit: 0,
    maturityValue: 0,
    summary: 'Refunds 25% of an eligible big round loss.',
    triggerRule:
      'Triggers when eligible loss strictly exceeds 40% of opening cash; max ₹20,000/round.',
  },
  BANKRUPTCY_RESCUE: {
    type: 'BANKRUPTCY_RESCUE',
    name: 'Bankruptcy Rescue',
    cost: 5_000,
    lockedDeposit: 0,
    maturityValue: 0,
    summary: 'Adds ₹10,000 emergency cash once if cash hits ₹0 or below.',
    triggerRule: 'One-time rescue only. Outstanding debt is not erased.',
  },
  FIXED_DEPOSIT: {
    type: 'FIXED_DEPOSIT',
    name: 'Fixed Deposit',
    cost: 20_000,
    lockedDeposit: 20_000,
    maturityValue: 21_600,
    summary: 'Locks ₹20,000 safely and returns ₹21,600 at the end.',
    triggerRule: 'Locked ₹20,000 cannot be spent during the 4 rounds.',
  },
};

export function isValidProductType(value: unknown): value is ProductType {
  return typeof value === 'string' && value in PRODUCT_CATALOG;
}
