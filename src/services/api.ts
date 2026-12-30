import type {
  Bonus1StateResponse,
  BonusStateResponse,
  DealAssignment,
  FinalBonusResponseItem,
  FinalBonusStateResponse,
  FinalStateResponse,
  JoinRoomResponse,
  LeaderboardEntry,
  OrganiserRoomSnapshot,
  ProductType,
  RoomStage,
  RoomState,
  Round1LevelId,
  Round1StateResponse,
  Round1SubmissionRecord,
  Round2Option,
  Round2Outcome,
  Round2StateResponse,
  Round2SubmissionRecord,
  Round3LoanOption,
  Round3MarketOutcome,
  Round3StateResponse,
  Round3SubmissionRecord,
  Round4Allocation,
  Round4InsurancePlan,
  Round4MarketCondition,
  Round4StateResponse,
  Round4SubmissionRecord,
  RoundStandingsResponse,
  TeamEntryPayload,
  TeamRecord,
} from '../types/game';

const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

const ADMIN_API_BASE =
  (import.meta.env.VITE_ADMIN_API_URL as string | undefined)?.replace(
    /\/$/,
    ''
  ) ?? API_BASE;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string | undefined,
    message: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  const data = (await response.json().catch(() => ({}))) as {
    code?: string;
    message?: string;
  } & T;

  if (!response.ok) {
    throw new ApiError(
      response.status,
      data.code,
      data.message ?? 'Request failed. Please try again.'
    );
  }

  return data;
}

// ---------------- Player Server APIs ----------------

export async function joinGameRoom(
  payload: TeamEntryPayload
): Promise<JoinRoomResponse> {
  const response = await fetch(`${API_BASE}/api/rooms/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<JoinRoomResponse>(response);
}

export async function verifySavedSession(
  roomCode: string,
  clientSessionId: string
): Promise<Omit<JoinRoomResponse, 'isRejoin'> | null> {
  const params = new URLSearchParams({ clientSessionId });
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/session?${params.toString()}`
  );
  if (!response.ok) {
    return null;
  }
  return (await response.json()) as Omit<JoinRoomResponse, 'isRejoin'>;
}

export async function submitProductSelection(
  roomCode: string,
  clientSessionId: string,
  productType: ProductType
): Promise<{ team: TeamRecord }> {
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/product-market`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientSessionId, productType }),
    }
  );
  return parseJsonResponse<{ team: TeamRecord }>(response);
}

export async function fetchRound1State(
  roomCode: string,
  clientSessionId: string
): Promise<Round1StateResponse> {
  const params = new URLSearchParams({ clientSessionId });
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/round1?${params.toString()}`
  );
  return parseJsonResponse<Round1StateResponse>(response);
}

export async function submitRound1Deals(
  roomCode: string,
  clientSessionId: string,
  assignments: DealAssignment[]
): Promise<{ submission: Round1SubmissionRecord }> {
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/round1/submit`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientSessionId, assignments }),
    }
  );
  return parseJsonResponse<{ submission: Round1SubmissionRecord }>(response);
}

export async function fetchRound2State(
  roomCode: string,
  clientSessionId: string
): Promise<Round2StateResponse> {
  const params = new URLSearchParams({ clientSessionId });
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/round2?${params.toString()}`
  );
  return parseJsonResponse<Round2StateResponse>(response);
}

export async function submitRound2Bet(
  roomCode: string,
  clientSessionId: string,
  optionId: Round2Option
): Promise<{ submission: Round2SubmissionRecord }> {
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/round2/submit`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientSessionId, optionId }),
    }
  );
  return parseJsonResponse<{ submission: Round2SubmissionRecord }>(response);
}

export async function playRound2Turn(
  roomCode: string,
  clientSessionId: string,
  pickedSlot?: number
): Promise<{ submission: Round2SubmissionRecord; team: TeamRecord }> {
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/round2/play`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        typeof pickedSlot === 'number'
          ? { clientSessionId, pickedSlot }
          : { clientSessionId }
      ),
    }
  );
  return parseJsonResponse<{
    submission: Round2SubmissionRecord;
    team: TeamRecord;
  }>(response);
}

export async function fetchRound3State(
  roomCode: string,
  clientSessionId: string
): Promise<Round3StateResponse> {
  const params = new URLSearchParams({ clientSessionId });
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/round3?${params.toString()}`
  );
  return parseJsonResponse<Round3StateResponse>(response);
}

export async function submitRound3Choice(
  roomCode: string,
  clientSessionId: string,
  optionId: Round3LoanOption
): Promise<{ submission: Round3SubmissionRecord }> {
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/round3/submit`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientSessionId, optionId }),
    }
  );
  return parseJsonResponse<{ submission: Round3SubmissionRecord }>(response);
}

