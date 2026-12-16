import type { Db } from "./pgdb.js";

const PARTY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const INVITE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const INVITE_LENGTH = 8;
const INVITE_HOURS = 24;

export const ALL_GAMES = ["slots", "roulette", "craps", "blackjack", "poker", "baccarat", "videopoker", "keno"] as const;
export const DEFAULT_STARTING_CHIPS = 10000;
export const MIN_STARTING_CHIPS = 100;
export const MAX_STARTING_CHIPS = 1000000;

export type PartySettings = { startingChips: number; games: string[] };

export function normalizeStartingChips(raw: unknown): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < MIN_STARTING_CHIPS || n > MAX_STARTING_CHIPS) {
    throw new PartyError(
      `Starting money must be between ${MIN_STARTING_CHIPS.toLocaleString()} and ${MAX_STARTING_CHIPS.toLocaleString()} chips.`,
      400
    );
  }
  return n;
}

export function normalizePartyGames(raw: unknown): string[] {
  if (!Array.isArray(raw)) throw new PartyError("Choose at least one game for the party.", 400);
  const picked = ALL_GAMES.filter((g) => raw.includes(g));
  if (!picked.length) throw new PartyError("Choose at least one game for the party.", 400);
  return picked;
}

function parsePartySettings(raw: any): PartySettings {
  return {
    startingChips: raw?.startingChips === undefined ? DEFAULT_STARTING_CHIPS : normalizeStartingChips(raw.startingChips),
    games: raw?.games === undefined ? [...ALL_GAMES] : normalizePartyGames(raw.games)
  };
}

export class PartyError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "PartyError";
    this.status = status;
  }
}

function randomHex(bytes: number): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

function randomCode(alphabet: string, length: number): string {
  const limit = Math.floor(256 / alphabet.length) * alphabet.length;
  let out = "";
  while (out.length < length) {
    const b = new Uint8Array(16);
    crypto.getRandomValues(b);
    for (const byte of b) {
      if (byte >= limit) continue;
      out += alphabet[byte % alphabet.length];
      if (out.length === length) break;
    }
  }
  return out;
}

function partyCode(): string {
  return randomCode(PARTY_ALPHABET, 6);
}

export function normalizeInviteCode(raw: string): string {
  return String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, INVITE_LENGTH);
}

