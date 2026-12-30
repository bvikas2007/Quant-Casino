import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  Percent,
  Sparkles,
} from 'lucide-react';
import {
  ApiError,
  fetchRound1State,
  submitRound1Deals,
} from '../services/api';
import type {
  DealAssignment,
  RoomState,
  Round1Config,
  Round1SubmissionRecord,
  TeamRecord,
  WalletId,
} from '../types/game';
import { evaluateRound1Live } from '../utils/round1Evaluator';

interface Round1OptimizerProps {
  room: RoomState;
  team: TeamRecord;
  settledOverride: Round1SubmissionRecord | null;
}

export function Round1Optimizer({
  room,
  team,
  settledOverride,
}: Round1OptimizerProps) {
  const [config, setConfig] = useState<Round1Config | null>(null);
  const [submission, setSubmission] = useState<Round1SubmissionRecord | null>(
    null
  );
  const [selectedDeals, setSelectedDeals] = useState<Record<string, WalletId>>(
    {}
  );
  const [confirming, setConfirming] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    fetchRound1State(room.code, team.clientSessionId)
      .then((res) => {
        if (cancelled) return;
        setConfig(res.config);
        setSubmission(res.submission);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Could not load Round 1 deals.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [room.code, room.round1Settled, team.clientSessionId]);

  const activeSubmission = settledOverride ?? submission;

  const assignmentList: DealAssignment[] = useMemo(
    () =>
      Object.entries(selectedDeals).map(([dealId, walletId]) => ({
        dealId,
        walletId,
      })),
    [selectedDeals]
  );

  const evaluation = useMemo(() => {
    if (!config) return null;
    return evaluateRound1Live(config, assignmentList);
  }, [config, assignmentList]);

  const handleToggleDeal = (dealId: string) => {
    if (confirming) return;
    setError(null);
    setSelectedDeals((prev) => {
      const next = { ...prev };
      if (next[dealId]) {
        delete next[dealId];
      } else {
        next[dealId] = 'W1';
      }
      return next;
    });
  };

  const handleConfirmSubmit = async () => {
    if (!evaluation || !evaluation.valid || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);

    try {
      const res = await submitRound1Deals(
        room.code,
        team.clientSessionId,
        assignmentList
      );
      setSubmission(res.submission);
      setConfirming(false);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Failed to submit Round 1 combination.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading || !config) {
    return (
      <section className="rounded-2xl border border-emerald-400/20 bg-emerald-950/80 p-6 flex flex-col items-center justify-center gap-3 text-emerald-200">
        <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
        <p className="text-xs font-medium">Loading Round 1 deals...</p>
      </section>
    );
  }

  // Submitted / Settled View
  if (activeSubmission) {
    const totalCredited =
      activeSubmission.totalProfit + activeSubmission.boosterBonus;

    return (
      <section className="rounded-2xl border border-emerald-400/25 bg-emerald-950/80 p-5 shadow-2xl backdrop-blur-md space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-emerald-500/20 p-2.5 text-emerald-300">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
              {activeSubmission.settled
                ? 'Round 1 Settled'
                : 'Round 1 Submitted & Locked'}
            </p>
            <h1 className="text-xl font-extrabold text-white">
              {config.title}
            </h1>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/25 p-4 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-emerald-200/75">Selected Deals</span>
            <span className="font-mono font-bold text-white">
              {activeSubmission.assignments.map((a) => a.dealId).join(' + ')}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-emerald-200/75">Total Amount Invested</span>
            <span className="font-mono font-semibold text-emerald-100">
              ₹{activeSubmission.totalCost.toLocaleString('en-IN')} / ₹50,000
            </span>
          </div>

          {activeSubmission.settled && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-emerald-200/75">
                  Guaranteed Deals Profit
                </span>
                <span className="font-mono font-bold text-emerald-300">
                  +₹{activeSubmission.dealsProfit.toLocaleString('en-IN')}
                </span>
              </div>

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

              <div className="border-t border-white/10 pt-2.5 flex items-center justify-between">
                <span className="font-semibold text-white">
                  Total Added to Cash
                </span>
                <span className="font-mono text-base font-extrabold text-amber-300">
                  +₹{totalCredited.toLocaleString('en-IN')}
                </span>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-2.5 rounded-xl border border-amber-400/20 bg-amber-400/10 p-3.5 text-amber-200">
          <Clock className="h-5 w-5 shrink-0 animate-pulse text-amber-300" />
          <p className="text-xs leading-relaxed">
            {activeSubmission.settled
              ? 'Profits have been added to your available cash. Waiting for the organiser to start the next stage.'
              : 'Your deals are locked. Profit will be revealed when the organiser settles Round 1.'}
          </p>
        </div>
      </section>
    );
  }

  if (room.round1Settled) {
    return (
      <section className="rounded-2xl border border-rose-400/30 bg-emerald-950/80 p-5 text-center space-y-3">
        <Lock className="mx-auto h-7 w-7 text-rose-300" />
        <h1 className="text-lg font-bold text-white">Round 1 Closed</h1>
        <p className="text-xs text-emerald-200/80">
          Round 1 has already been settled by the organiser. Wait for the next
          stage!
        </p>
      </section>
    );
  }

  const wallet = config.wallets[0];
  const spent = evaluation?.walletSpend.W1 ?? 0;
  const pct = Math.min(100, Math.round((spent / wallet.budget) * 100));
  const isOver = spent > wallet.budget;

  return (
    <section className="space-y-3.5">
      {/* Sticky Budget Meter (No ₹ profit spoiler!) */}
      <div className="sticky top-2 z-20 rounded-2xl border border-amber-400/30 bg-[#072b1e]/95 p-4 shadow-2xl backdrop-blur-md space-y-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
            Round 1 • 20 Min
          </div>
          <h1 className="text-lg font-extrabold text-white">{config.title}</h1>
          <p className="text-[11px] text-emerald-200/75">{config.subtitle}</p>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-100">
              {wallet.name}
            </span>
            <span
              className={`font-mono font-bold ${
                isOver ? 'text-rose-300' : 'text-amber-300'
              }`}
            >
              ₹{spent.toLocaleString('en-IN')} / ₹
              {wallet.budget.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-black/40">
            <div
              className={`h-full transition-all ${
                isOver ? 'bg-rose-500' : 'bg-amber-400'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>

      {/* 8 Deal Cards showing only Cost (₹) and Profit (%) */}
      <div className="space-y-2.5">
        {config.deals.map((deal) => {
          const isSelected = Boolean(selectedDeals[deal.id]);

          return (
            <button
              key={deal.id}
              type="button"
              role="checkbox"
              aria-checked={isSelected}
              disabled={confirming}
              onClick={() => handleToggleDeal(deal.id)}
              className={`w-full rounded-xl border p-3.5 text-left transition active:scale-[0.99] ${
                isSelected
                  ? 'border-amber-400 bg-amber-400/12 ring-2 ring-amber-400/25'
                  : 'border-white/12 bg-emerald-950/75 hover:border-emerald-400/35'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs font-bold text-amber-300">
                      {deal.id}
                    </span>
                    <h3 className="truncate text-sm font-bold text-white">
                      {deal.name}
                    </h3>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    <span className="text-emerald-200/80">
                      Cost:{' '}
                      <strong className="font-mono text-white">
                        ₹{deal.cost.toLocaleString('en-IN')}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1 text-emerald-200/80">
                      <Percent className="h-3 w-3 text-emerald-400" />
                      Profit:{' '}
                      <strong className="font-mono text-emerald-300">
                        {deal.profitPercent}%
                      </strong>
                    </span>
                  </div>
                </div>

                <span
                  className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 text-xs font-bold ${
                    isSelected
                      ? 'border-amber-400 bg-amber-400 text-emerald-950'
                      : 'border-emerald-200/40'
                  }`}
                >
                  {isSelected ? '✓' : ''}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {evaluation && evaluation.errors.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-rose-400/40 bg-rose-500/15 p-3.5 space-y-1 text-xs text-rose-200"
        >
          <div className="flex items-center gap-1.5 font-bold text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>Fix Budget Limit Before Submitting:</span>
          </div>
          {evaluation.errors.map((errMsg, idx) => (
            <p key={idx}>• {errMsg}</p>
          ))}
        </div>
      )}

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
            Lock{' '}
            <strong>
              {assignmentList.map((a) => a.dealId).join(' + ')}
            </strong>{' '}
            (Total invested:{' '}
            <strong className="font-mono text-amber-300">
              ₹{spent.toLocaleString('en-IN')}
            </strong>
            )? Once locked, you cannot change your Round 1 deals.
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setConfirming(false)}
              className="min-h-11 rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs font-semibold text-emerald-100"
            >
              Edit Deals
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
          disabled={!evaluation?.valid}
          onClick={() => setConfirming(true)}
          className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-5 py-3.5 text-base font-bold text-emerald-950 shadow-lg shadow-amber-500/20 transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Lock className="h-4 w-4" />
          Lock Round 1 Deals
        </button>
      )}
    </section>
  );
}