export async function fetchRound4State(
  roomCode: string,
  clientSessionId: string
): Promise<Round4StateResponse> {
  const params = new URLSearchParams({ clientSessionId });
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/round4?${params.toString()}`
  );
  return parseJsonResponse<Round4StateResponse>(response);
}

export async function submitRound4Portfolio(
  roomCode: string,
  clientSessionId: string,
  allocation: Round4Allocation,
  insurancePlan: Round4InsurancePlan
): Promise<{ submission: Round4SubmissionRecord }> {
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/round4/submit`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientSessionId, allocation, insurancePlan }),
    }
  );
  return parseJsonResponse<{ submission: Round4SubmissionRecord }>(response);
}

export async function fetchBonusState(
  roomCode: string,
  clientSessionId: string
): Promise<BonusStateResponse> {
  const params = new URLSearchParams({ clientSessionId });
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/bonus?${params.toString()}`
  );
  return parseJsonResponse<BonusStateResponse>(response);
}

export async function fetchBonus1State(
  roomCode: string,
  clientSessionId: string
): Promise<Bonus1StateResponse> {
  const params = new URLSearchParams({ clientSessionId });
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/bonus1?${params.toString()}`
  );
  return parseJsonResponse<Bonus1StateResponse>(response);
}

export async function enterBonus1Challenge(
  roomCode: string,
  clientSessionId: string,
  action: 'PARTICIPATE' | 'WALK_AWAY'
): Promise<{ play: Bonus1StateResponse['play']; team: TeamRecord }> {
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/bonus1/enter`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientSessionId, action }),
    }
  );
  return parseJsonResponse<{
    play: Bonus1StateResponse['play'];
    team: TeamRecord;
  }>(response);
}

export async function rollBonus1Die(
  roomCode: string,
  clientSessionId: string
): Promise<{ play: Bonus1StateResponse['play']; team: TeamRecord }> {
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/bonus1/roll`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientSessionId }),
    }
  );
  return parseJsonResponse<{
    play: Bonus1StateResponse['play'];
    team: TeamRecord;
  }>(response);
}

export async function fetchFinalBonusState(
  roomCode: string,
  clientSessionId: string
): Promise<FinalBonusStateResponse> {
  const params = new URLSearchParams({ clientSessionId });
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/final-bonus?${params.toString()}`
  );
  return parseJsonResponse<FinalBonusStateResponse>(response);
}

export async function startFinalBonusSprint(
  roomCode: string,
  clientSessionId: string
): Promise<{ play: FinalBonusStateResponse['play']; team: TeamRecord }> {
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/final-bonus/start`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientSessionId }),
    }
  );
  return parseJsonResponse<{
    play: FinalBonusStateResponse['play'];
    team: TeamRecord;
  }>(response);
}

export async function finishFinalBonusSprint(
  roomCode: string,
  clientSessionId: string,
  responses: FinalBonusResponseItem[]
): Promise<{ play: FinalBonusStateResponse['play']; team: TeamRecord }> {
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/final-bonus/finish`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientSessionId, responses }),
    }
  );
  return parseJsonResponse<{
    play: FinalBonusStateResponse['play'];
    team: TeamRecord;
  }>(response);
}

export async function fetchRoundStandings(
  roomCode: string,
  clientSessionId: string
): Promise<RoundStandingsResponse> {
  const params = new URLSearchParams({ clientSessionId });
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/standings?${params.toString()}`
  );
  return parseJsonResponse<RoundStandingsResponse>(response);
}

export async function fetchFinalState(
  roomCode: string,
  clientSessionId: string
): Promise<FinalStateResponse> {
  const params = new URLSearchParams({ clientSessionId });
  const response = await fetch(
    `${API_BASE}/api/rooms/${encodeURIComponent(roomCode)}/final?${params.toString()}`
  );
  return parseJsonResponse<FinalStateResponse>(response);
}

// ---------------- Separate Admin Server APIs ----------------

export async function fetchOrganiserRoom(
  roomCode: string,
  organiserPin: string
): Promise<OrganiserRoomSnapshot> {
  const response = await fetch(
    `${ADMIN_API_BASE}/api/organiser/rooms/${encodeURIComponent(roomCode)}`,
    {
      headers: { 'x-organiser-pin': organiserPin },
    }
  );
  return parseJsonResponse<OrganiserRoomSnapshot>(response);
}

export async function createOrganiserRoom(
  code: string,
  organiserPin: string
): Promise<{ room: RoomState }> {
  const response = await fetch(`${ADMIN_API_BASE}/api/organiser/rooms`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-organiser-pin': organiserPin,
    },
    body: JSON.stringify({ code }),
  });
  return parseJsonResponse<{ room: RoomState }>(response);
}

export async function setOrganiserRegistration(
  roomCode: string,
  isOpen: boolean,
  organiserPin: string
): Promise<{ room: RoomState }> {
  const response = await fetch(
    `${ADMIN_API_BASE}/api/organiser/rooms/${encodeURIComponent(roomCode)}/registration`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-organiser-pin': organiserPin,
      },
      body: JSON.stringify({ isOpen }),
    }
  );
  return parseJsonResponse<{ room: RoomState }>(response);
}

