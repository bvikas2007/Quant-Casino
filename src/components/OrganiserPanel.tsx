import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Coins,
  Dices,
  Download,
  Gift,
  KeyRound,
  Landmark,
  Loader2,
  Lock,
  LockOpen,
  PieChart,
  Play,
  PlusCircle,
  RefreshCw,
  Search,
  Shield,
  Shuffle,
  Trash2,
  Trophy,
  Users,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  ApiError,
  createOrganiserRoom,
  deleteOrganiserTeam,
  fetchOrganiserRoom,
  finalizeOrganiserRoom,
  resetOrganiserRoom,
  setOrganiserRegistration,
  setOrganiserStage,
  settleOrganiserRound1,
  settleOrganiserRound2,
  settleOrganiserRound3,
  settleOrganiserRound4,
} from '../services/api';
import { createOrganiserSocket } from '../services/socket';
import {
  PRODUCT_BY_TYPE,
  STAGE_LABELS,
  type OrganiserRoomSnapshot,
  type RoomStage,
  type Round3MarketOutcome,
  type Round4MarketCondition,
} from '../types/game';
import { normalizeRoomCode } from '../utils/entryValidation';

const PIN_STORAGE_KEY = 'quant_casino_organiser_auth';

interface OrganiserAuth {
  roomCode: string;
  pin: string;
}

function readStoredAuth(): OrganiserAuth | null {
  try {
    const raw = window.sessionStorage.getItem(PIN_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as OrganiserAuth) : null;
  } catch {
    return null;
  }
}

