import { useEffect, useState } from 'react';
import { Bonus1DiceGame } from './Bonus1DiceGame';
import { FinalBonusFastFingers } from './FinalBonusFastFingers';
import { fetchBonusState } from '../services/api';
import type {
  LedgerEntryRecord,
  RoomState,
  TeamRecord,
} from '../types/game';

interface BonusStageViewProps {
  room: RoomState;
  team: TeamRecord;
  bonusVersion: number;
  onTeamUpdated: (team: TeamRecord) => void;
}

export function BonusStageView({
  room,
  team,
  bonusVersion,
  onTeamUpdated,
}: BonusStageViewProps) {
  const [entries, setEntries] = useState<LedgerEntryRecord[]>([]);
  const [localRefresh, setLocalRefresh] = useState<number>(0);

  useEffect(() => {
    let cancelled = false;
    fetchBonusState(room.code, team.clientSessionId)
      .then((res) => {
        if (!cancelled) {
          setEntries(res.bonusEntries);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [room.code, team.clientSessionId, bonusVersion, localRefresh]);

  const bonusLedgerCard = entries.length > 0 && (
    <section className="rounded-2xl border border-white/10 bg-emerald-950/80 p-4 space-y-2">
      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300/85">
        Your Bonus Ledger ({entries.length})
      </p>
      <ul className="space-y-1.5 text-xs">
        {entries.map((e) => (
          <li
            key={e.id}
            className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2"
          >
            <span className="text-emerald-100">{e.description}</span>
            <span
              className={`font-mono font-bold ${
                e.amount >= 0 ? 'text-amber-300' : 'text-rose-300'
              }`}
            >
              {e.amount >= 0 ? '+' : '-'}₹
              {Math.abs(e.amount).toLocaleString('en-IN')}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );

  if (room.stage === 'BONUS_1') {
    return (
      <div className="space-y-4">
        <Bonus1DiceGame
          roomCode={room.code}
          team={team}
          onTeamUpdated={onTeamUpdated}
          onCompleted={() => setLocalRefresh((v) => v + 1)}
        />
        {bonusLedgerCard}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <FinalBonusFastFingers
        roomCode={room.code}
        team={team}
        onTeamUpdated={onTeamUpdated}
        onCompleted={() => setLocalRefresh((v) => v + 1)}
      />
      {bonusLedgerCard}
    </div>
  );
}