export async function setOrganiserStage(
  roomCode: string,
  stage: RoomStage,
  organiserPin: string
): Promise<{ room: RoomState }> {
  const response = await fetch(
    `${ADMIN_API_BASE}/api/organiser/rooms/${encodeURIComponent(roomCode)}/stage`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-organiser-pin': organiserPin,
      },
      body: JSON.stringify({ stage }),
    }
  );
  return parseJsonResponse<{ room: RoomState }>(response);
}

export async function deleteOrganiserTeam(
  roomCode: string,
  teamId: string,
  organiserPin: string
): Promise<{ room: RoomState; deletedTeamId: string; deletedTeamCode: string }> {
  const response = await fetch(
    `${ADMIN_API_BASE}/api/organiser/rooms/${encodeURIComponent(roomCode)}/teams/${encodeURIComponent(teamId)}`,
    {
      method: 'DELETE',
      headers: { 'x-organiser-pin': organiserPin },
    }
  );
  return parseJsonResponse<{
    room: RoomState;
    deletedTeamId: string;
    deletedTeamCode: string;
  }>(response);
}

export async function resetOrganiserRoom(
  roomCode: string,
  organiserPin: string
): Promise<{ room: RoomState; clearedCount: number }> {
  const response = await fetch(
    `${ADMIN_API_BASE}/api/organiser/rooms/${encodeURIComponent(roomCode)}/reset`,
    {
      method: 'POST',
      headers: { 'x-organiser-pin': organiserPin },
    }
  );
  return parseJsonResponse<{ room: RoomState; clearedCount: number }>(response);
}

export async function setOrganiserRound1Level(
  roomCode: string,
  level: Round1LevelId,
  organiserPin: string
): Promise<{ room: RoomState }> {
  const response = await fetch(
    `${ADMIN_API_BASE}/api/organiser/rooms/${encodeURIComponent(roomCode)}/round1/level`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-organiser-pin': organiserPin,
      },
      body: JSON.stringify({ level }),
    }
  );
  return parseJsonResponse<{ room: RoomState }>(response);
}

export async function settleOrganiserRound1(
  roomCode: string,
  organiserPin: string
): Promise<{ room: RoomState; settledCount: number }> {
  const response = await fetch(
    `${ADMIN_API_BASE}/api/organiser/rooms/${encodeURIComponent(roomCode)}/round1/settle`,
    {
      method: 'POST',
      headers: { 'x-organiser-pin': organiserPin },
    }
  );
  return parseJsonResponse<{ room: RoomState; settledCount: number }>(response);
}

export async function settleOrganiserRound2(
  roomCode: string,
  outcome: Round2Outcome | null,
  organiserPin: string
): Promise<{ room: RoomState; settledCount: number }> {
  const response = await fetch(
    `${ADMIN_API_BASE}/api/organiser/rooms/${encodeURIComponent(roomCode)}/round2/settle`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-organiser-pin': organiserPin,
      },
      body: JSON.stringify(outcome ?? {}),
    }
  );
  return parseJsonResponse<{ room: RoomState; settledCount: number }>(response);
}

export async function settleOrganiserRound3(
  roomCode: string,
  outcome: Round3MarketOutcome,
  organiserPin: string
): Promise<{ room: RoomState; settledCount: number }> {
  const response = await fetch(
    `${ADMIN_API_BASE}/api/organiser/rooms/${encodeURIComponent(roomCode)}/round3/settle`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-organiser-pin': organiserPin,
      },
      body: JSON.stringify({ outcome }),
    }
  );
  return parseJsonResponse<{ room: RoomState; settledCount: number }>(response);
}

export async function settleOrganiserRound4(
  roomCode: string,
  market: Round4MarketCondition,
  organiserPin: string
): Promise<{ room: RoomState; settledCount: number }> {
  const response = await fetch(
    `${ADMIN_API_BASE}/api/organiser/rooms/${encodeURIComponent(roomCode)}/round4/settle`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-organiser-pin': organiserPin,
      },
      body: JSON.stringify({ market }),
    }
  );
  return parseJsonResponse<{ room: RoomState; settledCount: number }>(response);
}

export async function awardOrganiserBonus(
  roomCode: string,
  teamId: string,
  amount: number,
  label: string,
  organiserPin: string
): Promise<{ team: TeamRecord }> {
  const response = await fetch(
    `${ADMIN_API_BASE}/api/organiser/rooms/${encodeURIComponent(roomCode)}/bonus/award`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-organiser-pin': organiserPin,
      },
      body: JSON.stringify({ teamId, amount, label }),
    }
  );
  return parseJsonResponse<{ team: TeamRecord }>(response);
}

export async function finalizeOrganiserRoom(
  roomCode: string,
  organiserPin: string
): Promise<{ room: RoomState; leaderboard: LeaderboardEntry[] }> {
  const response = await fetch(
    `${ADMIN_API_BASE}/api/organiser/rooms/${encodeURIComponent(roomCode)}/finalize`,
    {
      method: 'POST',
      headers: { 'x-organiser-pin': organiserPin },
    }
  );
  return parseJsonResponse<{
    room: RoomState;
    leaderboard: LeaderboardEntry[];
  }>(response);
}
