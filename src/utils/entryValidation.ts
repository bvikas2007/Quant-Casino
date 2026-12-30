export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const STARTING_CASH = 100_000;

export interface EntryFormErrors {
  roomCode?: string;
  teamName?: string;
  players?: string[];
  form?: string;
}

/**
 * Normalizes a room code to uppercase alphanumeric characters (max 10).
 */
export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

/**
 * Validates the team entry form and returns field-level errors if invalid.
 */
export function validateTeamEntry(
  roomCode: string,
  teamName: string,
  players: string[]
): EntryFormErrors {
  const errors: EntryFormErrors = {};

  const cleanCode = normalizeRoomCode(roomCode);
  if (!cleanCode) {
    errors.roomCode = 'Enter the room code shared by the organiser.';
  } else if (cleanCode.length < 4) {
    errors.roomCode = 'Room code must be at least 4 characters.';
  }

  const cleanTeam = teamName.trim();
  if (!cleanTeam) {
    errors.teamName = 'Enter your team name.';
  } else if (cleanTeam.length < 2) {
    errors.teamName = 'Team name must be at least 2 characters.';
  }

  const playerErrors: string[] = [];
  const seenNames = new Set<string>();

  players.forEach((player, index) => {
    const trimmed = player.trim();
    const label = index === 0 ? 'Team Captain name' : `Player ${index + 1} name`;

    if (!trimmed) {
      playerErrors[index] = `Enter ${label.toLowerCase()}.`;
      return;
    }

    if (trimmed.length < 2) {
      playerErrors[index] = `${label} must be at least 2 characters.`;
      return;
    }

    const normalized = trimmed.toLowerCase();
    if (seenNames.has(normalized)) {
      playerErrors[index] = 'Duplicate player name in the same team.';
      return;
    }

    seenNames.add(normalized);
  });

  if (playerErrors.some(Boolean)) {
    errors.players = playerErrors;
  }

  return errors;
}

export function hasValidationErrors(errors: EntryFormErrors): boolean {
  return Boolean(
    errors.roomCode ||
      errors.teamName ||
      errors.form ||
      errors.players?.some(Boolean)
  );
}

/**
 * Generates or retrieves a persistent browser session ID so a phone
 * refreshing or double-tapping doesn't create duplicate teams.
 */
export function getOrCreateClientSessionId(): string {
  const storageKey = 'quant_casino_client_id';
  const existing = window.localStorage.getItem(storageKey);
  if (existing) {
    return existing;
  }

  const generated =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `qc_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  window.localStorage.setItem(storageKey, generated);
  return generated;
}
