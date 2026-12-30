import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Delete,
  Loader2,
  Play,
  SkipForward,
  Trophy,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  ApiError,
  fetchFinalBonusState,
  finishFinalBonusSprint,
  startFinalBonusSprint,
} from '../services/api';
import type {
  FinalBonusPlayerView,
  FinalBonusResponseItem,
  TeamRecord,
} from '../types/game';

interface FinalBonusFastFingersProps {
  roomCode: string;
  team: TeamRecord;
  onTeamUpdated: (team: TeamRecord) => void;
  onCompleted?: () => void;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'BACK'];

export function FinalBonusFastFingers({
  roomCode,
  team,
  onTeamUpdated,
  onCompleted,
}: FinalBonusFastFingersProps) {
  const [play, setPlay] = useState<FinalBonusPlayerView | null>(null);
  const [durationSeconds, setDurationSeconds] = useState<number>(60);
  const [rewardPerCorrect, setRewardPerCorrect] = useState<number>(100);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isStarting, setIsStarting] = useState<boolean>(false);
  const [isFinishing, setIsFinishing] = useState<boolean>(false);
  const [currentIdx, setCurrentIdx] = useState<number>(0);
  const [inputValue, setInputValue] = useState<string>('');
  const [responses, setResponses] = useState<FinalBonusResponseItem[]>([]);
  const [msRemaining, setMsRemaining] = useState<number>(60_000);
  const [showReview, setShowReview] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const responsesRef = useRef<FinalBonusResponseItem[]>([]);
  const finishTriggeredRef = useRef<boolean>(false);

  useEffect(() => {
    responsesRef.current = responses;
  }, [responses]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    fetchFinalBonusState(roomCode, team.clientSessionId)
      .then((res) => {
        if (cancelled) return;
        setPlay(res.play);
        setDurationSeconds(res.durationSeconds);
        setRewardPerCorrect(res.rewardPerCorrect);
        if (res.play && !res.play.completed) {
          const left = Math.max(
            0,
            new Date(res.play.expiresAt).getTime() - Date.now()
          );
          setMsRemaining(left);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Could not load Final Bonus challenge.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [roomCode, team.clientSessionId]);

  const submitFinish = useCallback(async () => {
    if (finishTriggeredRef.current) return;
    finishTriggeredRef.current = true;
    setIsFinishing(true);
    setError(null);

    try {
      const res = await finishFinalBonusSprint(
        roomCode,
        team.clientSessionId,
        responsesRef.current
      );
      setPlay(res.play);
      onTeamUpdated(res.team);
      if (onCompleted) {
        onCompleted();
      }
    } catch (err) {
      finishTriggeredRef.current = false;
      setError(
        err instanceof ApiError
          ? err.message
          : 'Network error submitting your score. Tap Finish again.'
      );
    } finally {
      setIsFinishing(false);
    }
  }, [onCompleted, onTeamUpdated, roomCode, team.clientSessionId]);

  // Live 60s countdown tied to server expiresAt
  useEffect(() => {
    if (!play || play.completed) return;

    const expiresAtMs = new Date(play.expiresAt).getTime();
    const tick = () => {
      const left = Math.max(0, expiresAtMs - Date.now());
      setMsRemaining(left);
      if (left <= 0 && !finishTriggeredRef.current) {
        void submitFinish();
      }
    };

    tick();
    const timer = window.setInterval(tick, 100);
    return () => window.clearInterval(timer);
  }, [play, submitFinish]);

  const handleStart = async () => {
    if (isStarting) return;
    setIsStarting(true);
    setError(null);
    finishTriggeredRef.current = false;
    setCurrentIdx(0);
    setInputValue('');
    setResponses([]);
    responsesRef.current = [];

    try {
      const res = await startFinalBonusSprint(roomCode, team.clientSessionId);
      setPlay(res.play);
      onTeamUpdated(res.team);
      if (res.play) {
        const left = Math.max(
          0,
          new Date(res.play.expiresAt).getTime() - Date.now()
        );
        setMsRemaining(left);
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not start the 60s sprint.'
      );
    } finally {
      setIsStarting(false);
    }
  };

  const advanceNext = useCallback(
    (skipQuestion = false) => {
      if (!play || play.completed || isFinishing) return;
      const currentQ = play.questions[currentIdx];
      if (!currentQ) {
        void submitFinish();
        return;
      }

      if (!skipQuestion && inputValue.length === 0) return;

      if (!skipQuestion) {
        const parsed = Number(inputValue);
        if (Number.isInteger(parsed)) {
          const updated = [
            ...responsesRef.current,
            { idx: currentQ.idx, answer: parsed },
          ];
          responsesRef.current = updated;
          setResponses(updated);
        }
      }

      setInputValue('');
      const nextIndex = currentIdx + 1;
      if (nextIndex >= play.questions.length) {
        void submitFinish();
      } else {
        setCurrentIdx(nextIndex);
      }
    },
    [currentIdx, inputValue, isFinishing, play, submitFinish]
  );

  const handlePadPress = useCallback(
    (key: string) => {
      if (!play || play.completed || isFinishing) return;
      if (key === 'C') {
        setInputValue('');
        return;
      }
      if (key === 'BACK') {
        setInputValue((prev) => prev.slice(0, -1));
        return;
      }
      setInputValue((prev) => (prev.length >= 5 ? prev : prev + key));
    },
    [isFinishing, play]
  );

  // Desktop keyboard convenience
  useEffect(() => {
    if (!play || play.completed) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handlePadPress(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handlePadPress('BACK');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        advanceNext(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [advanceNext, handlePadPress, play]);

  if (isLoading) {
    return (
      <section className="rounded-2xl border border-amber-400/25 bg-emerald-950/80 p-6 flex items-center justify-center gap-2.5 text-emerald-200">
        <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
        <span className="text-xs font-medium">Loading Fast Fingers Sprint...</span>
      </section>
    );
  }

  // Completed Scorecard
  if (play?.completed) {
    const wrongCount = Math.max(0, play.attemptedCount - play.correctCount);
    const accuracy =
      play.attemptedCount > 0
        ? Math.round((play.correctCount / play.attemptedCount) * 100)
        : 0;

    return (
      <section className="rounded-2xl border border-amber-400/40 bg-emerald-950/85 p-5 shadow-2xl backdrop-blur-md space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-amber-400/20 p-2.5 text-amber-300">
            <Trophy className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
              Final Bonus Complete • Fast Fingers
            </p>
            <h1 className="text-xl font-extrabold text-white">
              +₹{play.reward.toLocaleString('en-IN')} Earned!
            </h1>
            <p className="text-xs text-emerald-200/80">
              {play.correctCount} correct × ₹{rewardPerCorrect} added straight
              to your cash!
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <p className="text-[10px] font-semibold uppercase text-emerald-200/70">
              Correct
            </p>
            <p className="font-mono text-xl font-extrabold text-emerald-300">
              {play.correctCount}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <p className="text-[10px] font-semibold uppercase text-emerald-200/70">
              Wrong
            </p>
            <p className="font-mono text-xl font-extrabold text-rose-300">
              {wrongCount}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/30 p-3">
            <p className="text-[10px] font-semibold uppercase text-emerald-200/70">
              Accuracy
            </p>
            <p className="font-mono text-xl font-extrabold text-amber-300">
              {accuracy}%
            </p>
          </div>
        </div>

        {play.review.length > 0 && (
          <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2">
            <button
              type="button"
              onClick={() => setShowReview((v) => !v)}
              className="flex w-full items-center justify-between text-xs font-bold text-emerald-200"
            >
              <span>Answer Review ({play.review.length} attempted)</span>
              {showReview ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>

            {showReview && (
              <ul className="max-h-56 overflow-y-auto space-y-1.5 border-t border-white/10 pt-2 text-xs">
                {play.review.map((item) => (
                  <li
                    key={item.idx}
                    className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-1.5"
                  >
                    <span className="font-mono text-emerald-100">
                      {item.prompt} ={' '}
                      <strong
                        className={
                          item.correct ? 'text-emerald-300' : 'text-rose-300'
                        }
                      >
                        {item.userAnswer}
                      </strong>
                      {!item.correct && (
                        <span className="ml-1.5 text-emerald-300">
                          (Ans: {item.correctAnswer})
                        </span>
                      )}
                    </span>
                    {item.correct ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0 text-rose-300" />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    );
  }

  // Active 60s Sprint UI
  if (play && !play.completed) {
    const secondsLeft = Math.ceil(msRemaining / 1_000);
    const pct = Math.min(
      100,
      Math.max(0, (msRemaining / (durationSeconds * 1_000)) * 100)
    );
    const currentQ = play.questions[currentIdx];

    return (
      <section className="rounded-2xl border border-amber-400/40 bg-emerald-950/90 p-4 shadow-2xl backdrop-blur-md space-y-3.5">
        {/* Top Timer & Progress Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-amber-300">
              <Zap className="h-4 w-4" />
              Fast Fingers
            </span>
            <span className="font-mono text-emerald-200">
              Attempted: <strong className="text-white">{responses.length}</strong>
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-sm font-extrabold ${
                secondsLeft <= 10
                  ? 'bg-rose-500/25 text-rose-300 animate-pulse'
                  : 'bg-amber-400/20 text-amber-300'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {secondsLeft}s
            </span>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-black/40">
            <div
              className={`h-full transition-all duration-100 ${
                secondsLeft <= 10 ? 'bg-rose-400' : 'bg-amber-400'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Question Card */}
        {currentQ && (
          <div className="rounded-2xl border border-white/15 bg-black/40 px-4 py-5 text-center space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-200/65">
              Question #{currentIdx + 1} • ₹{rewardPerCorrect} if correct
            </p>
            <p className="font-mono text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              {currentQ.prompt}
            </p>
            <div className="mx-auto mt-2 flex h-12 max-w-[180px] items-center justify-center rounded-xl border-2 border-amber-400/60 bg-emerald-950/90 font-mono text-2xl font-extrabold text-amber-300">
              {inputValue || <span className="text-emerald-200/30">?</span>}
            </div>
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

        {msRemaining <= 0 || isFinishing ? (
          <button
            type="button"
            disabled={isFinishing}
            onClick={() => void submitFinish()}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-3 text-sm font-extrabold text-emerald-950"
          >
            {isFinishing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Grading Your Sprint...
              </>
            ) : (
              'Time Up! Submit & Claim Cash'
            )}
          </button>
        ) : (
          <>
            {/* Custom Mobile Fast Keypad */}
            <div className="grid grid-cols-3 gap-2">
              {KEYPAD_KEYS.map((key) => {
                const isClear = key === 'C';
                const isBack = key === 'BACK';
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handlePadPress(key)}
                    aria-label={isBack ? 'Backspace' : isClear ? 'Clear' : key}
                    className={`flex min-h-12 items-center justify-center rounded-xl border text-lg font-extrabold transition active:scale-95 ${
                      isClear
                        ? 'border-rose-400/30 bg-rose-500/15 text-rose-200'
                        : isBack
                          ? 'border-white/15 bg-white/10 text-emerald-100'
                          : 'border-white/15 bg-black/35 text-white hover:bg-white/10'
                    }`}
                  >
                    {isBack ? <Delete className="h-5 w-5" /> : key}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => advanceNext(true)}
                className="flex min-h-12 items-center justify-center gap-1 rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-xs font-bold text-emerald-200 active:scale-95"
              >
                <SkipForward className="h-4 w-4" />
                Skip
              </button>
              <button
                type="button"
                disabled={inputValue.length === 0}
                onClick={() => advanceNext(false)}
                className="col-span-2 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-4 py-2 text-base font-extrabold text-emerald-950 shadow-lg shadow-amber-500/20 transition active:scale-95 disabled:opacity-45"
              >
                <span>Submit & Next</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </>
        )}
      </section>
    );
  }

  // Pre-Start Screen
  return (
    <section className="rounded-2xl border border-amber-400/30 bg-emerald-950/85 p-5 shadow-2xl backdrop-blur-md space-y-4">
      <div className="space-y-1 border-b border-white/10 pb-3">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
          <Zap className="h-3.5 w-3.5" />
          Final Bonus • Free to Play
        </div>
        <h1 className="text-xl font-extrabold text-white">
          Fast Fingers Mental Math
        </h1>
        <p className="text-xs text-emerald-200/80">
          Solve rapid addition, subtraction, multiplication, and division
          problems in{' '}
          <strong className="text-amber-300">{durationSeconds} seconds</strong>!
        </p>
      </div>

      <div className="rounded-xl border border-white/10 bg-black/25 p-3.5 space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-emerald-200/75">Entry Fee</span>
          <span className="font-mono font-bold text-emerald-300">
            FREE (₹0)
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-emerald-200/75">Time Limit</span>
          <span className="font-mono font-bold text-white">
            {durationSeconds} Seconds
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-emerald-200/75">Reward Per Correct Answer</span>
          <span className="font-mono font-bold text-amber-300">
            +₹{rewardPerCorrect} × Correct (x)
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-emerald-200/75">Wrong / Skipped Penalty</span>
          <span className="font-mono font-bold text-emerald-100">₹0</span>
        </div>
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

      <button
        type="button"
        disabled={isStarting}
        onClick={() => void handleStart()}
        className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-5 py-3.5 text-base font-extrabold text-emerald-950 shadow-lg shadow-amber-500/20 transition active:scale-[0.98] disabled:opacity-55"
      >
        {isStarting ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" />
            Starting 60s Clock...
          </>
        ) : (
          <>
            <Play className="h-5 w-5" />
            Start {durationSeconds}s Sprint
          </>
        )}
      </button>
    </section>
  );
}
