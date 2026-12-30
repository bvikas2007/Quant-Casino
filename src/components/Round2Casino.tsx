import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Clock,
  Dices,
  Loader2,
  Lock,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import { DieFace } from './DieFace';
import {
  ApiError,
  fetchRound2State,
  playRound2Turn,
  submitRound2Bet,
} from '../services/api';
import {
  ROUND2_BY_ID,
  ROUND2_OPTION_LIST,
  ROUND2_STAKE,
  type CardSuit,
  type RoomState,
  type Round2Option,
  type Round2Outcome,
  type Round2SubmissionRecord,
  type TeamRecord,
} from '../types/game';

interface Round2CasinoProps {
  room: RoomState;
  team: TeamRecord;
  settledOverride: Round2SubmissionRecord | null;
  onTeamUpdated: (team: TeamRecord) => void;
}

const SUIT_SYMBOL: Record<CardSuit, string> = {
  HEARTS: '♥',
  DIAMONDS: '♦',
  SPADES: '♠',
  CLUBS: '♣',
};

const PRIME_SUMS = new Set([2, 3, 5, 7, 11]);

function PlayingCardFace({
  suit,
  rank,
  color,
  isFlipping,
}: {
  suit?: CardSuit;
  rank?: string;
  color?: 'RED' | 'BLACK';
  isFlipping?: boolean;
}) {
  const isRed = color === 'RED';
  const symbol = suit ? SUIT_SYMBOL[suit] : isRed ? '♥' : '♠';
  const displayRank = rank ?? '?';

  return (
    <div
      className={`mx-auto flex h-32 w-24 flex-col justify-between rounded-2xl border-2 bg-white p-2.5 shadow-xl transition-transform duration-200 ${
        isRed ? 'border-rose-400 text-rose-600' : 'border-slate-400 text-slate-900'
      } ${isFlipping ? 'scale-105 animate-pulse' : ''}`}
    >
      <div className="text-left text-sm font-extrabold leading-none">
        {displayRank}
        <span className="ml-0.5">{symbol}</span>
      </div>
      <div className="text-center text-4xl leading-none">{symbol}</div>
      <div className="text-right text-sm font-extrabold leading-none rotate-180">
        {displayRank}
        <span className="ml-0.5">{symbol}</span>
      </div>
    </div>
  );
}

