import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { BonusStageView } from './components/BonusStageView';
import { EntryPage } from './components/EntryPage';
import { FinalLeaderboard } from './components/FinalLeaderboard';
import { OrganiserPanel } from './components/OrganiserPanel';
import { ProductMarket } from './components/ProductMarket';
import { Round1Optimizer } from './components/Round1Optimizer';
import { Round2Casino } from './components/Round2Casino';
import { Round3Leverage } from './components/Round3Leverage';
import { Round4Portfolio } from './components/Round4Portfolio';
import { RoundStandingsCard } from './components/RoundStandingsCard';
import { TeamHeader } from './components/TeamHeader';
import { WaitingLobby } from './components/WaitingLobby';
import { verifySavedSession } from './services/api';
import { createRoomSocket } from './services/socket';
import type {
  JoinRoomResponse,
  RoomState,
  Round1SubmissionRecord,
  Round2SubmissionRecord,
  Round3SubmissionRecord,
  Round4SubmissionRecord,
  TeamRecord,
} from './types/game';

const SESSION_STORAGE_KEY = 'quant_casino_active_session';

// Secret route path for Admin Console (unlinked from player UI; configurable via VITE_ADMIN_PATH)
const ADMIN_ROUTE =
  (import.meta.env.VITE_ADMIN_PATH as string | undefined)?.trim() ||
  '/qc-admin-hq';

interface SavedSession {
  roomCode: string;
  clientSessionId: string;
}

function readSavedSession(): SavedSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SavedSession) : null;
  } catch {
    return null;
  }
}

function isSecretAdminRoute(): boolean {
  return window.location.pathname === ADMIN_ROUTE;
}

