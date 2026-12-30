import { Clock, Coins, Hash, RotateCcw, Users } from 'lucide-react';
import type { RoomState, TeamRecord } from '../types/game';

interface WaitingLobbyProps {
  room: RoomState;
  team: TeamRecord;
  onResetSession: () => void;
}

export function WaitingLobby({
  room,
  team,
  onResetSession,
}: WaitingLobbyProps) {
  return (
    <div className="space-y-4">
      {/* Team ID + Room Hero Card */}
      <section className="rounded-2xl border border-amber-400/30 bg-emerald-950/80 p-5 shadow-2xl backdrop-blur-md space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300/80">
              Room {room.code}
            </p>
            <h1 className="truncate text-2xl font-extrabold text-white">
              {team.teamName}
            </h1>
          </div>

          <div className="shrink-0 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3.5 py-2 text-center">
            <p className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-amber-200/80">
              <Hash className="h-3 w-3" aria-hidden="true" />
              Team ID
            </p>
            <p className="font-mono text-lg font-extrabold text-amber-300">
              {team.teamCode}
            </p>
          </div>
        </div>

        {/* Live Room Count + Cash Strip */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-white/10 bg-black/25 p-3">
            <p className="flex items-center gap-1.5 text-[11px] text-emerald-200/70">
              <Coins className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Available Cash
            </p>
            <p className="mt-0.5 font-mono text-lg font-bold text-amber-300">
              ₹{team.cash.toLocaleString('en-IN')}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-black/25 p-3">
            <p className="flex items-center gap-1.5 text-[11px] text-emerald-200/70">
              <Users className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              Teams Joined
            </p>
            <p className="mt-0.5 font-mono text-lg font-bold text-white">
              {room.teamCount}
            </p>
          </div>
        </div>

        {/* Roster */}
        <div className="rounded-xl border border-white/10 bg-black/20 p-3.5 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300/80">
            Team Roster ({team.players.length} Players)
          </p>
          <ul className="space-y-1.5">
            {team.players.map((player, index) => (
              <li
                key={`${player}-${index}`}
                className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-sm text-emerald-50"
              >
                <span className="font-medium">{player}</span>
                {index === 0 && (
                  <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                    Captain
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Waiting Status Banner */}
      <section className="rounded-2xl border border-emerald-400/20 bg-emerald-950/70 p-4 space-y-2">
        <div className="flex items-center gap-2.5 text-amber-300">
          <Clock
            className="h-5 w-5 shrink-0 animate-pulse"
            aria-hidden="true"
          />
          <h2 className="text-sm font-bold">Waiting for Organiser to Start</h2>
        </div>
        <p className="text-xs leading-relaxed text-emerald-200/80">
          Your screen will automatically switch to{' '}
          <strong className="text-white">Pre-Game: Product Market</strong> as
          soon as the organiser starts the game. Remember your Team ID{' '}
          <span className="font-mono font-bold text-amber-300">
            {team.teamCode}
          </span>
          .
        </p>
      </section>

      <button
        type="button"
        onClick={onResetSession}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-black/25 px-4 py-2.5 text-xs font-semibold text-emerald-200/75 transition active:scale-[0.99] hover:bg-black/40 hover:text-white"
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        Switch / Test Another Team (Clears Device Session)
      </button>
    </div>
  );
}
