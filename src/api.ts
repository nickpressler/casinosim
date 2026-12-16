const TOKEN_KEY = "casinosim.token";

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t: string | null) => {
  if (t) localStorage.setItem(TOKEN_KEY, t);
  else localStorage.removeItem(TOKEN_KEY);
};

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(path, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {})
    }
  });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error("The server returned an unreadable response.");
  }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status}).`);
  return data as T;
}

export type LunemoConfig = { enabled: boolean; issuer: string; clientId: string };
export const lunemoConfig = () => request<LunemoConfig>("/api/auth/lunemo/config");
export const authenticateLunemo = (payload: { code: string; verifier: string; redirectUri: string }) =>
  request<{ token: string; state: GameState }>("/api/auth/lunemo", { method: "POST", body: JSON.stringify(payload) });
export const logout = () => request("/api/auth/logout", { method: "POST" }).catch(() => ({}));

export type GuestInvite = { code: string; expiresAt: string };
export type PartyMember = { id: string; name: string; sub: string; picture: string | null; chips: number; isGuest?: boolean };
export type Party = {
  id: string;
  code: string;
  hostId?: string;
  startingChips?: number;
  games?: string[];
  members: PartyMember[];
  guestInvite?: GuestInvite | null;
};
export type TableSeat = { seat: number; player: PartyMember | null };
export type SharedTable = {
  id: string;
  game: string;
  partyId: string | null;
  seats: TableSeat[];
  round: number;
  state: any;
  bets: { id?: string; playerId: string; playerName: string; kind: string; amount: number; payload: any }[];
  members: PartyMember[];
};

export type GameState = {
  me: { id: string; name: string; sub: string; picture: string | null; chips: number; isGuest?: boolean } | null;
  party: Party | null;
  tables: SharedTable[];
  ledger: { id: string; game: string; delta: number; note: string; created: string }[];
};

export const fetchState = () => request<{ state: GameState }>("/api/state");
export const createParty = (payload: { startingChips?: number; games?: string[] } = {}) =>
  request<{ state: GameState }>("/api/party/create", { method: "POST", body: JSON.stringify(payload) });
export const updatePartySettings = (payload: { startingChips: number; games: string[] }) =>
  request<{ state: GameState }>("/api/party/settings", { method: "POST", body: JSON.stringify(payload) });
export const joinParty = (code: string) =>
  request<{ state: GameState }>("/api/party/join", { method: "POST", body: JSON.stringify({ code }) });
export const leaveParty = () => request<{ state: GameState }>("/api/party/leave", { method: "POST" });
export const createGuestInvite = () =>
  request<{ invite: GuestInvite; state: GameState }>("/api/party/invites", { method: "POST" });
export const redeemGuestInvite = (payload: { code: string; name: string }) =>
  request<{ token: string; state: GameState }>("/api/auth/guest", { method: "POST", body: JSON.stringify(payload) });
export const openTable = (game: string) =>
  request<{ state: GameState; tableId: string }>("/api/table/open", { method: "POST", body: JSON.stringify({ game }) });
export const sitAt = (tableId: string, seat: number) =>
  request<{ state: GameState }>("/api/table/sit", { method: "POST", body: JSON.stringify({ tableId, seat }) });
export const act = (type: string, payload: Record<string, unknown> = {}) =>
  request<{ state: GameState; result?: any }>("/api/action", { method: "POST", body: JSON.stringify({ type, ...payload }) });
