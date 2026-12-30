import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  PieChart,
  Shield,
  Sparkles,
} from 'lucide-react';
import {
  ApiError,
  fetchRound4State,
  submitRound4Portfolio,
} from '../services/api';
import {
  ROUND4_INSURANCE_OPTIONS,
  type RoomState,
  type Round4Allocation,
  type Round4InsurancePlan,
  type Round4MarketCondition,
  type Round4SubmissionRecord,
  type TeamRecord,
} from '../types/game';

interface Round4PortfolioProps {
  room: RoomState;
  team: TeamRecord;
  settledOverride: Round4SubmissionRecord | null;
}

const RATES: Record<
  Round4MarketCondition,
  { stable: number; growth: number; highRisk: number }
> = {
  NORMAL: { stable: 0.05, growth: 0.25, highRisk: 0.5 },
  SMALL_DIP: { stable: 0.05, growth: -0.05, highRisk: -0.2 },
  HEAVY_CRASH: { stable: 0.05, growth: -0.2, highRisk: -0.5 },
};

function previewOutcome(
  allocation: Round4Allocation,
  plan: Round4InsurancePlan,
  market: Round4MarketCondition
): number {
  const invested = allocation.stable + allocation.growth + allocation.highRisk;
  const r = RATES[market];
  const gross = Math.round(
    allocation.stable * r.stable +
      allocation.growth * r.growth +
      allocation.highRisk * r.highRisk
  );
  const feeRate =
    plan === 'HALF_SHIELD' ? 0.1 : plan === 'CRASH_SHIELD' ? 0.06 : 0;
  const premium = Math.round(invested * feeRate);
  const loss = gross < 0 ? -gross : 0;
  const refund =
    plan === 'HALF_SHIELD'
      ? Math.round(loss * 0.5)
      : plan === 'CRASH_SHIELD'
        ? Math.max(0, loss - Math.round(invested * 0.2))
        : 0;
  return gross - premium + refund;
}

