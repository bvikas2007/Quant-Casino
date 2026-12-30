import { useEffect, useState } from 'react';
import {
  Award,
  ChevronDown,
  ChevronUp,
  Loader2,
  PartyPopper,
  Trophy,
} from 'lucide-react';
import { MoneyCelebration } from './MoneyCelebration';
import { fetchFinalState } from '../services/api';
import type {
  FinalStateResponse,
  RoomState,
  TeamRecord,
} from '../types/game';

interface FinalLeaderboardProps {
  room: RoomState;
  team: TeamRecord;
}

export function FinalLeaderboard({ room, team }: FinalLeaderboardProps) {
  const [data, setData] = useState<FinalStateResponse | null>(null);
  const [showLedger, setShowLedger] = useState<boolean>(false);
  const [burstKey, setBurstKey] = useState<number>(1);

  useEffect(() => {
    let cancelled = false;
    fetchFinalState(room.code, team.clientSessionId)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [room.code, room.finalized, team.clientSessionId, team.cash, team.debt]);

  if (!data) {
    return (
      <section className="rounded-2xl border border-emerald-400/20 bg-emerald-950/80 p-6 flex flex-col items-center justify-center gap-3 text-emerald-200">
        <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
        <p className="text-xs font-medium">Calculating Final Net Worth...</p>
      </section>
    );
  }

  const { myEntry, topLeaderboard, totalTeams, ledger, finalized } = data;
  const isDeclared = room.finalized || finalized;

  return (
    <div className="space-y-4">
      <MoneyCelebration active={isDeclared} burstKey={burstKey} />

      {isDeclared && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-400/40 bg-gradient-to-r from-amber-500/20 via-emerald-500/15 to-amber-500/20 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-amber-200">
            <PartyPopper className="h-4 w-4 shrink-0 text-amber-300" />
            <span>Final Results Declared!</span>
          </div>
          <button
            type="button"
            onClick={() => setBurstKey((k) => k + 1)}
            className="rounded-lg border border-amber-400/40 bg-amber-400/20 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-400/30 active:scale-95"
          >
            Pop Again!
          </button>
        </div>
      )}

      {/* My Team Final Net Worth Hero Card */}
      {myEntry && (
        <section className="rounded-2xl border border-amber-400/40 bg-gradient-to-b from-emerald-900/80 to-emerald-950/90 p-5 shadow-2xl space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="rounded-xl bg-amber-400/20 p-2.5 text-amber-300">
                <Trophy className="h-6 w-6" />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Final Net Worth
                </p>
                <p className="font-mono text-2xl font-extrabold text-white">
                  ₹{myEntry.finalNetWorth.toLocaleString('en-IN')}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-amber-400/35 bg-amber-400/15 px-3 py-2 text-center">
              <p className="text-[10px] font-semibold uppercase text-amber-200">
                Rank
              </p>
              <p className="font-mono text-lg font-extrabold text-amber-300">
                #{myEntry.rank}
                <span className="text-xs text-amber-200/70">/{totalTeams}</span>
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-emerald-200/75">Available Cash</span>
              <span className="font-mono font-bold text-white">
                ₹{myEntry.availableCash.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-emerald-200/75">
                + Fixed Deposit Maturity
              </span>
              <span className="font-mono font-bold text-emerald-300">
                +₹{myEntry.fdMaturityValue.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-emerald-200/75">− Outstanding Debt</span>
              <span className="font-mono font-bold text-rose-300">
                −₹{myEntry.outstandingDebt.toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Top 10 Standings */}
      <section className="rounded-2xl border border-white/10 bg-emerald-950/80 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Award className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-bold text-white">
            Top Standings ({room.code})
          </h2>
        </div>

        <ul className="space-y-1.5">
          {topLeaderboard.map((row) => {
            const isMine = row.teamId === team.id;
            return (
              <li
                key={row.teamId}
                className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-xs ${
                  isMine
                    ? 'border border-amber-400/50 bg-amber-400/15'
                    : 'bg-white/5'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-6 font-mono font-extrabold ${
                      row.rank <= 3 ? 'text-amber-300' : 'text-emerald-200/70'
                    }`}
                  >
                    #{row.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-bold text-white">
                      {row.teamName}
                    </p>
                    <p className="font-mono text-[10px] text-emerald-200/70">
                      {row.teamCode}
                    </p>
                  </div>
                </div>
                <span className="font-mono text-sm font-extrabold text-amber-300">
                  ₹{row.finalNetWorth.toLocaleString('en-IN')}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Expandable Full Audit Ledger */}
      <section className="rounded-2xl border border-white/10 bg-emerald-950/80 p-4 space-y-3">
        <button
          type="button"
          onClick={() => setShowLedger((v) => !v)}
          className="flex w-full items-center justify-between text-xs font-bold text-emerald-200"
        >
          <span>Full Team Ledger ({ledger.length} entries)</span>
          {showLedger ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>

        {showLedger && (
          <ul className="space-y-1.5 border-t border-white/10 pt-3 text-xs">
            {ledger.map((entry) => (
              <li
                key={entry.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-black/25 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-emerald-100">
                    {entry.description}
                  </p>
                  <p className="text-[10px] text-emerald-200/55">
                    {entry.stage} • Bal: ₹
                    {entry.balanceAfter.toLocaleString('en-IN')}
                  </p>
                </div>
                <span
                  className={`shrink-0 font-mono font-bold ${
                    entry.amount >= 0 ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {entry.amount >= 0 ? '+' : '-'}₹
                  {Math.abs(entry.amount).toLocaleString('en-IN')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
