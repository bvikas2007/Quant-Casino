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
  profit: number;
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

export interface Round1Evaluation {
  valid: boolean;
  errors: string[];
  walletSpend: Record<WalletId, number>;
  totalCost: number;
  dealsProfit: number;
  bonusProfit: number;
  totalProfit: number;
}

function makeDeal(
  id: string,
  name: string,
  cost: number,
  profitPercent: number
): Round1Deal {
  return {
    id,
    name,
    cost,
    profitPercent,
    profit: Math.round((cost * profitPercent) / 100),
    allowedWallets: ['W1'],
  };
}

export const ROUND1_CONFIG: Round1Config = {
  level: 'LEVEL_1',
  title: 'The Investment Optimizer',
  subtitle:
    'Select deals to maximize profit within ₹50,000. Each deal can be bought at most once.',
  wallets: [{ id: 'W1', name: 'Investment Budget', budget: 50_000 }],
  deals: [
    makeDeal('D1', 'Grid Storage Base', 25_000, 52),
    makeDeal('D2', 'EV Fleet Leasing', 25_000, 52),
    makeDeal('D3', 'FinTech Payment Rail', 17_500, 50),
    makeDeal('D4', 'Solar Microgrid', 30_000, 55),
    makeDeal('D5', 'Gold ETF Arbitrage', 15_000, 45),
    makeDeal('D6', 'Agro Cold-Chain', 12_500, 44),
    makeDeal('D7', 'Port Warehousing', 10_000, 40),
    makeDeal('D8', 'Air Cargo Express', 7_500, 40),
  ],
};

export const ROUND1_PRESETS: Record<string, Round1Config> = {
  LEVEL_1: ROUND1_CONFIG,
  LEVEL_2: ROUND1_CONFIG,
  LEVEL_3: ROUND1_CONFIG,
};

export function isValidRound1Level(value: unknown): value is Round1LevelId {
  return value === 'LEVEL_1';
}

export function evaluateRound1Selection(
  config: Round1Config,
  assignments: DealAssignment[]
): Round1Evaluation {
  const errors: string[] = [];
  const dealMap = new Map(config.deals.map((d) => [d.id, d]));
  const walletSpend: Record<WalletId, number> = { W1: 0 };
  const selectedIds = new Set<string>();

  for (const item of assignments) {
    const deal = dealMap.get(item.dealId);
    if (!deal) {
      errors.push(`Unknown deal "${item.dealId}".`);
      continue;
    }

    if (selectedIds.has(item.dealId)) {
      errors.push(`Deal ${item.dealId} cannot be purchased more than once.`);
      continue;
    }

    if (item.walletId !== 'W1') {
      errors.push(`Invalid wallet "${item.walletId}".`);
      continue;
    }

    selectedIds.add(item.dealId);
    walletSpend.W1 += deal.cost;
  }

  const budget = config.wallets[0].budget;
  if (walletSpend.W1 > budget) {
    errors.push(
      `Total investment exceeds ₹${budget.toLocaleString('en-IN')} max limit (₹${walletSpend.W1.toLocaleString('en-IN')}).`
    );
  }

  let dealsProfit = 0;
  for (const dealId of selectedIds) {
    dealsProfit += dealMap.get(dealId)!.profit;
  }

  return {
    valid: errors.length === 0 && selectedIds.size > 0,
    errors,
    walletSpend,
    totalCost: walletSpend.W1,
    dealsProfit,
    bonusProfit: 0,
    totalProfit: dealsProfit,
  };
}
