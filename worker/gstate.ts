import type { Db } from "./pgdb.js";
import { ALL_GAMES, DEFAULT_STARTING_CHIPS, formatInviteCode, myPartyId } from "./parties.js";

function memberRow(r: any) {
  return { id: r.id, name: r.display || r.username, sub: r.lunemo_sub, picture: r.avatar, chips: r.chips, isGuest: !!r.is_guest };
}

export async function buildState(db: Db, me: any): Promise<any> {
  const { rows: fresh } = await db.query(`SELECT * FROM public.casino_sim_players WHERE id=$1`, [me.id]);
  const player = fresh[0] ?? me;
  const partyId = await myPartyId(db, me.id);
  let party: any = null;
  let members: any[] = [];
  if (partyId) {
    const { rows: p } = await db.query(`SELECT * FROM public.casino_sim_parties WHERE id=$1`, [partyId]);
    const { rows: m } = await db.query(
      `SELECT p.* FROM public.casino_sim_party_members m JOIN public.casino_sim_players p ON p.id=m.player_id WHERE m.party_id=$1 ORDER BY m.joined_at`,
      [partyId]
    );
    members = m.map(memberRow);
    if (p[0]) {
      const storedGames = Array.isArray(p[0].games) ? p[0].games : [];
      const games = ALL_GAMES.filter((g) => storedGames.includes(g));
      party = {
        id: p[0].id,
        code: p[0].code,
        hostId: p[0].host_id,
        startingChips: Number(p[0].starting_chips) || DEFAULT_STARTING_CHIPS,
        games: games.length ? games : [...ALL_GAMES],
        members,
        guestInvite: null
      };
      if (!player.is_guest) {
        const { rows: inv } = await db.query(
          `SELECT code, expires_at FROM public.casino_sim_guest_invites
           WHERE party_id=$1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()
           ORDER BY created_at DESC LIMIT 1`,
          [partyId]
        );
        if (inv[0]) {
          party.guestInvite = {
            code: formatInviteCode(inv[0].code),
            expiresAt: new Date(inv[0].expires_at).toISOString()
          };
        }
      }
    }
  }
  // tables visible: party tables + my solo tables (recent 12); closed games stay out
  const { rows: tableRows } = partyId
    ? await db.query(`SELECT * FROM public.casino_sim_tables WHERE party_id=$1 ORDER BY updated_at DESC LIMIT 12`, [partyId])
    : await db.query(
        `SELECT t.* FROM public.casino_sim_tables t JOIN public.casino_sim_table_seats s ON s.table_id=t.id WHERE s.player_id=$1 ORDER BY t.updated_at DESC LIMIT 12`,
        [me.id]
      );
  const tables = party?.games ? tableRows.filter((t: any) => party.games.includes(t.game)) : tableRows;
  const out: any[] = [];
  for (const t of tables) {
    const { rows: seats } = await db.query(
      `SELECT s.seat, p.* FROM public.casino_sim_table_seats s LEFT JOIN public.casino_sim_players p ON p.id=s.player_id WHERE s.table_id=$1 ORDER BY s.seat`,
      [t.id]
    );
    const { rows: bets } = await db.query(
      `SELECT b.*, p.display AS pname FROM public.casino_sim_bets b JOIN public.casino_sim_players p ON p.id=b.player_id WHERE b.table_id=$1 AND b.round=$2 ORDER BY b.created_at`,
      [t.id, t.round]
    );
    const rawState = t.state || {};
    const pending = t.game === "roulette" ? rawState.pending : null;
    const state = pending
      ? {
          ...rawState,
          pending: {
            ...pending,
            remainingMs: Math.max(0, Number(pending.startedAt || 0) + Number(pending.durationMs || 0) - Date.now())
          }
        }
      : rawState;
    out.push({
      id: t.id,
      game: t.game,
      partyId: t.party_id,
      seats: seats.map((s: any) => ({
        seat: s.seat,
        player: s.id ? { id: s.id, name: s.display, sub: s.lunemo_sub, picture: s.avatar, chips: s.chips, isGuest: !!s.is_guest } : null
      })),
      round: t.round,
      state,
      bets: bets.map((b: any) => ({ id: b.id, playerId: b.player_id, playerName: b.pname, kind: b.kind, amount: b.amount, payload: b.payload })),
      members
    });
  }
  const { rows: ledger } = await db.query(
    `SELECT id, game, delta, note, created_at AS created FROM public.casino_sim_ledger WHERE player_id=$1 ORDER BY created_at DESC LIMIT 12`,
    [me.id]
  );
  return {
    me: { id: player.id, name: player.display, sub: player.lunemo_sub, picture: player.avatar, chips: player.chips, isGuest: !!player.is_guest },
    party,
    tables: out,
    ledger
  };
}
