import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Dices,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import { DieFace } from './DieFace';
import {
  ApiError,
  enterBonus1Challenge,
  fetchBonus1State,
  rollBonus1Die,
} from '../services/api';
import type { Bonus1PlayerView, TeamRecord } from '../types/game';

interface Bonus1DiceGameProps {
  roomCode: string;
  team: TeamRecord;
  onTeamUpdated: (team: TeamRecord) => void;
  onCompleted?: () => void;
}

export function Bonus1DiceGame({
  roomCode,
  team,
  onTeamUpdated,
  onCompleted,
}: Bonus1DiceGameProps) {
  const [play, setPlay] = useState<Bonus1PlayerView | null>(null);
  const [entryFee, setEntryFee] = useState<number>(1_000);
  const [payoutAmount, setPayoutAmount] = useState<number>(2_500);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [confirmAction, setConfirmAction] = useState<
    'PARTICIPATE' | 'WALK_AWAY' | null
  >(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isRolling, setIsRolling] = useState<boolean>(false);
  const [rollingPreviewFace, setRollingPreviewFace] = useState<number>(1);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    fetchBonus1State(roomCode, team.clientSessionId)
      .then((res) => {
        if (cancelled) return;
        setPlay(res.play);
        setEntryFee(res.entryFee);
        setPayoutAmount(res.payout);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Could not load Bonus 1 challenge.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [roomCode, team.clientSessionId]);

  const handleEnter = async (action: 'PARTICIPATE' | 'WALK_AWAY') => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await enterBonus1Challenge(
        roomCode,
        team.clientSessionId,
        action
      );
      setPlay(res.play);
      onTeamUpdated(res.team);
      setConfirmAction(null);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to lock your choice.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRollNext = async () => {
    if (isRolling || !play || play.completed) return;
    setIsRolling(true);
    setError(null);

    const ticker = window.setInterval(() => {
      setRollingPreviewFace((prev) => (prev % 6) + 1);
    }, 85);

    try {
      const [res] = await Promise.all([
        rollBonus1Die(roomCode, team.clientSessionId),
        new Promise((resolve) => setTimeout(resolve, 450)),
      ]);
      setPlay(res.play);
      onTeamUpdated(res.team);
      if (res.play?.completed && onCompleted) {
        onCompleted();
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to roll the die.'
      );
    } finally {
      window.clearInterval(ticker);
      setIsRolling(false);
    }
  };

  if (isLoading) {
    return (
      <section className="rounded-2xl border border-amber-400/25 bg-emerald-950/80 p-5 flex items-center justify-center gap-2.5 text-emerald-200">
        <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
        <span className="text-xs font-medium">
          Loading Triple Dice Challenge...
        </span>
      </section>
    );
  }

  const netGainOnWin = payoutAmount - entryFee;
  const canAfford = team.cash >= entryFee;

  // Walked away state
  if (play?.status === 'WALKED_AWAY') {
    return (
      <section className="rounded-2xl border border-emerald-400/25 bg-emerald-950/80 p-5 shadow-2xl backdrop-blur-md space-y-3">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-white/10 p-2.5 text-emerald-200">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
              Bonus Break 1 Complete
            </p>
            <h1 className="text-lg font-extrabold text-white">
              Walked Away Safely
            </h1>
            <p className="mt-1 text-xs text-emerald-200/80">
              You kept your cash untouched (₹0 risked). Waiting for the
              organiser to start Round 2.
            </p>
          </div>
        </div>
      </section>
    );
  }

  // Participating: rolling or finished
  if (play?.status === 'PARTICIPATING') {
    const activeSlotIndex = play.revealedCount; // 0, 1, or 2
    const roll1 = play.revealedRolls[0] ?? null;
    const roll2 = play.revealedRolls[1] ?? null;
    const roll3 = play.revealedRolls[2] ?? null;

    const statusHint = play.completed
      ? null
      : play.revealedCount === 0
        ? 'Tap below to roll your 1st die!'
        : play.revealedCount === 1
          ? `First roll: ${roll1}. Roll again and aim for another ${roll1}!`
          : roll1 === roll2
            ? `Double ${roll1}s! One more ${roll1} wins ₹${payoutAmount.toLocaleString('en-IN')}!`
            : `Rolled ${roll1} and ${roll2} — tap Roll 3 to finish your turn.`;

    return (
      <section className="rounded-2xl border border-amber-400/35 bg-emerald-950/85 p-5 shadow-2xl backdrop-blur-md space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-start gap-2.5">
            <div className="rounded-xl bg-amber-400/20 p-2 text-amber-300">
              <Dices className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Bonus Break 1 • Entry Paid ₹{entryFee.toLocaleString('en-IN')}
              </p>
              <h1 className="text-lg font-extrabold text-white">
                Triple Dice Challenge
              </h1>
            </div>
          </div>
        </div>

        {/* 3 Dice Display */}
        <div className="rounded-xl border border-white/10 bg-black/30 p-4 space-y-3">
          <div className="flex items-center justify-center gap-3">
            {[0, 1, 2].map((idx) => {
              const isCurrentlyRolling = isRolling && idx === activeSlotIndex;
              const val = isCurrentlyRolling
                ? rollingPreviewFace
                : (play.revealedRolls[idx] ?? null);
              const highlight = play.completed
                ? play.won
                  ? 'win'
                  : 'loss'
                : 'neutral';
              return (
                <div key={idx} className="flex flex-col items-center gap-1.5">
                  <DieFace
                    value={val}
                    rolling={isCurrentlyRolling}
                    highlight={highlight}
                  />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-200/70">
                    Roll {idx + 1}
                  </span>
                </div>
              );
            })}
          </div>

          {statusHint && (
            <p className="text-center text-xs font-medium text-amber-200">
              {statusHint}
            </p>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!play.completed ? (
          <button
            type="button"
            disabled={isRolling}
            onClick={handleRollNext}
            className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-5 py-3.5 text-base font-extrabold text-emerald-950 shadow-lg shadow-amber-500/20 transition active:scale-[0.98] disabled:opacity-60"
          >
            {isRolling ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                Rolling Die {play.revealedCount + 1}/3...
              </>
            ) : (
              <>
                <Dices className="h-5 w-5" />
                Roll Die ({play.revealedCount + 1} of 3)
              </>
            )}
          </button>
        ) : (
          <div
            className={`rounded-xl border p-4 space-y-2 ${
              play.won
                ? 'border-amber-400/50 bg-amber-400/15'
                : 'border-rose-400/35 bg-rose-500/15'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {play.won ? (
                <Trophy className="h-6 w-6 shrink-0 text-amber-300" />
              ) : (
                <XCircle className="h-6 w-6 shrink-0 text-rose-300" />
              )}
              <div>
                <p className="text-sm font-extrabold text-white">
                  {play.won
                    ? `TRIPLE ${roll1}! Jackpot Won!`
                    : `Rolled ${roll1}-${roll2}-${roll3} — No Match`}
                </p>
                <p className="text-xs text-emerald-100/85">
                  {play.won
                    ? `Won ₹${payoutAmount.toLocaleString('en-IN')} payout (+₹${netGainOnWin.toLocaleString('en-IN')} net profit after ₹${entryFee.toLocaleString('en-IN')} fee).`
                    : `Better luck next time! You lost your ₹${entryFee.toLocaleString('en-IN')} entry fee.`}
                </p>
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  // Initial choice screen: Participate vs Walk Away
  return (
    <section className="rounded-2xl border border-amber-400/30 bg-emerald-950/85 p-5 shadow-2xl backdrop-blur-md space-y-4">
      <div className="space-y-1 border-b border-white/10 pb-3">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
          <Sparkles className="h-3.5 w-3.5" />
          Bonus Break 1 • 1 Attempt Only
        </div>
        <h1 className="text-xl font-extrabold text-white">
          Triple Dice Jackpot
        </h1>
        <p className="text-xs text-emerald-200/80">
          Decide whether to pay{' '}
          <strong className="text-amber-300">
            ₹{entryFee.toLocaleString('en-IN')}
          </strong>{' '}
          to roll the die 3 times or walk away with your cash safe.
        </p>
      </div>

      <div className="rounded-xl border border-white/10 bg-black/25 p-3.5 space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-emerald-200/75">Entry Fee</span>
          <span className="font-mono font-bold text-rose-300">
            ₹{entryFee.toLocaleString('en-IN')}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-emerald-200/75">Win (All 3 Rolls Match)</span>
          <span className="font-mono font-bold text-amber-300">
            ₹{payoutAmount.toLocaleString('en-IN')} (+₹
            {netGainOnWin.toLocaleString('en-IN')} net)
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-emerald-200/75">If Rolls Don&apos;t Match</span>
          <span className="font-mono font-bold text-rose-300">
            Lose ₹{entryFee.toLocaleString('en-IN')}
          </span>
        </div>
      </div>

      {!canAfford && (
        <div className="rounded-xl border border-rose-400/35 bg-rose-500/15 p-3 text-xs text-rose-200">
          Your available cash (₹{team.cash.toLocaleString('en-IN')}) is below ₹
          {entryFee.toLocaleString('en-IN')}, so you must walk away.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {confirmAction ? (
        <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3.5 space-y-3">
          <p className="text-xs font-medium text-amber-100">
            {confirmAction === 'PARTICIPATE'
              ? `Pay ₹${entryFee.toLocaleString('en-IN')} from your available cash to roll the die 3 times?`
              : 'Walk away from Bonus 1 with ₹0 spent? You cannot enter later.'}
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setConfirmAction(null)}
              className="min-h-11 rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs font-semibold text-emerald-100"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleEnter(confirmAction)}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3 py-2 text-xs font-bold text-emerald-950"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Confirming...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Confirm
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setConfirmAction('WALK_AWAY')}
            className="min-h-12 rounded-xl border border-white/15 bg-black/30 px-3 py-3 text-xs font-bold text-emerald-100 transition hover:bg-white/10"
          >
            Walk Away (₹0)
          </button>
          <button
            type="button"
            disabled={!canAfford}
            onClick={() => setConfirmAction('PARTICIPATE')}
            className="flex min-h-12 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3 py-3 text-xs font-extrabold text-emerald-950 shadow-lg shadow-amber-500/20 transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Dices className="h-4 w-4" />
            Play (₹{entryFee.toLocaleString('en-IN')})
          </button>
        </div>
      )}
    </section>
  );
}