export function App() {
  const [organiserMode, setOrganiserMode] = useState<boolean>(isSecretAdminRoute);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [team, setTeam] = useState<TeamRecord | null>(null);
  const [settledRound1, setSettledRound1] =
    useState<Round1SubmissionRecord | null>(null);
  const [settledRound2, setSettledRound2] =
    useState<Round2SubmissionRecord | null>(null);
  const [settledRound3, setSettledRound3] =
    useState<Round3SubmissionRecord | null>(null);
  const [settledRound4, setSettledRound4] =
    useState<Round4SubmissionRecord | null>(null);
  const [bonusVersion, setBonusVersion] = useState<number>(0);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [isRestoring, setIsRestoring] = useState<boolean>(() =>
    Boolean(readSavedSession())
  );

  const handleResetSession = useCallback(() => {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    setRoom(null);
    setTeam(null);
    setSettledRound1(null);
    setSettledRound2(null);
    setSettledRound3(null);
    setSettledRound4(null);
    setBonusVersion(0);
    setIsConnected(false);
  }, []);

  useEffect(() => {
    if (organiserMode) {
      setIsRestoring(false);
      return;
    }

    const saved = readSavedSession();
    if (!saved) {
      setIsRestoring(false);
      return;
    }

    let cancelled = false;
    verifySavedSession(saved.roomCode, saved.clientSessionId)
      .then((verified) => {
        if (cancelled) return;
        if (verified) {
          setRoom(verified.room);
          setTeam(verified.team);
        } else {
          window.localStorage.removeItem(SESSION_STORAGE_KEY);
        }
      })
      .catch(() => {
        // Keep user on entry if server is unreachable
      })
      .finally(() => {
        if (!cancelled) setIsRestoring(false);
      });

    return () => {
      cancelled = true;
    };
  }, [organiserMode]);

  useEffect(() => {
    if (organiserMode || !room || !team) return;

    const socket = createRoomSocket(room.code, team.clientSessionId);

    socket.on('connect', () => setIsConnected(true));
    socket.on('disconnect', () => setIsConnected(false));

    socket.on('room:state', (nextRoom: RoomState) => {
      setRoom(nextRoom);
    });

    socket.on('room:count_updated', ({ teamCount }: { teamCount: number }) => {
      setRoom((prev) => (prev ? { ...prev, teamCount } : prev));
    });

    socket.on('team:sync', (syncedTeam: TeamRecord) => {
      setTeam(syncedTeam);
    });

    socket.on('round1:settled', (submission: Round1SubmissionRecord) => {
      setSettledRound1(submission);
    });

    socket.on('round2:settled', (submission: Round2SubmissionRecord) => {
      setSettledRound2(submission);
    });

    socket.on('round3:settled', (submission: Round3SubmissionRecord) => {
      setSettledRound3(submission);
    });

    socket.on('round4:settled', (submission: Round4SubmissionRecord) => {
      setSettledRound4(submission);
    });

    socket.on('bonus:awarded', () => {
      setBonusVersion((v) => v + 1);
    });

    socket.on('session:invalid', () => {
      handleResetSession();
    });

    const connectTimer = window.setTimeout(() => {
      socket.connect();
    }, 0);

    return () => {
      window.clearTimeout(connectTimer);
      socket.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organiserMode, room?.code, team?.clientSessionId, handleResetSession]);

  const handleJoined = useCallback((result: JoinRoomResponse) => {
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        roomCode: result.room.code,
        clientSessionId: result.team.clientSessionId,
      } satisfies SavedSession)
    );
    setRoom(result.room);
    setTeam(result.team);
  }, []);

  const exitOrganiser = useCallback(() => {
    window.history.pushState({}, '', '/');
    setOrganiserMode(false);
  }, []);

  if (organiserMode) {
    return <OrganiserPanel onExit={exitOrganiser} />;
  }

  if (isRestoring) {
    return (
      <main className="casino-bg min-h-dvh w-full flex flex-col items-center justify-center gap-3 text-emerald-200">
        <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
        <p className="text-sm font-medium">Restoring your team session...</p>
      </main>
    );
  }

  if (room && team) {
    const isBonusStage =
      room.stage === 'BONUS_1' || room.stage === 'FINAL_BONUS';

    const standingsRoundLabel =
      (room.stage === 'ROUND_1' || room.stage === 'BONUS_1') &&
      room.round1Settled
        ? 'Round 1'
        : room.stage === 'ROUND_2' && room.round2Settled
          ? 'Round 2'
          : room.stage === 'ROUND_3' && room.round3Settled
            ? 'Round 3'
            : (room.stage === 'ROUND_4' || room.stage === 'FINAL_BONUS') &&
                room.round4Settled
              ? 'Round 4'
              : null;

    return (
      <main className="casino-bg min-h-dvh w-full px-4 pt-5 pb-10 flex flex-col items-center">
        <div className="w-full max-w-md space-y-4">
          <TeamHeader
            team={team}
            roomCode={room.code}
            isConnected={isConnected}
          />

          {room.stage === 'LOBBY' && (
            <WaitingLobby
              room={room}
              team={team}
              onResetSession={handleResetSession}
            />
          )}

          {room.stage === 'PRODUCT_MARKET' && (
            <ProductMarket
              team={team}
              roomCode={room.code}
              onTeamUpdated={setTeam}
            />
          )}

          {room.stage === 'ROUND_1' && (
            <Round1Optimizer
              room={room}
              team={team}
              settledOverride={settledRound1}
            />
          )}

          {room.stage === 'ROUND_2' && (
            <Round2Casino
              room={room}
              team={team}
              settledOverride={settledRound2}
              onTeamUpdated={setTeam}
            />
          )}

          {room.stage === 'ROUND_3' && (
            <Round3Leverage
              room={room}
              team={team}
              settledOverride={settledRound3}
            />
          )}

          {room.stage === 'ROUND_4' && (
            <Round4Portfolio
              room={room}
              team={team}
              settledOverride={settledRound4}
            />
          )}

          {isBonusStage && (
            <BonusStageView
              room={room}
              team={team}
              bonusVersion={bonusVersion}
              onTeamUpdated={setTeam}
            />
          )}

          {standingsRoundLabel && (
            <RoundStandingsCard
              roomCode={room.code}
              roundLabel={standingsRoundLabel}
              team={team}
              refreshKey={`${room.stage}-${room.round1Settled}-${room.round2Settled}-${room.round3Settled}-${room.round4Settled}-${team.cash}-${team.debt}-${bonusVersion}`}
            />
          )}

          {room.stage === 'FINISHED' && (
            <FinalLeaderboard room={room} team={team} />
          )}
        </div>
      </main>
    );
  }

  return <EntryPage onJoined={handleJoined} />;
}

export default App;
