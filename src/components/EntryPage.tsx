import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Coins,
  KeyRound,
  Loader2,
  Plus,
  ShieldCheck,
  Spade,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { ApiError, joinGameRoom } from '../services/api';
import type { JoinRoomResponse } from '../types/game';
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  getOrCreateClientSessionId,
  hasValidationErrors,
  normalizeRoomCode,
  validateTeamEntry,
  type EntryFormErrors,
} from '../utils/entryValidation';

interface EntryPageProps {
  onJoined: (result: JoinRoomResponse) => void;
}

function readInitialRoomCode(): string {
  const params = new URLSearchParams(window.location.search);
  return normalizeRoomCode(params.get('code') ?? '');
}

export function EntryPage({ onJoined }: EntryPageProps) {
  const [roomCode, setRoomCode] = useState<string>(readInitialRoomCode);
  const [teamName, setTeamName] = useState<string>('');
  const [players, setPlayers] = useState<string[]>(['', '']);
  const [errors, setErrors] = useState<EntryFormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const handlePlayerChange = (index: number, value: string) => {
    setPlayers((prev) => prev.map((name, i) => (i === index ? value : name)));
    if (errors.players?.[index]) {
      setErrors((prev) => ({
        ...prev,
        players: prev.players?.map((err, i) => (i === index ? '' : err)),
      }));
    }
  };

  const handleAddPlayer = () => {
    if (players.length >= MAX_PLAYERS) return;
    setPlayers((prev) => [...prev, '']);
  };

  const handleRemovePlayer = (index: number) => {
    if (players.length <= MIN_PLAYERS) return;
    setPlayers((prev) => prev.filter((_, i) => i !== index));
    if (errors.players) {
      setErrors((prev) => ({
        ...prev,
        players: prev.players?.filter((_, i) => i !== index),
      }));
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    const cleanCode = normalizeRoomCode(roomCode);
    const validationErrors = validateTeamEntry(cleanCode, teamName, players);
    setErrors(validationErrors);

    if (hasValidationErrors(validationErrors)) {
      return;
    }

    setIsSubmitting(true);

    try {
      const result = await joinGameRoom({
        roomCode: cleanCode,
        teamName: teamName.trim(),
        players: players.map((p) => p.trim()),
        clientSessionId: getOrCreateClientSessionId(),
      });

      onJoined(result);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === 'ROOM_NOT_FOUND' || error.code === 'ROOM_CLOSED') {
          setErrors({ roomCode: error.message });
        } else if (error.code === 'TEAM_NAME_TAKEN') {
          setErrors({ teamName: error.message });
        } else {
          setErrors({ form: error.message });
        }
      } else {
        setErrors({
          form: 'Unable to reach the game server. Check your connection and try again.',
        });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="casino-bg min-h-dvh w-full px-4 pt-6 pb-10 flex flex-col items-center justify-center">
      <div className="w-full max-w-md space-y-5">
        {/* Header / Branding */}
        <header className="text-center space-y-2.5">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3.5 py-1 text-xs font-semibold tracking-wide text-amber-300">
            <Coins className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Starting Capital: ₹1,00,000 • 4 Rounds</span>
          </div>

          <div className="flex items-center justify-center gap-2.5">
            <Spade
              className="h-6 w-6 fill-amber-400/20 text-amber-400"
              aria-hidden="true"
            />
            <h1 className="bg-gradient-to-b from-amber-200 via-amber-400 to-amber-500 bg-clip-text text-3xl font-extrabold tracking-tight text-transparent sm:text-4xl">
              QUANT CASINO
            </h1>
            <Spade
              className="h-6 w-6 fill-amber-400/20 text-amber-400"
              aria-hidden="true"
            />
          </div>

          <p className="text-sm text-emerald-200/80">
            Think Smart. Take Risks. Grow Your Money.
          </p>
        </header>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-2xl border border-emerald-400/20 bg-emerald-950/75 p-5 shadow-2xl backdrop-blur-md space-y-5"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <h2 className="text-lg font-bold text-white">Enter Game Room</h2>
              <p className="text-xs text-emerald-200/75">
                One phone per team • Captain submits all decisions
              </p>
            </div>
            <ShieldCheck
              className="h-5 w-5 shrink-0 text-emerald-400"
              aria-hidden="true"
            />
          </div>

          {/* 1. Room Code */}
          <div className="space-y-1.5">
            <label
              htmlFor="room-code"
              className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-200"
            >
              <KeyRound
                className="h-3.5 w-3.5 text-amber-400"
                aria-hidden="true"
              />
              Room Code
            </label>
            <input
              id="room-code"
              name="roomCode"
              type="text"
              inputMode="text"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              maxLength={10}
              placeholder="e.g. QUANT26"
              value={roomCode}
              onChange={(e) => {
                setRoomCode(normalizeRoomCode(e.target.value));
                if (errors.roomCode || errors.form) {
                  setErrors((prev) => ({
                    ...prev,
                    roomCode: undefined,
                    form: undefined,
                  }));
                }
              }}
              aria-invalid={Boolean(errors.roomCode)}
              className={`min-h-12 w-full rounded-xl border bg-black/30 px-4 py-3 font-mono text-base font-bold tracking-[0.2em] text-amber-300 placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-emerald-200/40 focus:outline-none focus:ring-2 ${
                errors.roomCode
                  ? 'border-rose-400/70 focus:ring-rose-400/40'
                  : 'border-white/15 focus:border-amber-400/70 focus:ring-amber-400/30'
              }`}
            />
            {errors.roomCode ? (
              <p className="text-xs font-medium text-rose-300" role="alert">
                {errors.roomCode}
              </p>
            ) : (
              <p className="text-[11px] text-emerald-200/60">
                Enter the event code shared on stage (default local code: QUANT26).
              </p>
            )}
          </div>

          {/* 2. Team Name */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="team-name"
                className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-200"
              >
                <Users
                  className="h-3.5 w-3.5 text-amber-400"
                  aria-hidden="true"
                />
                Team Name
              </label>
              <span className="text-[11px] text-emerald-200/50">
                {teamName.trim().length}/32
              </span>
            </div>
            <input
              id="team-name"
              name="teamName"
              type="text"
              autoComplete="off"
              enterKeyHint="next"
              maxLength={32}
              placeholder="e.g. Alpha Bulls"
              value={teamName}
              onChange={(e) => {
                setTeamName(e.target.value);
                if (errors.teamName || errors.form) {
                  setErrors((prev) => ({
                    ...prev,
                    teamName: undefined,
                    form: undefined,
                  }));
                }
              }}
              aria-invalid={Boolean(errors.teamName)}
              className={`min-h-12 w-full rounded-xl border bg-black/30 px-4 py-3 text-base text-white placeholder:text-emerald-200/40 focus:outline-none focus:ring-2 ${
                errors.teamName
                  ? 'border-rose-400/70 focus:ring-rose-400/40'
                  : 'border-white/15 focus:border-amber-400/70 focus:ring-amber-400/30'
              }`}
            />
            {errors.teamName && (
              <p className="text-xs font-medium text-rose-300" role="alert">
                {errors.teamName}
              </p>
            )}
          </div>

          {/* 3. Players (2 to 4) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-200">
                <UserCheck
                  className="h-3.5 w-3.5 text-amber-400"
                  aria-hidden="true"
                />
                Players ({players.length}/{MAX_PLAYERS})
              </span>
              <span className="text-[11px] text-emerald-200/60">
                2–4 members
              </span>
            </div>

            <div className="space-y-2.5">
              {players.map((player, index) => {
                const isCaptain = index === 0;
                const canRemove = index >= MIN_PLAYERS;
                const fieldError = errors.players?.[index];

                return (
                  <div key={index} className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <input
                          id={`player-${index + 1}`}
                          name={`player-${index + 1}`}
                          type="text"
                          autoComplete="name"
                          enterKeyHint={
                            index === players.length - 1 ? 'done' : 'next'
                          }
                          maxLength={36}
                          placeholder={
                            isCaptain
                              ? 'Player 1 (Team Captain)'
                              : `Player ${index + 1} full name`
                          }
                          aria-label={
                            isCaptain
                              ? 'Player 1 Team Captain name'
                              : `Player ${index + 1} name`
                          }
                          value={player}
                          onChange={(e) =>
                            handlePlayerChange(index, e.target.value)
                          }
                          aria-invalid={Boolean(fieldError)}
                          className={`min-h-12 w-full rounded-xl border bg-black/30 px-4 py-3 text-base text-white placeholder:text-emerald-200/40 focus:outline-none focus:ring-2 ${
                            isCaptain ? 'pr-20' : ''
                          } ${
                            fieldError
                              ? 'border-rose-400/70 focus:ring-rose-400/40'
                              : 'border-white/15 focus:border-amber-400/70 focus:ring-amber-400/30'
                          }`}
                        />
                        {isCaptain && (
                          <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                            Captain
                          </span>
                        )}
                      </div>

                      {canRemove && (
                        <button
                          type="button"
                          onClick={() => handleRemovePlayer(index)}
                          aria-label={`Remove Player ${index + 1}`}
                          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-black/25 text-emerald-200/70 transition active:scale-95 hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {fieldError && (
                      <p
                        className="text-xs font-medium text-rose-300"
                        role="alert"
                      >
                        {fieldError}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {players.length < MAX_PLAYERS && (
              <button
                type="button"
                onClick={handleAddPlayer}
                className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-400/35 bg-emerald-900/20 px-4 py-2.5 text-sm font-medium text-emerald-200 transition active:scale-[0.99] hover:border-emerald-400/60 hover:bg-emerald-900/40"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Player {players.length + 1} (optional)
              </button>
            )}
          </div>

          {errors.form && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
              <span>{errors.form}</span>
            </div>
          )}

          {/* Submit CTA */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex min-h-13 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-5 py-3.5 text-base font-bold text-emerald-950 shadow-lg shadow-amber-500/20 transition active:scale-[0.99] hover:from-amber-300 hover:to-amber-400 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                Joining Room...
              </>
            ) : (
              <>
                Enter Game Room
                <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </>
            )}
          </button>
        </form>

        <p className="text-center text-xs text-emerald-200/55">
          Keep this tab open during the event. Your team ID & balance stay
          saved on this device.
        </p>
      </div>
    </main>
  );
}
