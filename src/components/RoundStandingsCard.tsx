import { useEffect, useState } from 'react';
import { Award, Loader2, Trophy } from 'lucide-react';
import { fetchRoundStandings } from '../services/api';
import type { RoundStandingsResponse, TeamRecord } from '../types/game';

interface RoundStandingsCardProps {
  roomCode: string;
  roundLabel: string;
  team: TeamRecord;
  refreshKey: string;
}

export function RoundStandingsCard({
  roomCode,
  roundLabel,
  team,
  refreshKey,
}: RoundStandingsCardProps) {
  const [data, setData] = useState<RoundStandingsResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;

    fetchRoundStandings(roomCode, team.clientSessionId)
      .then((res) => {
        if (!cancelled) {
          setData(res);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [roomCode, team.clientSessionId, refreshKey]);

  if (isLoading && !data) {
    return (
      <section className="rounded-2xl border border-amber-400/25 bg-emerald-950/80 p-4 flex items-center justify-center gap-2.5 text-emerald-200">
        <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
        <span className="text-xs font-medium">
          Loading standings after {roundLabel}...
        </span>
      </section>
    );
  }

  if (!data) {
    return null;
  }

  const { top5, myEntry, totalTeams } = data;
  const isInTop5 = myEntry ? myEntry.rank <= 5 : false;

  return (
    <section
      aria-label={`Leaderboard after ${roundLabel}`}
      className="rounded-2xl border border-amber-400/30 bg-emerald-950/85 p-4 shadow-xl backdrop-blur-md space-y-3.5"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-400 shrink-0" />
          <h2 className="text-sm font-extrabold text-white">
            Leaderboard — After {roundLabel}
          </h2>
        </div>
        <span className="rounded-full border border-white/10 bg-black/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200/80">
          {totalTeams} {totalTeams === 1 ? 'team' : 'teams'}
        </span>
      </div>

      {/* Own Team Rank Banner */}
      {myEntry && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-400/45 bg-amber-400/15 px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-200">
              Your Team Rank
            </p>
            <p className="truncate text-sm font-extrabold text-white">
              {myEntry.teamName}{' '}
              <span className="font-mono text-[11px] font-semibold text-amber-200/80">
                ({myEntry.teamCode})
              </span>
            </p>
            <p className="font-mono text-xs font-semibold text-emerald-100/90">
              Net Worth: ₹{myEntry.finalNetWorth.toLocaleString('en-IN')}
            </p>
          </div>

          <div className="shrink-0 rounded-xl border border-amber-400/40 bg-black/35 px-3 py-1.5 text-center">
            <p className="text-[10px] font-semibold uppercase text-amber-200/80">
              Rank
            </p>
            <p className="font-mono text-lg font-extrabold text-amber-300 leading-tight">
              #{myEntry.rank}
              <span className="text-xs text-amber-200/70">/{totalTeams}</span>
            </p>
          </div>
        </div>
      )}

      {/* Top 5 Teams */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300/85">
          <Award className="h-3.5 w-3.5 text-amber-400" />
          <span>Top 5 Teams</span>
        </div>

        <ul className="space-y-1.5">
          {top5.map((row) => {
            const isMine = row.teamId === team.id;
            return (
              <li
                key={row.teamId}
                className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs ${
                  isMine
                    ? 'border border-amber-400/50 bg-amber-400/15'
                    : 'bg-white/5'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-6 shrink-0 font-mono font-extrabold ${
                      row.rank === 1
                        ? 'text-amber-300'
                        : row.rank <= 3
                          ? 'text-amber-200'
                          : 'text-emerald-200/75'
                    }`}
                  >
                    #{row.rank}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate font-bold text-white">
                        {row.teamName}
                      </p>
                      {isMine && (
                        <span className="rounded bg-amber-400/25 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-amber-200">
                          YOU
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-[10px] text-emerald-200/70">
                      {row.teamCode}
                    </p>
                  </div>
                </div>

                <span className="shrink-0 font-mono font-extrabold text-amber-300">
                  ₹{row.finalNetWorth.toLocaleString('en-IN')}
                </span>
              </li>
            );
          })}
        </ul>

        {!isInTop5 && myEntry && (
          <p className="pt-1 text-center text-[11px] text-emerald-200/70">
            Showing Top 5 of {totalTeams} teams — your team is currently{' '}
            <strong className="font-mono text-amber-300">
              #{myEntry.rank}
            </strong>
            .
          </p>
        )}
      </div>
    </section>
  );
}