export function formatInviteCode(code: string): string {
  const c = normalizeInviteCode(code);
  return c.length === INVITE_LENGTH ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

function cleanGuestName(raw: string): string {
  const cleaned = String(raw || "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 24);
  if (cleaned.length < 2) throw new PartyError("Enter your name (2–24 characters).", 400);
  return cleaned;
}

async function playerIsGuest(db: Db, playerId: string): Promise<boolean> {
  const { rows } = await db.query(`SELECT is_guest FROM public.casino_sim_players WHERE id=$1 LIMIT 1`, [playerId]);
  if (!rows[0]) throw new PartyError("Player not found.", 404);
  return !!rows[0].is_guest;
}

export async function myPartyId(db: Db, playerId: string): Promise<string | null> {
  const { rows } = await db.query(
    `SELECT party_id FROM public.casino_sim_party_members WHERE player_id=$1 LIMIT 1`,
    [playerId]
  );
  return rows[0]?.party_id ?? null;
}

/** Dissolving ends the party for everyone and permanently revokes every guest session and invite. */
export async function dissolveParty(db: Db, partyId: string): Promise<void> {
  await db.query(
    `DELETE FROM public.casino_sim_table_seats
     WHERE player_id IN (SELECT player_id FROM public.casino_sim_party_members WHERE party_id=$1)
       AND table_id IN (SELECT id FROM public.casino_sim_tables WHERE party_id=$1)`,
    [partyId]
  );
  await db.query(
    `DELETE FROM public.casino_sim_sessions
     WHERE guest_invite_id IN (SELECT id FROM public.casino_sim_guest_invites WHERE party_id=$1)
        OR player_id IN (
          SELECT m.player_id FROM public.casino_sim_party_members m
          JOIN public.casino_sim_players p ON p.id=m.player_id
          WHERE m.party_id=$1 AND p.is_guest=true
        )`,
    [partyId]
  );
  await db.query(`DELETE FROM public.casino_sim_guest_invites WHERE party_id=$1`, [partyId]);
  await db.query(`DELETE FROM public.casino_sim_party_members WHERE party_id=$1`, [partyId]);
  await db.query(`DELETE FROM public.casino_sim_parties WHERE id=$1`, [partyId]);
}

export async function createParty(db: Db, playerId: string, rawSettings?: any): Promise<string> {
  if (await playerIsGuest(db, playerId)) throw new PartyError("Sign in with Lunemo to create a party.", 403);
  const settings = parsePartySettings(rawSettings);
  const old = await myPartyId(db, playerId);
  if (old) {
    const { rows } = await db.query(`SELECT host_id FROM public.casino_sim_parties WHERE id=$1 LIMIT 1`, [old]);
    if (rows[0]?.host_id === playerId) await dissolveParty(db, old);
    else await db.query(`DELETE FROM public.casino_sim_party_members WHERE party_id=$1 AND player_id=$2`, [old, playerId]);
  }
  for (let i = 0; i < 5; i++) {
    try {
      const code = partyCode();
      const { rows } = await db.query(
        `INSERT INTO public.casino_sim_parties (code, host_id, starting_chips, games) VALUES ($1,$2,$3,$4::jsonb) RETURNING id`,
        [code, playerId, settings.startingChips, JSON.stringify(settings.games)]
      );
      const id = rows[0].id;
      await db.query(`INSERT INTO public.casino_sim_party_members (party_id, player_id) VALUES ($1,$2)`, [id, playerId]);
      await db.query(`UPDATE public.casino_sim_players SET chips=$2 WHERE id=$1`, [playerId, settings.startingChips]);
      return id;
    } catch {}
  }
  throw new PartyError("Could not create a party code. Try again.", 500);
}

export async function joinParty(db: Db, playerId: string, code: string): Promise<string> {
  if (await playerIsGuest(db, playerId)) {
    throw new PartyError("Guests can only join through an invite from a Lunemo member.", 403);
  }
  const c = (code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  const { rows } = await db.query(`SELECT id FROM public.casino_sim_parties WHERE code=$1 LIMIT 1`, [c]);
  if (!rows[0]) throw new PartyError("No party uses that code. Check the letters with your friend.", 400);
  const target = rows[0].id as string;
  const old = await myPartyId(db, playerId);
  if (old === target) return target;
  if (old && old !== target) {
    const { rows: prior } = await db.query(`SELECT host_id FROM public.casino_sim_parties WHERE id=$1 LIMIT 1`, [old]);
    if (prior[0]?.host_id === playerId) await dissolveParty(db, old);
    else await db.query(`DELETE FROM public.casino_sim_party_members WHERE party_id=$1 AND player_id=$2`, [old, playerId]);
  }
  await db.query(
    `INSERT INTO public.casino_sim_party_members (party_id, player_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
    [target, playerId]
  );
  await db.query(
    `UPDATE public.casino_sim_players SET chips=(SELECT starting_chips FROM public.casino_sim_parties WHERE id=$1) WHERE id=$2`,
    [target, playerId]
  );
  return target;
}

/** Only the host may change the party's starting money and open games. */
export async function updatePartySettings(db: Db, playerId: string, rawSettings: any): Promise<PartySettings> {
  if (await playerIsGuest(db, playerId)) throw new PartyError("Sign in with Lunemo to change party settings.", 403);
  const partyId = await myPartyId(db, playerId);
  if (!partyId) throw new PartyError("Create or join a party first.", 400);
  const { rows } = await db.query(
    `SELECT host_id, starting_chips, games FROM public.casino_sim_parties WHERE id=$1 LIMIT 1`,
    [partyId]
  );
  if (!rows[0]) throw new PartyError("That party has ended.", 400);
  if (rows[0].host_id !== playerId) throw new PartyError("Only the party host can change party settings.", 403);
  const currentChips = Number(rows[0].starting_chips) || DEFAULT_STARTING_CHIPS;
  const storedGames = Array.isArray(rows[0].games) ? ALL_GAMES.filter((g) => rows[0].games.includes(g)) : [];
  const currentGames = storedGames.length ? storedGames : [...ALL_GAMES];
  const settings = parsePartySettings({
    startingChips: rawSettings?.startingChips === undefined ? currentChips : rawSettings.startingChips,
    games: rawSettings?.games === undefined ? currentGames : rawSettings.games
  });
  await db.query(
    `UPDATE public.casino_sim_parties SET starting_chips=$2, games=$3::jsonb WHERE id=$1`,
    [partyId, settings.startingChips, JSON.stringify(settings.games)]
  );
  if (currentChips !== settings.startingChips) {
    await db.query(
      `UPDATE public.casino_sim_players SET chips=$2
       WHERE id IN (SELECT player_id FROM public.casino_sim_party_members WHERE party_id=$1)`,
      [partyId, settings.startingChips]
    );
  }
  return settings;
}

/** A Lunemo member can leave. The host leaving dissolves the party for everyone. */
export async function leaveParty(db: Db, playerId: string): Promise<void> {
  const partyId = await myPartyId(db, playerId);
  if (!partyId) return;
  const { rows: p } = await db.query(`SELECT host_id FROM public.casino_sim_parties WHERE id=$1 LIMIT 1`, [partyId]);
  if (!p[0]) return;
  if (p[0].host_id === playerId) {
    await dissolveParty(db, partyId);
    return;
  }
  if (await playerIsGuest(db, playerId)) {
    await db.query(`DELETE FROM public.casino_sim_sessions WHERE player_id=$1`, [playerId]);
    await db.query(
      `DELETE FROM public.casino_sim_table_seats
       WHERE player_id=$1 AND table_id IN (SELECT id FROM public.casino_sim_tables WHERE party_id=$2)`,
      [playerId, partyId]
    );
  }
  await db.query(`DELETE FROM public.casino_sim_party_members WHERE party_id=$1 AND player_id=$2`, [partyId, playerId]);
}

export type GuestInvite = { code: string; expiresAt: string };

/** Only a Lunemo member in a party may create one active, single-use guest invite at a time. */
export async function createGuestInvite(db: Db, playerId: string): Promise<GuestInvite> {
  if (await playerIsGuest(db, playerId)) throw new PartyError("Sign in with Lunemo to create guest invites.", 403);
  const partyId = await myPartyId(db, playerId);
  if (!partyId) throw new PartyError("Create or join a party before inviting a guest.", 400);

  for (let attempt = 0; attempt < 5; attempt++) {
    await db.query(
      `UPDATE public.casino_sim_guest_invites SET revoked_at=now()
       WHERE party_id=$1 AND used_at IS NULL AND revoked_at IS NULL`,
      [partyId]
    );
    const code = randomCode(INVITE_ALPHABET, INVITE_LENGTH);
    try {
      const { rows } = await db.query(
        `INSERT INTO public.casino_sim_guest_invites (code, party_id, created_by, expires_at)
         VALUES ($1,$2,$3, now() + interval '${INVITE_HOURS} hours')
         RETURNING code, expires_at`,
        [code, partyId, playerId]
      );
      if (rows[0]) {
        return {
          code: formatInviteCode(rows[0].code || code),
          expiresAt: new Date(rows[0].expires_at).toISOString()
        };
      }
    } catch {}
  }
  throw new PartyError("Could not create a guest invite. Try again.", 500);
}

async function findInvite(db: Db, code: string): Promise<any | null> {
  const { rows } = await db.query(
    `SELECT i.id, i.party_id, i.code, i.used_at, i.revoked_at, i.expires_at, p.starting_chips,
            (p.id IS NOT NULL) AS party_exists
     FROM public.casino_sim_guest_invites i
     LEFT JOIN public.casino_sim_parties p ON p.id=i.party_id
     WHERE i.code=$1 LIMIT 1`,
    [code]
  );
  return rows[0] ?? null;
}

function inviteProblem(row: any | null): string | null {
  if (!row) return "That invite code is not valid. Check it with your host.";
  if (row.revoked_at) return "That invite code is no longer valid.";
  if (row.used_at) return "That invite code has already been used.";
  if (!row.party_exists) return "That party has ended. Ask your host for a new invite.";
  if (new Date(row.expires_at).getTime() <= Date.now()) return "That invite code has expired. Ask for a new one.";
  return null;
}

/** Redeem a single-use invite and start a guest-only session. No Lunemo account is used. */
export async function redeemGuestInvite(
  db: Db,
  rawCode: string,
  rawName: string
): Promise<{ token: string; player: any }> {
  const code = normalizeInviteCode(rawCode);
  if (code.length !== INVITE_LENGTH) throw new PartyError("Enter the 8-character invite code.", 400);
  const name = cleanGuestName(rawName);

  const before = await findInvite(db, code);
  const problem = inviteProblem(before);
  if (problem) throw new PartyError(problem, 400);

  const startingChips = Math.floor(Number(before.starting_chips)) || DEFAULT_STARTING_CHIPS;
  const { rows: made } = await db.query(
    `INSERT INTO public.casino_sim_players (lunemo_sub, username, display, avatar, is_guest, chips)
     VALUES ($1,$2,$3,NULL,true,$4) RETURNING *`,
    [`guest:${randomHex(16)}`, `guest_${randomHex(6)}`, name, startingChips]
  );
  const guest = made[0];
  if (!guest) throw new PartyError("Could not create a guest seat. Try again.", 500);

  try {
    // Claim the invite atomically, so two people cannot redeem the same code.
    const { rows: claimed } = await db.query(
      `UPDATE public.casino_sim_guest_invites i
       SET used_at=now(), used_by=$2
       WHERE i.id=$1 AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
         AND EXISTS (SELECT 1 FROM public.casino_sim_parties p WHERE p.id=i.party_id)
       RETURNING i.party_id, i.used_at`,
      [before.id, guest.id]
    );
    if (!claimed[0]) {
      await db.query(`DELETE FROM public.casino_sim_players WHERE id=$1`, [guest.id]);
      const after = await findInvite(db, code);
      throw new PartyError(inviteProblem(after) || "That invite code is no longer available. Ask for a new one.", 400);
    }

    await db.query(
      `INSERT INTO public.casino_sim_party_members (party_id, player_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [claimed[0].party_id, guest.id]
    );
    const token = randomHex(32);
    await db.query(
      `INSERT INTO public.casino_sim_sessions (token, player_id, guest_invite_id) VALUES ($1,$2,$3)`,
      [token, guest.id, before.id]
    );
    return { token, player: guest };
  } catch (err) {
    if (err instanceof PartyError) throw err;
    try {
      await db.query(`DELETE FROM public.casino_sim_players WHERE id=$1`, [guest.id]);
    } catch {}
    throw new PartyError("Could not join that party. The invite may have ended.", 400);
  }
}
