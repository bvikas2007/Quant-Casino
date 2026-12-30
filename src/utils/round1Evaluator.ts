import type { DealAssignment, Round1Config, WalletId } from '../types/game';

export interface Round1LiveEvaluation {
  valid: boolean;
  errors: string[];
  walletSpend: Record<WalletId, number>;
  totalCost: number;
}

export function evaluateRound1Live(
  config: Round1Config,
  assignments: DealAssignment[]
): Round1LiveEvaluation {
  const errors: string[] = [];
  const dealMap = new Map(config.deals.map((d) => [d.id, d]));
  const walletSpend: Record<WalletId, number> = { W1: 0 };
  const selectedIds = new Set<string>();

  for (const item of assignments) {
    const deal = dealMap.get(item.dealId);
    if (!deal || selectedIds.has(item.dealId)) {
      continue;
    }

    selectedIds.add(item.dealId);
    walletSpend.W1 += deal.cost;
  }

  const budget = config.wallets[0]?.budget ?? 50_000;
  if (walletSpend.W1 > budget) {
    errors.push(
      `Total investment exceeds ₹${budget.toLocaleString('en-IN')} max limit by ₹${(walletSpend.W1 - budget).toLocaleString('en-IN')}.`
    );
  }

  return {
    valid: errors.length === 0 && selectedIds.size > 0,
    errors,
    walletSpend,
    totalCost: walletSpend.W1,
  };
}
