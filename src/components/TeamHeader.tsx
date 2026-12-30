import {
  AlertTriangle,
  Coins,
  Hash,
  Lock,
  Spade,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { PRODUCT_BY_TYPE, type TeamRecord } from '../types/game';

interface TeamHeaderProps {
  team: TeamRecord;
  roomCode: string;
  isConnected: boolean;
}

export function TeamHeader({ team, roomCode, isConnected }: TeamHeaderProps) {
  const activeProduct = PRODUCT_BY_TYPE[team.productType];

  return (
    <header className="space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Spade
            className="h-5 w-5 fill-amber-400/20 text-amber-400"
            aria-hidden="true"
          />
          <span className="bg-gradient-to-b from-amber-200 to-amber-500 bg-clip-text text-lg font-extrabold tracking-tight text-transparent">
            QUANT CASINO
          </span>
        </div>

        <div
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
            isConnected
              ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
              : 'border-amber-400/35 bg-amber-500/15 text-amber-300'
          }`}
        >
          {isConnected ? (
            <>
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Live</span>
            </>
          ) : (
            <>
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Connecting...</span>
            </>
          )}
        </div>
      </div>

      {/* Compact Persistent Team Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-emerald-950/80 px-3.5 py-2.5 backdrop-blur-md">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-0.5 rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-xs font-bold text-amber-300">
              <Hash className="h-3 w-3" aria-hidden="true" />
              {team.teamCode}
            </span>
            <span className="truncate text-sm font-bold text-white">
              {team.teamName}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-emerald-200/70">
            Room {roomCode}
            {team.productLocked && team.productType !== 'NONE'
              ? ` • ${activeProduct.name}`
              : ''}
          </p>
        </div>

        <div className="text-right">
          <p className="flex items-center justify-end gap-1 font-mono text-base font-extrabold text-amber-300">
            <Coins className="h-4 w-4 shrink-0" aria-hidden="true" />₹
            {team.cash.toLocaleString('en-IN')}
          </p>
          {team.fixedDeposit > 0 && (
            <p className="flex items-center justify-end gap-1 text-[11px] text-emerald-300/80">
              <Lock className="h-3 w-3" aria-hidden="true" />
              FD: ₹{team.fixedDeposit.toLocaleString('en-IN')}
            </p>
          )}
          {team.debt > 0 && (
            <p className="flex items-center justify-end gap-1 text-[11px] font-semibold text-rose-300">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              Debt: ₹{team.debt.toLocaleString('en-IN')}
            </p>
          )}
        </div>
      </div>
    </header>
  );
}
