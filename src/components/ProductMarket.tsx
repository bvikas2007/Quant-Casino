import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Landmark,
  LifeBuoy,
  Loader2,
  Lock,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { ApiError, submitProductSelection } from '../services/api';
import {
  PRODUCT_BY_TYPE,
  PRODUCT_OPTIONS,
  type ProductType,
  type TeamRecord,
} from '../types/game';

interface ProductMarketProps {
  team: TeamRecord;
  roomCode: string;
  onTeamUpdated: (team: TeamRecord) => void;
}

function getProductIcon(type: ProductType) {
  switch (type) {
    case 'INCOME_BOOSTER':
      return TrendingUp;
    case 'CRASH_INSURANCE':
      return ShieldAlert;
    case 'BANKRUPTCY_RESCUE':
      return LifeBuoy;
    case 'FIXED_DEPOSIT':
      return Landmark;
    case 'NONE':
      return Wallet;
  }
}

export function ProductMarket({
  team,
  roomCode,
  onTeamUpdated,
}: ProductMarketProps) {
  const [selected, setSelected] = useState<ProductType>('NONE');
  const [confirming, setConfirming] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const selectedProduct = PRODUCT_BY_TYPE[selected];
  const projectedCash = team.cash - selectedProduct.cost;

  const handleConfirmPurchase = async () => {
    if (isSubmitting || team.productLocked) return;

    setIsSubmitting(true);
    setError(null);

    try {
      const { team: updatedTeam } = await submitProductSelection(
        roomCode,
        team.clientSessionId,
        selected
      );
      onTeamUpdated(updatedTeam);
      setConfirming(false);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Network error while locking your choice. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Locked View (once team has submitted their Product Market choice)
  if (team.productLocked) {
    const lockedProduct = PRODUCT_BY_TYPE[team.productType];
    const LockedIcon = getProductIcon(team.productType);

    return (
      <section className="rounded-2xl border border-emerald-400/25 bg-emerald-950/80 p-5 shadow-2xl backdrop-blur-md space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-emerald-500/20 p-2.5 text-emerald-300">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
              Product Market Locked
            </p>
            <h1 className="text-xl font-extrabold text-white">
              {lockedProduct.name}
            </h1>
            <p className="text-xs text-emerald-200/75">
              {lockedProduct.shortBenefit}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/25 p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-emerald-200/75">Selected Product</span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <LockedIcon className="h-3.5 w-3.5 text-amber-400" />
              {lockedProduct.name}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs">
            <span className="text-emerald-200/75">Available Cash for Round 1</span>
            <span className="font-mono text-sm font-bold text-amber-300">
              ₹{team.cash.toLocaleString('en-IN')}
            </span>
          </div>

          {team.fixedDeposit > 0 && (
            <div className="flex items-center justify-between text-xs">
              <span className="text-emerald-200/75">
                Locked Fixed Deposit (Matures at End)
              </span>
              <span className="font-mono text-sm font-bold text-emerald-300">
                ₹20,000 → ₹21,600
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 rounded-xl border border-amber-400/20 bg-amber-400/10 p-3.5 text-amber-200">
          <Clock className="h-5 w-5 shrink-0 animate-pulse text-amber-300" />
          <p className="text-xs leading-relaxed">
            Choice locked for the full competition. Waiting for the organiser to
            start <strong className="text-white">Round 1 — Investment Optimizer</strong>.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-emerald-400/20 bg-emerald-950/80 p-4 sm:p-5 shadow-2xl backdrop-blur-md space-y-4">
      <div className="space-y-1 border-b border-white/10 pb-3">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Pre-Game • 5 Min
        </div>
        <h1 className="text-xl font-extrabold text-white">Product Market</h1>
        <p className="text-xs text-emerald-200/80">
          Buy at most <strong>ONE</strong> product (or None). Once locked, it
          cannot be changed.
        </p>
      </div>

      {/* Product Selection Cards */}
      <div className="space-y-2.5" role="radiogroup" aria-label="Financial Products">
        {PRODUCT_OPTIONS.map((product) => {
          const Icon = getProductIcon(product.type);
          const isSelected = selected === product.type;
          const isAffordable = team.cash >= product.cost;

          return (
            <button
              key={product.type}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={!isAffordable || confirming}
              onClick={() => {
                setSelected(product.type);
                setError(null);
              }}
              className={`w-full rounded-xl border p-3.5 text-left transition active:scale-[0.99] ${
                isSelected
                  ? 'border-amber-400 bg-amber-400/12 ring-2 ring-amber-400/30'
                  : 'border-white/12 bg-black/25 hover:border-emerald-400/40'
              } ${!isAffordable ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`rounded-lg p-2 ${
                      isSelected
                        ? 'bg-amber-400/20 text-amber-300'
                        : 'bg-white/5 text-emerald-300'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">{product.name}</p>
                    <p className="text-[11px] font-semibold text-amber-300">
                      {product.costLabel}
                    </p>
                  </div>
                </div>

                <span
                  className={`mt-1 h-4 w-4 shrink-0 rounded-full border-2 ${
                    isSelected
                      ? 'border-amber-400 bg-amber-400'
                      : 'border-emerald-200/40'
                  }`}
                />
              </div>

              <p className="mt-2 text-xs text-emerald-100/90">
                {product.shortBenefit}
              </p>
              <p className="mt-1 text-[11px] text-emerald-200/60">
                {product.ruleDetail}
              </p>
            </button>
          );
        })}
      </div>

      {/* Live Cash Preview */}
      <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 space-y-1.5">
        <div className="flex items-center justify-between text-xs text-emerald-200/80">
          <span>Selected:</span>
          <span className="font-bold text-white">{selectedProduct.name}</span>
        </div>
        <div className="flex items-center justify-between text-xs text-emerald-200/80">
          <span>Cash Available After Choice:</span>
          <span className="font-mono text-base font-extrabold text-amber-300">
            ₹{projectedCash.toLocaleString('en-IN')}
          </span>
        </div>
        {selectedProduct.type === 'FIXED_DEPOSIT' && (
          <p className="text-[11px] text-emerald-300/85">
            + ₹21,600 guaranteed return added at Final Settlement.
          </p>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
          <span>{error}</span>
        </div>
      )}

      {/* Two-step Lock Confirmation so phones never mis-tap */}
      {confirming ? (
        <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3.5 space-y-3">
          <p className="text-xs font-medium text-amber-100">
            Lock <strong>{selectedProduct.name}</strong>? You will start Round 1
            with{' '}
            <strong className="font-mono text-amber-300">
              ₹{projectedCash.toLocaleString('en-IN')}
            </strong>{' '}
            cash. This cannot be undone.
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setConfirming(false)}
              className="min-h-11 rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs font-semibold text-emerald-100 hover:bg-black/50"
            >
              Go Back
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleConfirmPurchase}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3 py-2 text-xs font-bold text-emerald-950 shadow-lg"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Locking...
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  Confirm & Lock
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-5 py-3.5 text-base font-bold text-emerald-950 shadow-lg shadow-amber-500/20 transition active:scale-[0.99] hover:from-amber-300 hover:to-amber-400"
        >
          <Lock className="h-4 w-4" aria-hidden="true" />
          Lock {selectedProduct.name}
        </button>
      )}
    </section>
  );
}
