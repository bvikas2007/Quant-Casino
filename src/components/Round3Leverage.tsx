import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Landmark,
  Loader2,
  Lock,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  ApiError,
  fetchRound3State,
  submitRound3Choice,
} from '../services/api';
import {
  ROUND3_BY_ID,
  ROUND3_OPTION_LIST,
  ROUND3_OWN_INVESTMENT,
  type RoomState,
  type Round3LoanOption,
  type Round3MarketOutcome,
  type Round3SubmissionRecord,
  type TeamRecord,
} from '../types/game';

interface Round3LeverageProps {
  room: RoomState;
  team: TeamRecord;
  settledOverride: Round3SubmissionRecord | null;
}

export function Round3Leverage({
  room,
  team,
  settledOverride,
}: Round3LeverageProps) {
  const canAffordEntry = team.cash >= ROUND3_OWN_INVESTMENT;
  const [selected, setSelected] = useState<Round3LoanOption>(
    canAffordEntry ? 'NO_LOAN' : 'SKIP'
  );
  const [submission, setSubmission] = useState<Round3SubmissionRecord | null>(
    null
  );
  const [outcome, setOutcome] = useState<Round3MarketOutcome | null>(
    room.round3Outcome
  );
  const [confirming, setConfirming] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    fetchRound3State(room.code, team.clientSessionId)
      .then((res) => {
        if (cancelled) return;
        setSubmission(res.submission);
        setOutcome(res.outcome ?? room.round3Outcome);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Could not load Round 3 state.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [room.code, room.round3Settled, room.round3Outcome, team.clientSessionId]);

  const activeSubmission = settledOverride ?? submission;
  const activeOutcome = room.round3Outcome ?? outcome;

  const handleConfirmSubmit = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setError(null);

    try {
      const res = await submitRound3Choice(
        room.code,
        team.clientSessionId,
        selected
      );
      setSubmission(res.submission);
      setConfirming(false);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to lock Round 3 choice.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <section className="rounded-2xl border border-emerald-400/20 bg-emerald-950/80 p-6 flex flex-col items-center justify-center gap-3 text-emerald-200">
        <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
        <p className="text-xs font-medium">Loading The Leverage Trap...</p>
      </section>
    );
  }

  if (activeSubmission) {
    const meta = ROUND3_BY_ID[activeSubmission.optionId];
    const totalDelta =
      activeSubmission.netResult +
      activeSubmission.boosterBonus +
      activeSubmission.crashRefund +
      activeSubmission.rescueBonus;

    return (
      <section className="rounded-2xl border border-emerald-400/25 bg-emerald-950/80 p-5 shadow-2xl backdrop-blur-md space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={`rounded-xl p-2.5 ${
              !activeSubmission.settled
                ? 'bg-emerald-500/20 text-emerald-300'
                : activeOutcome === 'BOOM'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-rose-500/20 text-rose-300'
            }`}
          >
            {!activeSubmission.settled ? (
              <CheckCircle2 className="h-6 w-6" />
            ) : activeOutcome === 'BOOM' ? (
              <TrendingUp className="h-6 w-6" />
            ) : (
              <TrendingDown className="h-6 w-6" />
            )}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
              {activeSubmission.settled
                ? 'Round 3 Settled'
                : 'Leverage Choice Locked'}
            </p>
            <h1 className="text-lg font-extrabold text-white">{meta.title}</h1>
            <p className="text-xs text-emerald-200/75">
              Total Invested: ₹
              {activeSubmission.totalInvested.toLocaleString('en-IN')} • Repay: ₹
              {activeSubmission.repayAmount.toLocaleString('en-IN')}
            </p>
          </div>
        </div>

        {activeSubmission.settled && activeOutcome && (
          <div
            className={`rounded-xl border p-3.5 text-center ${
              activeOutcome === 'BOOM'
                ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                : 'border-rose-400/35 bg-rose-500/15 text-rose-200'
            }`}
          >
            <p className="text-[11px] font-bold uppercase tracking-wider">
              Market Result
            </p>
            <p className="mt-0.5 text-lg font-extrabold text-white">
              {activeOutcome === 'BOOM'
                ? 'MARKET BOOM (+30%)'
                : 'MARKET CRASH (-50%)'}
            </p>
          </div>
        )}

        {activeSubmission.settled && (
          <div className="rounded-xl border border-white/10 bg-black/25 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-emerald-200/75">
                Market Return − Interest
              </span>
              <span
                className={`font-mono font-bold ${
                  activeSubmission.netResult >= 0
                    ? 'text-emerald-300'
                    : 'text-rose-300'
                }`}
              >
                {activeSubmission.netResult >= 0 ? '+' : '-'}₹
                {Math.abs(activeSubmission.netResult).toLocaleString('en-IN')}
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

            {activeSubmission.crashRefund > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-emerald-200/75">
                  Crash Insurance (25%, max ₹20k)
                </span>
                <span className="font-mono font-bold text-amber-300">
                  +₹{activeSubmission.crashRefund.toLocaleString('en-IN')}
                </span>
              </div>
            )}

            {activeSubmission.rescueBonus > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-emerald-200/75">
                  Bankruptcy Rescue (+₹10,000)
                </span>
                <span className="font-mono font-bold text-amber-300">
                  +₹{activeSubmission.rescueBonus.toLocaleString('en-IN')}
                </span>
              </div>
            )}

            {activeSubmission.debtAdded > 0 && (
              <div className="flex items-center justify-between text-rose-300">
                <span className="flex items-center gap-1 font-semibold">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Unpaid Loan Debt Added
                </span>
                <span className="font-mono font-bold">
                  ₹{activeSubmission.debtAdded.toLocaleString('en-IN')}
                </span>
              </div>
            )}

            <div className="border-t border-white/10 pt-2 flex items-center justify-between">
              <span className="font-semibold text-white">Net Round Impact</span>
              <span
                className={`font-mono text-base font-extrabold ${
                  totalDelta >= 0 ? 'text-amber-300' : 'text-rose-300'
                }`}
              >
                {totalDelta >= 0 ? '+' : '-'}₹
                {Math.abs(totalDelta).toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2.5 rounded-xl border border-amber-400/20 bg-amber-400/10 p-3.5 text-amber-200">
          <Clock className="h-5 w-5 shrink-0 animate-pulse text-amber-300" />
          <p className="text-xs leading-relaxed">
            {activeSubmission.settled
              ? 'Waiting for the organiser to start Round 4 — Portfolio Insurance.'
              : 'Waiting for the organiser to reveal whether the market Booms (+30%) or Crashes (-50%).'}
          </p>
        </div>
      </section>
    );
  }

  if (room.round3Settled) {
    return (
      <section className="rounded-2xl border border-rose-400/30 bg-emerald-950/80 p-5 text-center space-y-3">
        <Lock className="mx-auto h-7 w-7 text-rose-300" />
        <h1 className="text-lg font-bold text-white">Round 3 Closed</h1>
        <p className="text-xs text-emerald-200/80">
          Round 3 has already been settled by the organiser. Wait for Round 4!
        </p>
      </section>
    );
  }

  const chosenMeta = ROUND3_BY_ID[selected];

  return (
    <section className="rounded-2xl border border-emerald-400/20 bg-emerald-950/80 p-4 sm:p-5 shadow-2xl backdrop-blur-md space-y-4">
      <div className="space-y-1 border-b border-white/10 pb-3">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
          <Sparkles className="h-3.5 w-3.5" />
          Round 3 • 15 Min
        </div>
        <h1 className="text-xl font-extrabold text-white">The Leverage Trap</h1>
        <p className="text-xs text-emerald-200/80">
          Invest <strong>₹50,000</strong> of your own money. Market has an{' '}
          <strong className="text-emerald-300">80% Boom (+30%)</strong> and{' '}
          <strong className="text-rose-300">20% Crash (-50%)</strong>. Loans
          must be repaid even in a crash!
        </p>
      </div>

      {!canAffordEntry ? (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3.5 py-2.5 text-xs text-amber-200">
          <Ban className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span>
            You have less than ₹50,000 cash, so you must sit out Round 3.
          </span>
        </div>
      ) : (
        <div
          className="space-y-2.5"
          role="radiogroup"
          aria-label="Round 3 Loan Options"
        >
          {ROUND3_OPTION_LIST.map((opt) => {
            const isSelected = selected === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                disabled={confirming}
                onClick={() => {
                  setSelected(opt.id);
                  setError(null);
                }}
                className={`w-full rounded-xl border p-3.5 text-left transition active:scale-[0.99] ${
                  isSelected
                    ? 'border-amber-400 bg-amber-400/12 ring-2 ring-amber-400/30'
                    : 'border-white/12 bg-black/25 hover:border-emerald-400/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Landmark
                      className={`h-4 w-4 shrink-0 ${
                        isSelected ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    />
                    <span className="text-sm font-bold text-white">
                      {opt.title}
                    </span>
                  </div>
                  <span
                    className={`mt-1 h-4 w-4 shrink-0 rounded-full border-2 ${
                      isSelected
                        ? 'border-amber-400 bg-amber-400'
                        : 'border-emerald-200/40'
                    }`}
                  />
                </div>

                <p className="mt-1.5 text-xs text-emerald-100/85">
                  {opt.description}
                </p>

                <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center text-[11px]">
                  <div className="rounded-lg bg-emerald-500/12 px-1.5 py-1">
                    <span className="block text-[10px] text-emerald-200/70">
                      Boom (80%)
                    </span>
                    <span className="font-mono font-bold text-emerald-300">
                      +₹{opt.boomResult.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="rounded-lg bg-rose-500/12 px-1.5 py-1">
                    <span className="block text-[10px] text-rose-200/70">
                      Crash (20%)
                    </span>
                    <span className="font-mono font-bold text-rose-300">
                      -₹{Math.abs(opt.crashResult).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="rounded-lg bg-white/8 px-1.5 py-1">
                    <span className="block text-[10px] text-emerald-200/70">
                      Average
                    </span>
                    <span className="font-mono font-bold text-amber-300">
                      +₹{opt.averageResult.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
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
            Lock <strong>{chosenMeta.title}</strong>?{' '}
            {chosenMeta.repayAmount > 0 &&
              `You must repay ₹${chosenMeta.repayAmount.toLocaleString('en-IN')} even if the market crashes.`}
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setConfirming(false)}
              className="min-h-11 rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs font-semibold text-emerald-100"
            >
              Go Back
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
          onClick={() => setConfirming(true)}
          className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-5 py-3.5 text-base font-bold text-emerald-950 shadow-lg shadow-amber-500/20 transition active:scale-[0.99]"
        >
          <Lock className="h-4 w-4" />
          Lock {selected === 'SKIP' ? 'Sit Out' : chosenMeta.title}
        </button>
      )}
    </section>
  );
}