export function Round4Portfolio({
  room,
  team,
  settledOverride,
}: Round4PortfolioProps) {
  const [allocation, setAllocation] = useState<Round4Allocation>(() => ({
    stable: 0,
    growth: 0,
    highRisk: 0,
    cash: team.cash,
  }));
  const [plan, setPlan] = useState<Round4InsurancePlan>('NONE');
  const [submission, setSubmission] = useState<Round4SubmissionRecord | null>(
    null
  );
  const [marketOutcome, setMarketOutcome] =
    useState<Round4MarketCondition | null>(room.round4Outcome);
  const [confirming, setConfirming] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    fetchRound4State(room.code, team.clientSessionId)
      .then((res) => {
        if (cancelled) return;
        setSubmission(res.submission);
        setMarketOutcome(res.outcome ?? room.round4Outcome);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Could not load Round 4 state.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [room.code, room.round4Settled, room.round4Outcome, team.clientSessionId]);

  const activeSubmission = settledOverride ?? submission;
  const activeMarket = room.round4Outcome ?? marketOutcome;

  const totalAllocated =
    allocation.stable + allocation.growth + allocation.highRisk + allocation.cash;
  const remaining = team.cash - totalAllocated;
  const invested = allocation.stable + allocation.growth + allocation.highRisk;

  const scenarios = useMemo(() => {
    const normal = previewOutcome(allocation, plan, 'NORMAL');
    const dip = previewOutcome(allocation, plan, 'SMALL_DIP');
    const crash = previewOutcome(allocation, plan, 'HEAVY_CRASH');
    const avg = Math.round(normal * 0.5 + dip * 0.35 + crash * 0.15);
    return { normal, dip, crash, avg };
  }, [allocation, plan]);

  const applyPreset = (
    pctStable: number,
    pctGrowth: number,
    pctHigh: number
  ) => {
    if (confirming) return;
    const s = Math.floor((team.cash * pctStable) / 100);
    const g = Math.floor((team.cash * pctGrowth) / 100);
    const h = Math.floor((team.cash * pctHigh) / 100);
    const c = team.cash - (s + g + h);
    setAllocation({ stable: s, growth: g, highRisk: h, cash: c });
    setError(null);
  };

  const handleInputChange = (key: keyof Round4Allocation, raw: string) => {
    if (confirming) return;
    const digits = raw.replace(/[^0-9]/g, '');
    const parsed = digits ? Number(digits) : 0;
    setAllocation((prev) => ({ ...prev, [key]: parsed }));
    setError(null);
  };

  const handleConfirmSubmit = async () => {
    if (isSubmitting || remaining !== 0) return;
    setIsSubmitting(true);
    setError(null);

    try {
      const res = await submitRound4Portfolio(
        room.code,
        team.clientSessionId,
        allocation,
        plan
      );
      setSubmission(res.submission);
      setConfirming(false);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Failed to submit Round 4 portfolio.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <section className="rounded-2xl border border-emerald-400/20 bg-emerald-950/80 p-6 flex flex-col items-center justify-center gap-3 text-emerald-200">
        <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
        <p className="text-xs font-medium">Loading Portfolio Insurance...</p>
      </section>
    );
  }

  if (activeSubmission) {
    return (
      <section className="rounded-2xl border border-emerald-400/25 bg-emerald-950/80 p-5 shadow-2xl backdrop-blur-md space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-emerald-500/20 p-2.5 text-emerald-300">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
              {activeSubmission.settled
                ? 'Round 4 Settled'
                : 'Portfolio & Insurance Locked'}
            </p>
            <h1 className="text-lg font-extrabold text-white">
              Portfolio Insurance
            </h1>
            <p className="text-xs text-emerald-200/75">
              Plan:{' '}
              {
                ROUND4_INSURANCE_OPTIONS.find(
                  (p) => p.id === activeSubmission.insurancePlan
                )?.name
              }
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-black/25 p-2.5">
            <span className="text-emerald-200/70">Stable</span>
            <p className="font-mono font-bold text-white">
              ₹{activeSubmission.allocation.stable.toLocaleString('en-IN')}
            </p>
          </div>
          <div className="rounded-lg bg-black/25 p-2.5">
            <span className="text-emerald-200/70">Growth</span>
            <p className="font-mono font-bold text-white">
              ₹{activeSubmission.allocation.growth.toLocaleString('en-IN')}
            </p>
          </div>
          <div className="rounded-lg bg-black/25 p-2.5">
            <span className="text-emerald-200/70">High-Risk</span>
            <p className="font-mono font-bold text-white">
              ₹{activeSubmission.allocation.highRisk.toLocaleString('en-IN')}
            </p>
          </div>
          <div className="rounded-lg bg-black/25 p-2.5">
            <span className="text-emerald-200/70">Cash</span>
            <p className="font-mono font-bold text-white">
              ₹{activeSubmission.allocation.cash.toLocaleString('en-IN')}
            </p>
          </div>
        </div>

        {activeSubmission.settled && activeMarket && (
          <div className="rounded-xl border border-white/10 bg-black/25 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-emerald-200/75">Market Condition</span>
              <span className="font-bold text-amber-300">
                {activeMarket.replace('_', ' ')}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-emerald-200/75">Gross Market Result</span>
              <span className="font-mono font-bold text-white">
                {activeSubmission.grossResult >= 0 ? '+' : '-'}₹
                {Math.abs(activeSubmission.grossResult).toLocaleString('en-IN')}
              </span>
            </div>
            {activeSubmission.insurancePremium > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-emerald-200/75">
                  Round 4 Insurance Premium
                </span>
                <span className="font-mono font-bold text-rose-300">
                  -₹{activeSubmission.insurancePremium.toLocaleString('en-IN')}
                </span>
              </div>
            )}
            {activeSubmission.insuranceRefund > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-emerald-200/75">
                  Round 4 Insurance Refund
                </span>
                <span className="font-mono font-bold text-emerald-300">
                  +₹{activeSubmission.insuranceRefund.toLocaleString('en-IN')}
                </span>
              </div>
            )}
            {activeSubmission.crashRefund > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-emerald-200/75">
                  Pre-Game Crash Insurance (25%)
                </span>
                <span className="font-mono font-bold text-amber-300">
                  +₹{activeSubmission.crashRefund.toLocaleString('en-IN')}
                </span>
              </div>
            )}
            {activeSubmission.boosterBonus > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-emerald-200/75">
                  Income Booster (+10%)
                </span>
                <span className="font-mono font-bold text-amber-300">
                  +₹{activeSubmission.boosterBonus.toLocaleString('en-IN')}
                </span>
              </div>
            )}
            <div className="border-t border-white/10 pt-2 flex items-center justify-between">
              <span className="font-semibold text-white">Net Round 4 Impact</span>
              <span
                className={`font-mono text-base font-extrabold ${
                  activeSubmission.netResult >= 0
                    ? 'text-emerald-300'
                    : 'text-rose-300'
                }`}
              >
                {activeSubmission.netResult >= 0 ? '+' : '-'}₹
                {Math.abs(activeSubmission.netResult).toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2.5 rounded-xl border border-amber-400/20 bg-amber-400/10 p-3.5 text-amber-200">
          <Clock className="h-5 w-5 shrink-0 animate-pulse text-amber-300" />
          <p className="text-xs leading-relaxed">
            {activeSubmission.settled
              ? 'Waiting for the organiser to run Final Bonus / Final Settlement.'
              : 'Waiting for the organiser to reveal the market condition (Normal 50%, Small Dip 35%, Heavy Crash 15%).'}
          </p>
        </div>
      </section>
    );
  }

  if (room.round4Settled) {
    return (
      <section className="rounded-2xl border border-rose-400/30 bg-emerald-950/80 p-5 text-center space-y-3">
        <Lock className="mx-auto h-7 w-7 text-rose-300" />
        <h1 className="text-lg font-bold text-white">Round 4 Closed</h1>
        <p className="text-xs text-emerald-200/80">
          Round 4 has already been settled by the organiser.
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-emerald-400/20 bg-emerald-950/80 p-4 sm:p-5 shadow-2xl backdrop-blur-md space-y-4">
      <div className="space-y-1 border-b border-white/10 pb-3">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
          <Sparkles className="h-3.5 w-3.5" />
          Round 4 • 15 Min
        </div>
        <h1 className="text-xl font-extrabold text-white">
          Portfolio Insurance
        </h1>
        <p className="text-xs text-emerald-200/80">
          Split your <strong>₹{team.cash.toLocaleString('en-IN')}</strong>{' '}
          across assets and choose one insurance plan.
        </p>
      </div>

      {/* Quick Split Presets */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200/75">
          Quick Split Presets
        </span>
        <div className="grid grid-cols-2 gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => applyPreset(40, 30, 30)}
            className="rounded-lg border border-white/15 bg-black/25 px-2.5 py-2 font-semibold text-emerald-100 hover:border-amber-400/50"
          >
            Mixed (40/30/30)
          </button>
          <button
            type="button"
            onClick={() => applyPreset(0, 0, 100)}
            className="rounded-lg border border-white/15 bg-black/25 px-2.5 py-2 font-semibold text-emerald-100 hover:border-amber-400/50"
          >
            100% High-Risk
          </button>
          <button
            type="button"
            onClick={() => applyPreset(100, 0, 0)}
            className="rounded-lg border border-white/15 bg-black/25 px-2.5 py-2 font-semibold text-emerald-100 hover:border-amber-400/50"
          >
            100% Stable (+5%)
          </button>
          <button
            type="button"
            onClick={() => applyPreset(0, 0, 0)}
            className="rounded-lg border border-white/15 bg-black/25 px-2.5 py-2 font-semibold text-emerald-100 hover:border-amber-400/50"
          >
            100% Safe Cash
          </button>
        </div>
      </div>

      {/* Asset Allocation Inputs */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 font-semibold text-emerald-200">
            <PieChart className="h-3.5 w-3.5 text-amber-400" />
            Asset Split
          </span>
          <span
            className={`font-mono font-bold ${
              remaining === 0 ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {remaining === 0
              ? 'Exact match ✓'
              : remaining > 0
                ? `Unallocated: ₹${remaining.toLocaleString('en-IN')}`
                : `Over by: ₹${Math.abs(remaining).toLocaleString('en-IN')}`}
          </span>
        </div>

        {(
          [
            ['stable', 'Stable Asset', '+5% / +5% / +5% (5% EV)'],
            ['growth', 'Growth Asset', '+25% / -5% / -20% (7.75% EV)'],
            ['highRisk', 'High-Risk Asset', '+50% / -20% / -50% (10.5% EV)'],
            ['cash', 'Idle Cash', '0% / 0% / 0% (Not insured)'],
          ] as const
        ).map(([key, label, hint]) => (
          <div
            key={key}
            className="rounded-xl border border-white/12 bg-black/25 p-3 space-y-1"
          >
            <div className="flex items-center justify-between">
              <label
                htmlFor={`alloc-${key}`}
                className="text-xs font-bold text-white"
              >
                {label}
              </label>
              <span className="text-[10px] text-emerald-200/70">{hint}</span>
            </div>
            <input
              id={`alloc-${key}`}
              type="text"
              inputMode="numeric"
              value={allocation[key]}
              onChange={(e) => handleInputChange(key, e.target.value)}
              className="min-h-10 w-full rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 font-mono text-base font-bold text-amber-300 focus:border-amber-400 focus:outline-none"
            />
          </div>
        ))}
      </div>

      {/* Insurance Plan Selection */}
      <div className="space-y-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-200">
          <Shield className="h-3.5 w-3.5 text-amber-400" />
          Insurance Plan (Invested: ₹{invested.toLocaleString('en-IN')})
        </span>

        {ROUND4_INSURANCE_OPTIONS.map((opt) => {
          const isSelected = plan === opt.id;
          const fee = Math.round(invested * opt.premiumRate);
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPlan(opt.id)}
              className={`w-full rounded-xl border p-3 text-left transition ${
                isSelected
                  ? 'border-amber-400 bg-amber-400/12 ring-2 ring-amber-400/25'
                  : 'border-white/12 bg-black/25 hover:border-emerald-400/40'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold text-white">
                <span>{opt.name}</span>
                <span className="font-mono text-amber-300">
                  Fee: ₹{fee.toLocaleString('en-IN')}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-emerald-200/75">
                {opt.summary}
              </p>
            </button>
          );
        })}
      </div>

      {/* Live Scenario Preview */}
      <div className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/80">
          Live Outcome Preview (After R4 Insurance)
        </p>
        <div className="grid grid-cols-4 gap-1.5 text-center text-[11px]">
          {(
            [
              ['Normal 50%', scenarios.normal],
              ['Dip 35%', scenarios.dip],
              ['Crash 15%', scenarios.crash],
              ['Average', scenarios.avg],
            ] as const
          ).map(([lbl, val]) => (
            <div key={lbl} className="rounded-lg bg-white/5 px-1 py-1.5">
              <span className="block text-[9px] text-emerald-200/65">
                {lbl}
              </span>
              <span
                className={`font-mono font-bold ${
                  val >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {val >= 0 ? '+' : '-'}₹{Math.abs(val).toLocaleString('en-IN')}
              </span>
            </div>
          ))}
        </div>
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

      {confirming ? (
        <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3.5 space-y-3">
          <p className="text-xs font-medium text-amber-100">
            Lock your portfolio allocation & insurance plan? This cannot be
            changed after submitting.
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setConfirming(false)}
              className="min-h-11 rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs font-semibold text-emerald-100"
            >
              Edit Portfolio
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleConfirmSubmit}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3 py-2 text-xs font-bold text-emerald-950"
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
          disabled={remaining !== 0}
          onClick={() => setConfirming(true)}
          className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-5 py-3.5 text-base font-bold text-emerald-950 shadow-lg shadow-amber-500/20 transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Lock className="h-4 w-4" />
          Lock Round 4 Portfolio
        </button>
      )}
    </section>
  );
}