export function OrganiserPanel({ onExit }: { onExit: () => void }) {
  const stored = readStoredAuth();
  const [roomCodeInput, setRoomCodeInput] = useState<string>(
    stored?.roomCode ?? 'QUANT26'
  );
  const [pinInput, setPinInput] = useState<string>(stored?.pin ?? '');
  const [auth, setAuth] = useState<OrganiserAuth | null>(stored);
  const [snapshot, setSnapshot] = useState<OrganiserRoomSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const [confirmSettleR1, setConfirmSettleR1] = useState<boolean>(false);
  const [confirmSettleR2, setConfirmSettleR2] = useState<boolean>(false);
  const [confirmSettleR3, setConfirmSettleR3] = useState<boolean>(false);
  const [confirmSettleR4, setConfirmSettleR4] = useState<boolean>(false);
  const [confirmFinalize, setConfirmFinalize] = useState<boolean>(false);
  const [confirmResetRoom, setConfirmResetRoom] = useState<boolean>(false);
  const [confirmDeleteTeamId, setConfirmDeleteTeamId] = useState<string | null>(
    null
  );
  const [r3Outcome, setR3Outcome] = useState<Round3MarketOutcome>('BOOM');
  const [r4Market, setR4Market] = useState<Round4MarketCondition>('NORMAL');
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [newRoomInput, setNewRoomInput] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const loadSnapshot = useCallback(async (targetAuth: OrganiserAuth) => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchOrganiserRoom(targetAuth.roomCode, targetAuth.pin);
      setSnapshot(data);
      window.sessionStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(targetAuth));
      setAuth(targetAuth);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.status === 401) {
          window.sessionStorage.removeItem(PIN_STORAGE_KEY);
          setAuth(null);
          setSnapshot(null);
        }
      } else {
        setError('Unable to reach the Admin Server (port 3002).');
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (stored) {
      void loadSnapshot(stored);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!auth) return;

    const socket = createOrganiserSocket(auth.roomCode, auth.pin);

    socket.on('connect', () => setIsConnected(true));
    socket.on('disconnect', () => setIsConnected(false));

    socket.on('organiser:refresh', () => {
      void fetchOrganiserRoom(auth.roomCode, auth.pin)
        .then(setSnapshot)
        .catch(() => undefined);
    });

    socket.on(
      'organiser:progress',
      (progress: {
        productSubmittedCount?: number;
        round1SubmittedCount?: number;
        round2SubmittedCount?: number;
        round3SubmittedCount?: number;
        round4SubmittedCount?: number;
      }) => {
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                productSubmittedCount:
                  progress.productSubmittedCount ?? prev.productSubmittedCount,
                round1SubmittedCount:
                  progress.round1SubmittedCount ?? prev.round1SubmittedCount,
                round2SubmittedCount:
                  progress.round2SubmittedCount ?? prev.round2SubmittedCount,
                round3SubmittedCount:
                  progress.round3SubmittedCount ?? prev.round3SubmittedCount,
                round4SubmittedCount:
                  progress.round4SubmittedCount ?? prev.round4SubmittedCount,
              }
            : prev
        );
      }
    );

    const timer = window.setTimeout(() => socket.connect(), 0);
    return () => {
      window.clearTimeout(timer);
      socket.disconnect();
    };
  }, [auth]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    const cleanCode = normalizeRoomCode(roomCodeInput);
    if (!cleanCode || !pinInput.trim()) {
      setError('Enter both Room Code and Organiser PIN.');
      return;
    }
    await loadSnapshot({ roomCode: cleanCode, pin: pinInput.trim() });
  };

  const handleStageChange = async (nextStage: RoomStage) => {
    if (!auth || isUpdating) return;
    setIsUpdating(true);
    setError(null);
    try {
      await setOrganiserStage(auth.roomCode, nextStage, auth.pin);
      await loadSnapshot(auth);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to change stage.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSettleRound1 = async () => {
    if (!auth || isUpdating) return;
    setIsUpdating(true);
    setError(null);
    try {
      await settleOrganiserRound1(auth.roomCode, auth.pin);
      setConfirmSettleR1(false);
      await loadSnapshot(auth);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to settle Round 1.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSettleRound2 = async () => {
    if (!auth || isUpdating) return;
    setIsUpdating(true);
    setError(null);
    try {
      await settleOrganiserRound2(auth.roomCode, null, auth.pin);
      setConfirmSettleR2(false);
      await loadSnapshot(auth);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to settle Round 2.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleRollRandomRound3 = () => {
    setR3Outcome(Math.random() < 0.8 ? 'BOOM' : 'CRASH');
  };

  const handleSettleRound3 = async () => {
    if (!auth || isUpdating) return;
    setIsUpdating(true);
    setError(null);
    try {
      await settleOrganiserRound3(auth.roomCode, r3Outcome, auth.pin);
      setConfirmSettleR3(false);
      await loadSnapshot(auth);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to settle Round 3.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleRollRandomRound4 = () => {
    const roll = Math.random();
    if (roll < 0.5) setR4Market('NORMAL');
    else if (roll < 0.85) setR4Market('SMALL_DIP');
    else setR4Market('HEAVY_CRASH');
  };

  const handleSettleRound4 = async () => {
    if (!auth || isUpdating) return;
    setIsUpdating(true);
    setError(null);
    try {
      await settleOrganiserRound4(auth.roomCode, r4Market, auth.pin);
      setConfirmSettleR4(false);
      await loadSnapshot(auth);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to settle Round 4.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleFinalize = async () => {
    if (!auth || isUpdating) return;
    setIsUpdating(true);
    setError(null);
    try {
      await finalizeOrganiserRoom(auth.roomCode, auth.pin);
      setConfirmFinalize(false);
      await loadSnapshot(auth);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to finalize game.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleExportCsv = () => {
    if (!snapshot) return;
    const sorted = [...snapshot.teams].sort((a, b) => {
      if (b.finalNetWorth !== a.finalNetWorth) {
        return b.finalNetWorth - a.finalNetWorth;
      }
      return b.cash - a.cash;
    });

    const header = [
      'Rank',
      'TeamID',
      'TeamName',
      'Product',
      'AvailableCash',
      'FixedDeposit',
      'Debt',
      'FinalNetWorth',
    ].join(',');
    const rows = sorted.map((t, idx) =>
      [
        idx + 1,
        t.teamCode,
        `"${t.teamName.replace(/"/g, '""')}"`,
        PRODUCT_BY_TYPE[t.productType].name,
        t.cash,
        t.fixedDeposit,
        t.debt,
        t.finalNetWorth,
      ].join(',')
    );

    const blob = new Blob([[header, ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `quant-casino-${snapshot.room.code}-results.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteTeam = async (teamId: string) => {
    if (!auth || isUpdating) return;
    setIsUpdating(true);
    setError(null);
    try {
      await deleteOrganiserTeam(auth.roomCode, teamId, auth.pin);
      setConfirmDeleteTeamId(null);
      await loadSnapshot(auth);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove team.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleResetRoom = async () => {
    if (!auth || isUpdating) return;
    setIsUpdating(true);
    setError(null);
    try {
      await resetOrganiserRoom(auth.roomCode, auth.pin);
      setConfirmResetRoom(false);
      await loadSnapshot(auth);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reset room.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleToggleRegistration = async () => {
    if (!auth || !snapshot || isUpdating) return;
    setIsUpdating(true);
    setError(null);
    try {
      await setOrganiserRegistration(
        auth.roomCode,
        !snapshot.room.isOpen,
        auth.pin
      );
      await loadSnapshot(auth);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to toggle registration.'
      );
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCreateRoom = async (e: FormEvent) => {
    e.preventDefault();
    if (!auth || isUpdating) return;
    const cleanNew = normalizeRoomCode(newRoomInput);
    if (cleanNew.length < 4) {
      setError('New room code must be at least 4 alphanumeric characters.');
      return;
    }
    setIsUpdating(true);
    setError(null);
    try {
      await createOrganiserRoom(cleanNew, auth.pin);
      setNewRoomInput('');
      setRoomCodeInput(cleanNew);
      await loadSnapshot({ roomCode: cleanNew, pin: auth.pin });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create room.');
    } finally {
      setIsUpdating(false);
    }
  };

  const filteredTeams = useMemo(() => {
    if (!snapshot) return [];
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? snapshot.teams.filter(
          (t) =>
            t.teamCode.toLowerCase().includes(q) ||
            t.teamName.toLowerCase().includes(q)
        )
      : snapshot.teams;

    if (snapshot.room.finalized) {
      return [...list].sort((a, b) =>
        b.finalNetWorth !== a.finalNetWorth
          ? b.finalNetWorth - a.finalNetWorth
          : b.cash - a.cash
      );
    }
    return list;
  }, [snapshot, searchQuery]);

  if (!auth || !snapshot) {
    return (
      <main className="casino-bg min-h-dvh w-full px-4 py-8 flex flex-col items-center justify-center">
        <div className="w-full max-w-md space-y-4">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-200/80 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Player Entry
          </button>

          <form
            onSubmit={handleLogin}
            className="rounded-2xl border border-emerald-400/25 bg-emerald-950/85 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center gap-2.5 border-b border-white/10 pb-3">
              <div className="rounded-xl bg-amber-400/15 p-2 text-amber-300">
                <Shield className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold text-white">
                  Private Admin Console
                </h1>
                <p className="text-xs text-emerald-200/75">
                  Dedicated Admin Server (Port 3002)
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="org-room-code"
                className="text-xs font-semibold uppercase tracking-wider text-emerald-200"
              >
                Room Code
              </label>
              <input
                id="org-room-code"
                type="text"
                value={roomCodeInput}
                onChange={(e) => setRoomCodeInput(normalizeRoomCode(e.target.value))}
                placeholder="QUANT26"
                className="min-h-12 w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 font-mono font-bold tracking-widest text-amber-300 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="org-pin"
                className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-200"
              >
                <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                Organiser PIN
              </label>
              <input
                id="org-pin"
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Enter Organiser PIN"
                className="min-h-12 w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-white focus:border-amber-400 focus:outline-none"
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-4 py-3 text-sm font-bold text-emerald-950"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Connecting...
                </>
              ) : (
                'Open Admin Console'
              )}
            </button>
          </form>
        </div>
      </main>
    );
  }

  const {
    room,
    teams,
    productSubmittedCount,
    round1SubmittedCount,
    round2SubmittedCount,
    round3SubmittedCount,
    round4SubmittedCount,
    bonus1Stats,
    finalBonusStats,
  } = snapshot;

  return (
    <main className="casino-bg min-h-dvh w-full px-4 py-6">
      <div className="mx-auto max-w-5xl space-y-5">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-emerald-950/85 p-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onExit}
              className="rounded-lg border border-white/15 bg-black/25 p-2 text-emerald-200 hover:text-white"
              title="Back to Player Entry"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold text-white">
                  Admin Console
                </h1>
                <span className="rounded bg-amber-400/20 px-2 py-0.5 font-mono text-xs font-bold text-amber-300">
                  {room.code}
                </span>
              </div>
              <p className="text-xs text-emerald-200/75">
                Stage:{' '}
                <strong className="text-white">{STAGE_LABELS[room.stage]}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                isConnected
                  ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
                  : 'border-amber-400/35 bg-amber-500/15 text-amber-300'
              }`}
            >
              {isConnected ? (
                <>
                  <Wifi className="h-3.5 w-3.5" /> Admin Live
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5" /> Syncing
                </>
              )}
            </span>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/25"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>

            <button
              type="button"
              onClick={() => void loadSnapshot(auth)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/30 px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-black/50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>
          </div>
        </header>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-400/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
            <span>{error}</span>
          </div>
        )}

        {/* Controls Grid */}
        <div className="grid gap-4 md:grid-cols-2">
          {/* Left Column: Stage Flow, Round 1, Bonus Desk, Reset */}
          <section className="rounded-2xl border border-emerald-400/20 bg-emerald-950/80 p-4 space-y-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-200">
              Live Stage Controls
            </h2>

            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
              {(
                [
                  ['LOBBY', 'Lobby', Users],
                  ['PRODUCT_MARKET', 'Products', Play],
                  ['ROUND_1', 'Round 1', Play],
                  ['BONUS_1', 'Bonus 1', Gift],
                  ['ROUND_2', 'Round 2', Dices],
                  ['ROUND_3', 'Round 3', Landmark],
                  ['ROUND_4', 'Round 4', PieChart],
                  ['FINAL_BONUS', 'Final Bonus', Zap],
                ] as const
              ).map(([stageKey, label, Icon]) => (
                <button
                  key={stageKey}
                  type="button"
                  disabled={isUpdating || room.stage === stageKey}
                  onClick={() => void handleStageChange(stageKey)}
                  className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-xl border px-1.5 py-1.5 text-[10px] font-bold transition ${
                    room.stage === stageKey
                      ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                      : 'border-white/15 bg-black/30 text-emerald-100 hover:border-emerald-400/40 hover:bg-black/50'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>

            {/* Finalize & Leaderboard Button */}
            {room.finalized ? (
              <div className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-400/20 py-2.5 text-xs font-bold text-amber-200">
                <Trophy className="h-4 w-4" />
                Competition Finalized — Leaderboard Live on Phones!
              </div>
            ) : confirmFinalize ? (
              <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 space-y-2 text-xs">
                <p className="font-semibold text-amber-100">
                  Finalize competition? This credits Fixed Deposit maturity
                  (₹21,600) and pushes the Final Leaderboard to all phones.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmFinalize(false)}
                    className="flex-1 rounded-lg border border-white/15 bg-black/30 py-1.5 font-semibold text-emerald-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => void handleFinalize()}
                    className="flex-1 rounded-lg bg-amber-400 py-1.5 font-bold text-emerald-950"
                  >
                    Confirm Finalize
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => setConfirmFinalize(true)}
                className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3 py-2 text-xs font-bold text-emerald-950"
              >
                <Trophy className="h-4 w-4" />
                Finalize Game & Reveal Leaderboard
              </button>
            )}

            {/* Round 1 Settlement (Single Level: 8 Deals, Max ₹50,000) */}
            <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-emerald-200">
                  Round 1 — 8 Deals (Max ₹50,000)
                </span>
                <span className="font-mono text-[11px] text-amber-300">
                  {round1SubmittedCount}/{room.teamCount}
                </span>
              </div>

              {room.round1Settled ? (
                <div className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500/15 py-1.5 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  Round 1 Settled
                </div>
              ) : confirmSettleR1 ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmSettleR1(false)}
                    className="flex-1 rounded-lg border border-white/15 bg-black/30 py-1.5 text-xs font-semibold text-emerald-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => void handleSettleRound1()}
                    className="flex-1 rounded-lg bg-amber-400 py-1.5 text-xs font-bold text-emerald-950"
                  >
                    Confirm Settle R1
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isUpdating || room.stage !== 'ROUND_1'}
                  onClick={() => setConfirmSettleR1(true)}
                  className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-amber-400/90 px-3 py-1.5 text-xs font-bold text-emerald-950 disabled:opacity-45"
                >
                  <Coins className="h-3.5 w-3.5" />
                  Settle Round 1
                </button>
              )}
            </div>

            {/* Bonus 1 Live Automated Tracker (User-Rolled in App) */}
            <div className="rounded-xl border border-amber-400/25 bg-black/25 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                  <Dices className="h-3.5 w-3.5" />
                  Bonus 1 — App Dice (Auto 1-in-36)
                </p>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  User Luck • Auto
                </span>
              </div>
              <p className="text-[11px] text-emerald-200/75">
                Players pay ₹1,000 and roll 3× on their own phones (₹2,500
                payout on triple match). No manual admin entry needed.
              </p>

              <div className="grid grid-cols-4 gap-1.5 text-center text-[11px]">
                <div className="rounded-lg bg-white/5 px-1.5 py-1.5">
                  <p className="text-[10px] text-emerald-200/65">Playing</p>
                  <p className="font-mono font-bold text-white">
                    {bonus1Stats?.participatingCount ?? 0}
                  </p>
                </div>
                <div className="rounded-lg bg-white/5 px-1.5 py-1.5">
                  <p className="text-[10px] text-emerald-200/65">Walked</p>
                  <p className="font-mono font-bold text-emerald-200">
                    {bonus1Stats?.walkedAwayCount ?? 0}
                  </p>
                </div>
                <div className="rounded-lg bg-white/5 px-1.5 py-1.5">
                  <p className="text-[10px] text-emerald-200/65">Rolled 3×</p>
                  <p className="font-mono font-bold text-amber-200">
                    {bonus1Stats?.completedCount ?? 0}
                  </p>
                </div>
                <div className="rounded-lg bg-amber-400/15 px-1.5 py-1.5">
                  <p className="text-[10px] text-amber-200/80">Winners</p>
                  <p className="font-mono font-extrabold text-amber-300">
                    {bonus1Stats?.winnersCount ?? 0}
                  </p>
                </div>
              </div>

              {bonus1Stats && bonus1Stats.winners.length > 0 && (
                <div className="rounded-lg bg-amber-400/10 px-2.5 py-1.5 text-[11px] text-amber-100">
                  <span className="font-bold text-amber-300">Winners: </span>
                  {bonus1Stats.winners
                    .map((w) => `${w.teamCode} (${w.dice.join('-')})`)
                    .join(', ')}
                </div>
              )}
            </div>

            {/* Final Bonus Live Tracker (Fast Fingers 60s Sprint) */}
            <div className="rounded-xl border border-amber-400/25 bg-black/25 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                  <Zap className="h-3.5 w-3.5" />
                  Final Bonus — Fast Fingers (60s)
                </p>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  Free • ₹100/Correct
                </span>
              </div>
              <p className="text-[11px] text-emerald-200/75">
                Players solve rapid +, −, ×, ÷ math for 60s and automatically
                earn x × ₹100 on completion.
              </p>

              <div className="grid grid-cols-4 gap-1.5 text-center text-[11px]">
                <div className="rounded-lg bg-white/5 px-1.5 py-1.5">
                  <p className="text-[10px] text-emerald-200/65">Started</p>
                  <p className="font-mono font-bold text-white">
                    {finalBonusStats?.startedCount ?? 0}
                  </p>
                </div>
                <div className="rounded-lg bg-white/5 px-1.5 py-1.5">
                  <p className="text-[10px] text-emerald-200/65">Finished</p>
                  <p className="font-mono font-bold text-emerald-200">
                    {finalBonusStats?.completedCount ?? 0}
                  </p>
                </div>
                <div className="rounded-lg bg-white/5 px-1.5 py-1.5">
                  <p className="text-[10px] text-emerald-200/65">Best (x)</p>
                  <p className="font-mono font-bold text-amber-200">
                    {finalBonusStats?.topCorrectCount ?? 0}
                  </p>
                </div>
                <div className="rounded-lg bg-amber-400/15 px-1.5 py-1.5">
                  <p className="text-[10px] text-amber-200/80">Credited</p>
                  <p className="font-mono font-extrabold text-amber-300">
                    ₹
                    {(finalBonusStats?.totalRewardCredited ?? 0).toLocaleString(
                      'en-IN'
                    )}
                  </p>
                </div>
              </div>
            </div>

            {/* Registration & Reset */}
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/25 px-3.5 py-2 text-xs">
              <span className="text-emerald-200/80">
                Entry:{' '}
                <strong
                  className={room.isOpen ? 'text-emerald-300' : 'text-rose-300'}
                >
                  {room.isOpen ? 'Open' : 'Locked'}
                </strong>
              </span>
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => void handleToggleRegistration()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold text-white hover:bg-white/10"
              >
                {room.isOpen ? (
                  <>
                    <Lock className="h-3.5 w-3.5 text-amber-300" />
                    Lock Entry
                  </>
                ) : (
                  <>
                    <LockOpen className="h-3.5 w-3.5 text-emerald-300" />
                    Reopen
                  </>
                )}
              </button>
            </div>

            {confirmResetRoom ? (
              <div className="rounded-xl border border-rose-400/45 bg-rose-500/15 p-3 space-y-2 text-xs">
                <p className="font-semibold text-rose-200">
                  Clear ALL {room.teamCount} teams and reset {room.code}?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmResetRoom(false)}
                    className="flex-1 rounded-lg border border-white/15 bg-black/30 py-1.5 font-semibold text-emerald-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => void handleResetRoom()}
                    className="flex-1 rounded-lg bg-rose-500 py-1.5 font-bold text-white"
                  >
                    Yes, Clear Room DB
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={isUpdating}
                onClick={() => setConfirmResetRoom(true)}
                className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-rose-400/35 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/20"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Clear Room Database
              </button>
            )}
          </section>

          {/* Right Column: Progress + Round 2, 3, 4 Settlements */}
          <section className="rounded-2xl border border-emerald-400/20 bg-emerald-950/80 p-4 space-y-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-200">
              Progress & Round 2 / 3 / 4 Settlements
            </h2>

            <div className="grid grid-cols-6 gap-1.5 text-center">
              <div className="rounded-xl border border-white/10 bg-black/25 p-2">
                <p className="text-[10px] text-emerald-200/70">Teams</p>
                <p className="font-mono text-sm font-extrabold text-white">
                  {room.teamCount}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/25 p-2">
                <p className="text-[10px] text-emerald-200/70">Prod</p>
                <p className="font-mono text-sm font-extrabold text-amber-300">
                  {productSubmittedCount}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/25 p-2">
                <p className="text-[10px] text-emerald-200/70">R1</p>
                <p className="font-mono text-sm font-extrabold text-emerald-300">
                  {round1SubmittedCount}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/25 p-2">
                <p className="text-[10px] text-emerald-200/70">R2</p>
                <p className="font-mono text-sm font-extrabold text-sky-300">
                  {round2SubmittedCount}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/25 p-2">
                <p className="text-[10px] text-emerald-200/70">R3</p>
                <p className="font-mono text-sm font-extrabold text-purple-300">
                  {round3SubmittedCount}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/25 p-2">
                <p className="text-[10px] text-emerald-200/70">R4</p>
                <p className="font-mono text-sm font-extrabold text-pink-300">
                  {round4SubmittedCount}
                </p>
              </div>
            </div>

            {/* Round 2 Settlement (Player-Rolled / Card-Picked) */}
            <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-emerald-200">
                  Round 2 — Probability Casino
                </span>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  User Luck • Auto
                </span>
              </div>
              <p className="text-[11px] text-emerald-200/75">
                Each team picks a bet and rolls their own dice or flips a card
                in-app. Close Round 2 when done to settle any unrolled bets &
                reveal the Top 5 Leaderboard.
              </p>

              {room.round2Settled ? (
                <div className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500/15 py-1 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Round 2 Closed & Standings Live
                </div>
              ) : confirmSettleR2 ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmSettleR2(false)}
                    className="flex-1 rounded-lg border border-white/15 bg-black/30 py-1 text-xs font-semibold text-emerald-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => void handleSettleRound2()}
                    className="flex-1 rounded-lg bg-amber-400 py-1 text-xs font-bold text-emerald-950"
                  >
                    Confirm Close R2
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isUpdating || room.stage !== 'ROUND_2'}
                  onClick={() => setConfirmSettleR2(true)}
                  className="flex min-h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-amber-400/90 px-3 py-1 text-xs font-bold text-emerald-950 disabled:opacity-45"
                >
                  <Dices className="h-3.5 w-3.5" />
                  Close Round 2 & Reveal Standings
                </button>
              )}
            </div>

            {/* Round 3 Settlement */}
            <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-200">
                  Round 3 Market (80/20)
                </span>
                {!room.round3Settled && (
                  <button
                    type="button"
                    onClick={handleRollRandomRound3}
                    className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 py-0.5 text-[11px] font-semibold text-amber-300"
                  >
                    <Shuffle className="h-3 w-3" />
                    80/20 Draw
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  disabled={room.round3Settled}
                  onClick={() => setR3Outcome('BOOM')}
                  className={`rounded-lg border py-1 font-bold ${
                    r3Outcome === 'BOOM'
                      ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                      : 'border-white/15 bg-black/30 text-emerald-200/70'
                  }`}
                >
                  BOOM (+30%)
                </button>
                <button
                  type="button"
                  disabled={room.round3Settled}
                  onClick={() => setR3Outcome('CRASH')}
                  className={`rounded-lg border py-1 font-bold ${
                    r3Outcome === 'CRASH'
                      ? 'border-rose-400 bg-rose-500/25 text-rose-200'
                      : 'border-white/15 bg-black/30 text-emerald-200/70'
                  }`}
                >
                  CRASH (-50%)
                </button>
              </div>

              {room.round3Settled ? (
                <div className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500/15 py-1 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Round 3 Settled ({room.round3Outcome})
                </div>
              ) : confirmSettleR3 ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmSettleR3(false)}
                    className="flex-1 rounded-lg border border-white/15 bg-black/30 py-1 text-xs font-semibold text-emerald-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => void handleSettleRound3()}
                    className="flex-1 rounded-lg bg-amber-400 py-1 text-xs font-bold text-emerald-950"
                  >
                    Confirm R3
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isUpdating || room.stage !== 'ROUND_3'}
                  onClick={() => setConfirmSettleR3(true)}
                  className="flex min-h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-amber-400/90 px-3 py-1 text-xs font-bold text-emerald-950 disabled:opacity-45"
                >
                  <Landmark className="h-3.5 w-3.5" />
                  Settle Round 3 ({r3Outcome})
                </button>
              )}
            </div>

            {/* Round 4 Settlement */}
            <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-emerald-200">
                  Round 4 Market (50/35/15)
                </span>
                {!room.round4Settled && (
                  <button
                    type="button"
                    onClick={handleRollRandomRound4}
                    className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-2 py-0.5 text-[11px] font-semibold text-amber-300"
                  >
                    <Shuffle className="h-3 w-3" />
                    50/35/15 Draw
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                {(
                  [
                    ['NORMAL', 'Normal (50%)'],
                    ['SMALL_DIP', 'Dip (35%)'],
                    ['HEAVY_CRASH', 'Crash (15%)'],
                  ] as const
                ).map(([mKey, label]) => (
                  <button
                    key={mKey}
                    type="button"
                    disabled={room.round4Settled}
                    onClick={() => setR4Market(mKey)}
                    className={`rounded-lg border py-1 font-bold ${
                      r4Market === mKey
                        ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                        : 'border-white/15 bg-black/30 text-emerald-200/70'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {room.round4Settled ? (
                <div className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500/15 py-1 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Round 4 Settled ({room.round4Outcome})
                </div>
              ) : confirmSettleR4 ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmSettleR4(false)}
                    className="flex-1 rounded-lg border border-white/15 bg-black/30 py-1 text-xs font-semibold text-emerald-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => void handleSettleRound4()}
                    className="flex-1 rounded-lg bg-amber-400 py-1 text-xs font-bold text-emerald-950"
                  >
                    Confirm R4
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isUpdating || room.stage !== 'ROUND_4'}
                  onClick={() => setConfirmSettleR4(true)}
                  className="flex min-h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-amber-400/90 px-3 py-1 text-xs font-bold text-emerald-950 disabled:opacity-45"
                >
                  <PieChart className="h-3.5 w-3.5" />
                  Settle Round 4 ({r4Market})
                </button>
              )}
            </div>

            <form onSubmit={handleCreateRoom} className="flex gap-2">
              <input
                type="text"
                value={newRoomInput}
                onChange={(e) => setNewRoomInput(normalizeRoomCode(e.target.value))}
                placeholder="New Room Code (e.g. FIN26)"
                maxLength={10}
                className="min-h-10 flex-1 rounded-xl border border-white/15 bg-black/30 px-3 py-2 font-mono text-xs font-bold tracking-wider text-amber-300 placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-emerald-200/40 focus:border-amber-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isUpdating}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-emerald-950 hover:bg-amber-300"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                Create / Switch
              </button>
            </form>
          </section>
        </div>

        {/* Team Ledger Table */}
        <section className="rounded-2xl border border-white/10 bg-emerald-950/80 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-white">
              Registered Teams ({teams.length})
            </h2>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-emerald-200/50" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search QC-001 or team name..."
                className="min-h-10 w-full rounded-xl border border-white/15 bg-black/30 py-2 pr-3 pl-8 text-xs text-white placeholder:text-emerald-200/40 focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-emerald-200/70">
                  <th className="py-2 pr-3">ID</th>
                  <th className="py-2 pr-3">Team Name</th>
                  <th className="py-2 pr-3">Cash</th>
                  <th className="py-2 pr-3">Debt</th>
                  <th className="py-2 pr-3">Net Worth</th>
                  <th className="py-2 pr-3">Product</th>
                  <th className="py-2 pr-3">R1</th>
                  <th className="py-2 pr-3">R2</th>
                  <th className="py-2 pr-3">R3</th>
                  <th className="py-2 pr-3">R4</th>
                  <th className="py-2 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredTeams.length === 0 ? (
                  <tr>
                    <td
                      colSpan={11}
                      className="py-6 text-center text-emerald-200/60"
                    >
                      No teams registered in this room yet.
                    </td>
                  </tr>
                ) : (
                  filteredTeams.map((t) => (
                    <tr key={t.id} className="text-emerald-50">
                      <td className="py-2.5 pr-3 font-mono font-bold text-amber-300">
                        {t.teamCode}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold">{t.teamName}</td>
                      <td className="py-2.5 pr-3 font-mono">
                        ₹{t.cash.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">
                        {t.debt > 0 ? (
                          <span className="text-rose-300">
                            ₹{t.debt.toLocaleString('en-IN')}
                          </span>
                        ) : (
                          '₹0'
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-bold text-amber-300">
                        ₹{t.finalNetWorth.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 pr-3">
                        {t.productLocked
                          ? PRODUCT_BY_TYPE[t.productType].name
                          : 'Pending'}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">
                        {t.round1Submitted ? (
                          <span className="text-emerald-300">
                            +₹{(t.round1Profit ?? 0).toLocaleString('en-IN')}
                          </span>
                        ) : (
                          <span className="text-emerald-200/50">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">
                        {t.round2Submitted ? (
                          <span
                            className={
                              (t.round2Net ?? 0) >= 0
                                ? 'text-emerald-300'
                                : 'text-rose-300'
                            }
                          >
                            {t.round2Option === 'SKIP'
                              ? 'SKIP'
                              : `${(t.round2Net ?? 0) >= 0 ? '+' : '-'}₹${Math.abs(t.round2Net ?? 0).toLocaleString('en-IN')}`}
                          </span>
                        ) : (
                          <span className="text-emerald-200/50">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">
                        {t.round3Submitted ? (
                          <span
                            className={
                              (t.round3Net ?? 0) >= 0
                                ? 'text-emerald-300'
                                : 'text-rose-300'
                            }
                          >
                            {t.round3Option === 'SKIP'
                              ? 'SKIP'
                              : `${(t.round3Net ?? 0) >= 0 ? '+' : '-'}₹${Math.abs(t.round3Net ?? 0).toLocaleString('en-IN')}`}
                          </span>
                        ) : (
                          <span className="text-emerald-200/50">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono">
                        {t.round4Submitted ? (
                          <span
                            className={
                              (t.round4Net ?? 0) >= 0
                                ? 'text-emerald-300'
                                : 'text-rose-300'
                            }
                          >
                            {`${(t.round4Net ?? 0) >= 0 ? '+' : '-'}₹${Math.abs(t.round4Net ?? 0).toLocaleString('en-IN')}`}
                          </span>
                        ) : (
                          <span className="text-emerald-200/50">—</span>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        {confirmDeleteTeamId === t.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTeamId(null)}
                              className="rounded border border-white/15 px-2 py-0.5 text-[11px] text-emerald-100"
                            >
                              No
                            </button>
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => void handleDeleteTeam(t.id)}
                              className="rounded bg-rose-500 px-2 py-0.5 text-[11px] font-bold text-white"
                            >
                              Remove
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTeamId(t.id)}
                            aria-label={`Remove ${t.teamName}`}
                            className="inline-flex items-center justify-center rounded-lg border border-white/10 p-1.5 text-emerald-200/60 hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