export function Round2Casino({
  room,
  team,
  settledOverride,
  onTeamUpdated,
}: Round2CasinoProps) {
  const canAffordBet = team.cash >= ROUND2_STAKE;
  const [selected, setSelected] = useState<Round2Option>(
    canAffordBet ? 'OPTION_A' : 'SKIP'
  );
  const [submission, setSubmission] = useState<Round2SubmissionRecord | null>(
    null
  );
  const [roomOutcome, setRoomOutcome] = useState<Round2Outcome | null>(
    room.round2Outcome
  );
  const [confirming, setConfirming] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [rollingFaceA, setRollingFaceA] = useState<number>(1);
  const [rollingFaceB, setRollingFaceB] = useState<number>(4);
  const [pickingSlot, setPickingSlot] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    fetchRound2State(room.code, team.clientSessionId)
      .then((res) => {
        if (cancelled) return;
        setSubmission(res.submission);
        setRoomOutcome(res.outcome ?? room.round2Outcome);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Could not load Round 2 state.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [room.code, room.round2Settled, room.round2Outcome, team.clientSessionId]);

  const activeSubmission =
    settledOverride &&
    (!submission || settledOverride.settled || !submission.settled)
      ? settledOverride
      : submission;

  const handleConfirmBet = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    setError(null);

    try {
      const res = await submitRound2Bet(
        room.code,
        team.clientSessionId,
        selected
      );
      setSubmission(res.submission);
      setConfirming(false);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to submit Round 2 bet.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePlayInteractive = async (pickedSlot?: number) => {
    if (isPlaying || !activeSubmission || activeSubmission.settled) return;
    setIsPlaying(true);
    setPickingSlot(typeof pickedSlot === 'number' ? pickedSlot : null);
    setError(null);

    const ticker = window.setInterval(() => {
      setRollingFaceA((prev) => (prev % 6) + 1);
      setRollingFaceB((prev) => ((prev + 2) % 6) + 1);
    }, 85);

    try {
      const [res] = await Promise.all([
        playRound2Turn(room.code, team.clientSessionId, pickedSlot),
        new Promise((resolve) => setTimeout(resolve, 480)),
      ]);
      setSubmission(res.submission);
      onTeamUpdated(res.team);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Failed to complete your Round 2 roll/draw.'
      );
    } finally {
      window.clearInterval(ticker);
      setIsPlaying(false);
      setPickingSlot(null);
    }
  };

  if (isLoading) {
    return (
      <section className="rounded-2xl border border-emerald-400/20 bg-emerald-950/80 p-6 flex flex-col items-center justify-center gap-3 text-emerald-200">
        <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
        <p className="text-xs font-medium">Loading Probability Casino...</p>
      </section>
    );
  }

  // Phase 2: Bet locked, user now rolls dice / picks card!
  if (activeSubmission && !activeSubmission.settled) {
    const optionMeta = ROUND2_BY_ID[activeSubmission.optionId];
    return (
      <section className="rounded-2xl border border-amber-400/35 bg-emerald-950/85 p-5 shadow-2xl backdrop-blur-md space-y-4">
        <div className="flex items-start gap-3 border-b border-white/10 pb-3">
          <div className="rounded-xl bg-amber-400/20 p-2.5 text-amber-300">
            <Dices className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
              Bet Locked • Stake ₹{activeSubmission.stake.toLocaleString('en-IN')}
            </p>
            <h1 className="text-lg font-extrabold text-white">
              {optionMeta.title}
            </h1>
            <p className="text-xs text-emerald-200/80">
              {optionMeta.ruleSummary}
            </p>
          </div>
        </div>

        {/* Interactive Stage by Bet Type */}
        {activeSubmission.optionId === 'OPTION_A' && (
          <div className="rounded-xl border border-white/10 bg-black/30 p-5 flex flex-col items-center gap-4">
            <DieFace
              value={isPlaying ? rollingFaceA : null}
              rolling={isPlaying}
            />
            <p className="text-center text-xs text-emerald-200/85">
              Roll 1 die: land on <strong>1, 2, 3, or 4</strong> to win{' '}
              <strong className="text-amber-300">+₹3,000</strong>. Land on{' '}
              <strong>5 or 6</strong> and lose ₹5,000.
            </p>
            <button
              type="button"
              disabled={isPlaying}
              onClick={() => handlePlayInteractive()}
              className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-5 py-3.5 text-base font-extrabold text-emerald-950 shadow-lg shadow-amber-500/20 transition active:scale-[0.98] disabled:opacity-60"
            >
              {isPlaying ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Rolling Die...
                </>
              ) : (
                <>
                  <Dices className="h-5 w-5" />
                  Roll Your Die
                </>
              )}
            </button>
          </div>
        )}

        {activeSubmission.optionId === 'OPTION_B' && (
          <div className="rounded-xl border border-white/10 bg-black/30 p-5 flex flex-col items-center gap-4">
            <div className="flex items-center justify-center gap-4">
              <DieFace
                value={isPlaying ? rollingFaceA : null}
                rolling={isPlaying}
              />
              <DieFace
                value={isPlaying ? rollingFaceB : null}
                rolling={isPlaying}
              />
            </div>
            <p className="text-center text-xs text-emerald-200/85">
              Roll 2 dice: get a prime sum (<strong>2, 3, 5, 7, 11</strong>) to
              win <strong className="text-amber-300">+₹7,000</strong>.
            </p>
            <button
              type="button"
              disabled={isPlaying}
              onClick={() => handlePlayInteractive()}
              className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-5 py-3.5 text-base font-extrabold text-emerald-950 shadow-lg shadow-amber-500/20 transition active:scale-[0.98] disabled:opacity-60"
            >
              {isPlaying ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  Rolling 2 Dice...
                </>
              ) : (
                <>
                  <Dices className="h-5 w-5" />
                  Roll 2 Dice
                </>
              )}
            </button>
          </div>
        )}

        {activeSubmission.optionId === 'OPTION_C' && (
          <div className="rounded-xl border border-white/10 bg-black/30 p-4 space-y-3">
            <p className="text-center text-xs font-medium text-amber-200">
              Tap one mystery card below to draw from the 52-card deck (
              <strong className="text-rose-300">Red ♥/♦</strong> wins +₹5,000,{' '}
              <strong className="text-slate-200">Black ♠/♣</strong> loses ₹5,000)
            </p>

            <div className="grid grid-cols-4 gap-2">
              {[0, 1, 2, 3].map((slot) => {
                const isSelectedCard = pickingSlot === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    disabled={isPlaying}
                    onClick={() => handlePlayInteractive(slot)}
                    aria-label={`Pick mystery card ${slot + 1}`}
                    className={`flex h-28 flex-col items-center justify-center gap-1.5 rounded-xl border-2 bg-gradient-to-b from-emerald-800 to-emerald-950 text-amber-300 shadow-lg transition active:scale-95 ${
                      isSelectedCard
                        ? 'border-amber-400 scale-105 animate-pulse'
                        : 'border-amber-400/45 hover:border-amber-300'
                    } disabled:opacity-60`}
                  >
                    {isSelectedCard ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <span className="text-2xl font-extrabold">♠♥</span>
                    )}
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-200">
                      Card {slot + 1}
                    </span>
                  </button>
                );
              })}
            </div>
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
      </section>
    );
  }

  // Phase 3: Settled View (with player's personal roll/card visual!)
  if (activeSubmission && activeSubmission.settled) {
    const optionMeta = ROUND2_BY_ID[activeSubmission.optionId];
    const totalDelta =
      activeSubmission.netResult +
      activeSubmission.boosterBonus +
      activeSubmission.crashRefund +
      activeSubmission.rescueBonus;

    const played = activeSubmission.playedOutcome;
    const singleDieVal = played?.singleDie ?? roomOutcome?.singleDie;
    const twoDiceVal = played?.twoDice ?? roomOutcome?.twoDice;
    const cardColorVal = played?.cardColor ?? roomOutcome?.cardColor;

    return (
      <section className="rounded-2xl border border-emerald-400/25 bg-emerald-950/80 p-5 shadow-2xl backdrop-blur-md space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={`rounded-xl p-2.5 ${
              activeSubmission.optionId === 'SKIP'
                ? 'bg-white/10 text-emerald-200'
                : activeSubmission.won
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-rose-500/20 text-rose-300'
            }`}
          >
            {activeSubmission.optionId === 'SKIP' ? (
              <CheckCircle2 className="h-6 w-6" />
            ) : activeSubmission.won ? (
              <Trophy className="h-6 w-6" />
            ) : (
              <XCircle className="h-6 w-6" />
            )}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
              Round 2 Result
            </p>
            <h1 className="text-lg font-extrabold text-white">
              {optionMeta.title}
            </h1>
            <p className="text-xs text-emerald-200/75">
              Stake: ₹{activeSubmission.stake.toLocaleString('en-IN')}
            </p>
          </div>
        </div>

        {/* Visual Dice / Card Outcome */}
        {activeSubmission.optionId === 'OPTION_A' &&
          typeof singleDieVal === 'number' && (
            <div className="rounded-xl border border-white/10 bg-black/30 p-4 flex flex-col items-center gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Your Die Roll
              </p>
              <DieFace
                value={singleDieVal}
                highlight={activeSubmission.won ? 'win' : 'loss'}
              />
              <p className="text-xs font-semibold text-emerald-100">
                Rolled {singleDieVal} (
                {singleDieVal <= 4 ? '1–4 Wins!' : '5–6 Loses'})
              </p>
            </div>
          )}

        {activeSubmission.optionId === 'OPTION_B' && twoDiceVal && (
          <div className="rounded-xl border border-white/10 bg-black/30 p-4 flex flex-col items-center gap-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Your 2 Dice Roll
            </p>
            <div className="flex items-center justify-center gap-3">
              <DieFace
                value={twoDiceVal[0]}
                size="sm"
                highlight={activeSubmission.won ? 'win' : 'loss'}
              />
              <DieFace
                value={twoDiceVal[1]}
                size="sm"
                highlight={activeSubmission.won ? 'win' : 'loss'}
              />
            </div>
            <p className="text-xs font-semibold text-emerald-100">
              Sum = {twoDiceVal[0]} + {twoDiceVal[1]} ={' '}
              <strong>{twoDiceVal[0] + twoDiceVal[1]}</strong> (
              {PRIME_SUMS.has(twoDiceVal[0] + twoDiceVal[1])
                ? 'Prime Sum Wins!'
                : 'Not Prime'}
              )
            </p>
          </div>
        )}

        {activeSubmission.optionId === 'OPTION_C' && cardColorVal && (
          <div className="rounded-xl border border-white/10 bg-black/30 p-4 flex flex-col items-center gap-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Your Drawn Card
            </p>
            <PlayingCardFace
              suit={played?.cardSuit}
              rank={played?.cardRank}
              color={cardColorVal}
            />
            <p className="text-xs font-semibold text-emerald-100">
              {cardColorVal === 'RED'
                ? 'Red Card — Winner!'
                : 'Black Card — Lost Stake'}
            </p>
          </div>
        )}

        {/* Payout Breakdown */}
        <div className="rounded-xl border border-white/10 bg-black/25 p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-emerald-200/75">Bet Outcome</span>
            <span
              className={`font-mono font-bold ${
                activeSubmission.netResult > 0
                  ? 'text-emerald-300'
                  : activeSubmission.netResult < 0
                    ? 'text-rose-300'
                    : 'text-emerald-100'
              }`}
            >
              {activeSubmission.netResult >= 0 ? '+' : '-'}₹
              {Math.abs(activeSubmission.netResult).toLocaleString('en-IN')}
            </span>
          </div>

          {activeSubmission.boosterBonus > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-emerald-200/75">Income Booster (+10%)</span>
              <span className="font-mono font-bold text-amber-300">
                +₹{activeSubmission.boosterBonus.toLocaleString('en-IN')}
              </span>
            </div>
          )}

          {activeSubmission.crashRefund > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-emerald-200/75">
                Crash Insurance (25%)
              </span>
              <span className="font-mono font-bold text-amber-300">
                +₹{activeSubmission.crashRefund.toLocaleString('en-IN')}
              </span>
            </div>
          )}

          {activeSubmission.rescueBonus > 0 && (
            <div className="flex items-center justify-between">
              <span className="text-emerald-200/75">
                Bankruptcy Rescue Triggered!
              </span>
              <span className="font-mono font-bold text-amber-300">
                +₹{activeSubmission.rescueBonus.toLocaleString('en-IN')}
              </span>
            </div>
          )}

          <div className="border-t border-white/10 pt-2 flex items-center justify-between">
            <span className="font-semibold text-white">Net Cash Change</span>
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

        <div className="flex items-center gap-2.5 rounded-xl border border-amber-400/20 bg-amber-400/10 p-3.5 text-amber-200">
          <Clock className="h-5 w-5 shrink-0 animate-pulse text-amber-300" />
          <p className="text-xs leading-relaxed">
            {room.round2Settled
              ? 'Round 2 closed. Standings are live below while waiting for the next stage.'
              : 'Your cash is updated! Waiting for the organiser to close Round 2 and reveal the Top 5 Leaderboard.'}
          </p>
        </div>
      </section>
    );
  }

  if (room.round2Settled) {
    return (
      <section className="rounded-2xl border border-rose-400/30 bg-emerald-950/80 p-5 text-center space-y-3">
        <Lock className="mx-auto h-7 w-7 text-rose-300" />
        <h1 className="text-lg font-bold text-white">Round 2 Closed</h1>
        <p className="text-xs text-emerald-200/80">
          Round 2 has already been closed by the organiser. Wait for the next
          stage!
        </p>
      </section>
    );
  }

  const chosenMeta = ROUND2_BY_ID[selected];

  return (
    <section className="rounded-2xl border border-emerald-400/20 bg-emerald-950/80 p-4 sm:p-5 shadow-2xl backdrop-blur-md space-y-4">
      <div className="space-y-1 border-b border-white/10 pb-3">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
          <Sparkles className="h-3.5 w-3.5" />
          Round 2 • 10 Min
        </div>
        <h1 className="text-xl font-extrabold text-white">
          The Probability Casino
        </h1>
        <p className="text-xs text-emerald-200/80">
          Pick one ₹5,000 bet (or Skip), then roll your own dice or draw a card
          right in the app!
        </p>
      </div>

      {!canAffordBet && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3.5 py-2.5 text-xs text-amber-200">
          <Ban className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <span>
            Your cash is below ₹5,000, so betting options are disabled. Submit{' '}
            <strong>Skip</strong> to continue safely.
          </span>
        </div>
      )}

      <div className="space-y-2.5" role="radiogroup" aria-label="Round 2 Options">
        {ROUND2_OPTION_LIST.map((opt) => {
          const isSkip = opt.id === 'SKIP';
          const disabled = (!isSkip && !canAffordBet) || confirming;
          const isSelected = selected === opt.id;

          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={disabled}
              onClick={() => {
                setSelected(opt.id);
                setError(null);
              }}
              className={`w-full rounded-xl border p-3.5 text-left transition active:scale-[0.99] ${
                isSelected
                  ? 'border-amber-400 bg-amber-400/12 ring-2 ring-amber-400/30'
                  : 'border-white/12 bg-black/25 hover:border-emerald-400/40'
              } ${disabled ? 'opacity-45 cursor-not-allowed' : ''}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Dices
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
                {opt.ruleSummary}
              </p>

              <div className="mt-2.5 flex flex-wrap gap-2 text-[11px]">
                <span className="rounded-md bg-white/8 px-2 py-0.5 font-semibold text-amber-300">
                  Win:{' '}
                  {isSkip
                    ? '₹0'
                    : `+₹${opt.winNetProfit.toLocaleString('en-IN')} net`}
                </span>
                <span className="rounded-md bg-white/8 px-2 py-0.5 text-emerald-200">
                  Prob: {opt.probabilityLabel}
                </span>
                <span className="rounded-md bg-white/8 px-2 py-0.5 text-emerald-200">
                  EV: {opt.expectedValueLabel}
                </span>
              </div>
            </button>
          );
        })}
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
            Lock <strong>{chosenMeta.title}</strong>
            {chosenMeta.stake > 0
              ? ` (₹${chosenMeta.stake.toLocaleString('en-IN')} at risk)`
              : ''}
            ? Next you&apos;ll roll your dice / pick your card!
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
              onClick={handleConfirmBet}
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
                  Confirm & Play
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
          {selected === 'SKIP' ? 'Lock Skip Choice' : 'Lock ₹5,000 Bet & Play'}
        </button>
      )}
    </section>
  );
}
