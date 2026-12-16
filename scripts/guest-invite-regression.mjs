import assert from "node:assert/strict";
import { register } from "node:module";

register("./ts-js-loader.mjs", import.meta.url);
const {
  createGuestInvite,
  createParty,
  formatInviteCode,
  joinParty,
  leaveParty,
  redeemGuestInvite,
  updatePartySettings
} = await import("../worker/parties.ts");
const { openTable } = await import("../worker/gtables.ts");

function createDb() {
  const players = new Map();
  const parties = new Map();
  const members = [];
  const invites = new Map();
  const sessions = new Map();
  const tables = new Map();
  const seats = [];
  let seq = 0;
  const next = (prefix) => `${prefix}_${++seq}`;

  function addLunemo(id, name) {
    const row = {
      id,
      lunemo_sub: `lunemo:${id}`,
      username: id,
      display: name,
      avatar: null,
      chips: 10000,
      is_guest: false
    };
    players.set(id, row);
    return row;
  }

  function addMember(partyId, playerId) {
    if (!members.some((m) => m.party_id === partyId && m.player_id === playerId)) {
      members.push({ party_id: partyId, player_id: playerId, joined_at: new Date() });
    }
  }

  function removeMember(partyId, playerId) {
    for (let i = members.length - 1; i >= 0; i--) {
      const m = members[i];
      if (m.party_id === partyId && (!playerId || m.player_id === playerId)) members.splice(i, 1);
    }
  }

  function partyExists(id) {
    return parties.has(id);
  }

  function findInviteByCode(code) {
    return [...invites.values()].find((i) => i.code === code) ?? null;
  }

  const db = {
    players,
    parties,
    members,
    invites,
    sessions,
    tables,
    seats,
    addLunemo,
    addMember,
    addTableForParty(partyId, id = next("table")) {
      tables.set(id, { id, party_id: partyId });
      return id;
    },
    async query(raw, params = []) {
      const q = raw.replace(/\s+/g, " ").trim();

      if (q.startsWith("SELECT is_guest FROM public.casino_sim_players WHERE id=$1")) {
        const row = players.get(params[0]);
        return { rows: row ? [{ is_guest: row.is_guest }] : [] };
      }
      if (q.startsWith("INSERT INTO public.casino_sim_players")) {
        const [lunemo_sub, username, display, chips] = params;
        if ([...players.values()].some((p) => p.lunemo_sub === lunemo_sub || p.username === username)) {
          throw new Error("duplicate player");
        }
        const row = {
          id: next("player"),
          lunemo_sub,
          username,
          display,
          avatar: null,
          chips: chips ?? 10000,
          is_guest: true,
          created_at: new Date()
        };
        players.set(row.id, row);
        return { rows: [{ ...row }] };
      }
      if (q.startsWith("DELETE FROM public.casino_sim_players WHERE id=$1")) {
        const id = params[0];
        players.delete(id);
        for (let i = members.length - 1; i >= 0; i--) if (members[i].player_id === id) members.splice(i, 1);
        for (const [token, session] of sessions) if (session.player_id === id) sessions.delete(token);
        for (const inv of invites.values()) if (inv.used_by === id) inv.used_by = null;
        return { rows: [] };
      }

      if (q.startsWith("SELECT party_id FROM public.casino_sim_party_members WHERE player_id=$1")) {
        const m = members.find((x) => x.player_id === params[0]);
        return { rows: m ? [{ party_id: m.party_id }] : [] };
      }
      if (q.startsWith("INSERT INTO public.casino_sim_parties")) {
        const [code, host_id, starting_chips, games] = params;
        if ([...parties.values()].some((p) => p.code === code)) throw new Error("duplicate code");
        const row = {
          id: next("party"),
          code,
          host_id,
          starting_chips: starting_chips ?? 10000,
          games: games ? JSON.parse(games) : ["slots", "roulette", "craps", "blackjack", "poker", "baccarat", "videopoker", "keno"],
          created_at: new Date()
        };
        parties.set(row.id, row);
        return { rows: [{ id: row.id }] };
      }
      if (q.startsWith("SELECT host_id, starting_chips, games FROM public.casino_sim_parties WHERE id=$1")) {
        const p = parties.get(params[0]);
        return { rows: p ? [{ host_id: p.host_id, starting_chips: p.starting_chips, games: p.games }] : [] };
      }
      if (q.startsWith("SELECT games FROM public.casino_sim_parties WHERE id=$1")) {
        const p = parties.get(params[0]);
        return { rows: p ? [{ games: p.games }] : [] };
      }
      if (q.startsWith("UPDATE public.casino_sim_parties SET starting_chips=$2, games=$3::jsonb WHERE id=$1")) {
        const p = parties.get(params[0]);
        if (p) {
          p.starting_chips = params[1];
          p.games = JSON.parse(params[2]);
        }
        return { rows: [] };
      }
      if (q.startsWith("UPDATE public.casino_sim_players SET chips=$2 WHERE id=$1")) {
        const p = players.get(params[0]);
        if (p) p.chips = params[1];
        return { rows: [] };
      }
      if (q.startsWith("UPDATE public.casino_sim_players SET chips=(SELECT starting_chips FROM public.casino_sim_parties WHERE id=$1) WHERE id=$2")) {
        const party = parties.get(params[0]);
        const p = players.get(params[1]);
        if (p && party) p.chips = party.starting_chips;
        return { rows: [] };
      }
      if (q.startsWith("UPDATE public.casino_sim_players SET chips=$2 WHERE id IN (SELECT player_id FROM public.casino_sim_party_members WHERE party_id=$1)")) {
        for (const m of members) {
          if (m.party_id === params[0]) {
            const p = players.get(m.player_id);
            if (p) p.chips = params[1];
          }
        }
        return { rows: [] };
      }
      if (q.startsWith("SELECT id FROM public.casino_sim_parties WHERE code=$1")) {
        const p = [...parties.values()].find((x) => x.code === params[0]);
        return { rows: p ? [{ id: p.id }] : [] };
      }
      if (q.startsWith("SELECT host_id FROM public.casino_sim_parties WHERE id=$1")) {
        const p = parties.get(params[0]);
        return { rows: p ? [{ host_id: p.host_id }] : [] };
      }
      if (q.startsWith("DELETE FROM public.casino_sim_parties WHERE id=$1")) {
        parties.delete(params[0]);
        return { rows: [] };
      }

      if (q.startsWith("INSERT INTO public.casino_sim_party_members")) {
        addMember(params[0], params[1]);
        return { rows: [] };
      }
      if (q.startsWith("DELETE FROM public.casino_sim_party_members WHERE party_id=$1 AND player_id=$2")) {
        removeMember(params[0], params[1]);
        return { rows: [] };
      }
      if (q.startsWith("DELETE FROM public.casino_sim_party_members WHERE party_id=$1")) {
        removeMember(params[0]);
        return { rows: [] };
      }

      if (q.startsWith("UPDATE public.casino_sim_guest_invites SET revoked_at=now()")) {
        for (const inv of invites.values()) {
          if (inv.party_id === params[0] && !inv.used_at && !inv.revoked_at) inv.revoked_at = new Date();
        }
        return { rows: [] };
      }
      if (q.startsWith("INSERT INTO public.casino_sim_guest_invites")) {
        const [code, party_id, created_by] = params;
        if (findInviteByCode(code)) throw new Error("duplicate invite code");
        if ([...invites.values()].some((i) => i.party_id === party_id && !i.used_at && !i.revoked_at)) {
          throw new Error("party already has an active invite");
        }
        const row = {
          id: next("invite"),
          code,
          party_id,
          created_by,
          created_at: new Date(),
          expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000),
          used_at: null,
          used_by: null,
          revoked_at: null
        };
        invites.set(row.id, row);
        return { rows: [{ code: row.code, expires_at: row.expires_at }] };
      }
      if (q.startsWith("SELECT i.id, i.party_id, i.code, i.used_at, i.revoked_at, i.expires_at")) {
        const inv = findInviteByCode(params[0]);
        return {
          rows: inv
            ? [{ ...inv, starting_chips: parties.get(inv.party_id)?.starting_chips ?? 10000, party_exists: partyExists(inv.party_id) }]
            : []
        };
      }
      if (q.startsWith("UPDATE public.casino_sim_guest_invites i SET used_at=now(), used_by=$2")) {
        const inv = invites.get(params[0]);
        const ok =
          inv &&
          !inv.used_at &&
          !inv.revoked_at &&
          inv.expires_at.getTime() > Date.now() &&
          partyExists(inv.party_id);
        if (!ok) return { rows: [] };
        inv.used_at = new Date();
        inv.used_by = params[1];
        return { rows: [{ party_id: inv.party_id, used_at: inv.used_at }] };
      }
      if (q.startsWith("DELETE FROM public.casino_sim_guest_invites WHERE party_id=$1")) {
        for (const [id, inv] of invites) if (inv.party_id === params[0]) invites.delete(id);
        return { rows: [] };
      }

      if (q.startsWith("INSERT INTO public.casino_sim_sessions")) {
        const [token, player_id, guest_invite_id] = params;
        if (sessions.has(token)) throw new Error("duplicate session token");
        if (guest_invite_id && !invites.has(guest_invite_id)) throw new Error("guest invite missing");
        sessions.set(token, { token, player_id, guest_invite_id, expires_at: new Date(Date.now() + 86400000) });
        return { rows: [] };
      }
      if (q.startsWith("DELETE FROM public.casino_sim_sessions WHERE player_id=$1")) {
        for (const [token, session] of sessions) if (session.player_id === params[0]) sessions.delete(token);
        return { rows: [] };
      }
      if (q.startsWith("DELETE FROM public.casino_sim_sessions WHERE guest_invite_id IN")) {
        const partyId = params[0];
        const inviteIds = new Set([...invites.values()].filter((i) => i.party_id === partyId).map((i) => i.id));
        const guestIds = new Set(
          members
            .filter((m) => m.party_id === partyId && players.get(m.player_id)?.is_guest)
            .map((m) => m.player_id)
        );
        for (const [token, session] of sessions) {
          if (inviteIds.has(session.guest_invite_id) || guestIds.has(session.player_id)) sessions.delete(token);
        }
        return { rows: [] };
      }

      if (q.startsWith("DELETE FROM public.casino_sim_table_seats WHERE player_id IN")) {
        const partyId = params[0];
        const memberIds = new Set(members.filter((m) => m.party_id === partyId).map((m) => m.player_id));
        const tableIds = new Set([...tables.values()].filter((t) => t.party_id === partyId).map((t) => t.id));
        for (let i = seats.length - 1; i >= 0; i--) {
          if (memberIds.has(seats[i].player_id) && tableIds.has(seats[i].table_id)) seats.splice(i, 1);
        }
        return { rows: [] };
      }
      if (q.startsWith("DELETE FROM public.casino_sim_table_seats WHERE player_id=$1")) {
        const [playerId, partyId] = params;
        const tableIds = new Set([...tables.values()].filter((t) => t.party_id === partyId).map((t) => t.id));
        for (let i = seats.length - 1; i >= 0; i--) {
          if (seats[i].player_id === playerId && tableIds.has(seats[i].table_id)) seats.splice(i, 1);
        }
        return { rows: [] };
      }

      if (q.startsWith("SELECT * FROM public.casino_sim_tables WHERE party_id=$1 AND game=$2 ORDER BY id LIMIT 1")) {
        const row = [...tables.values()].find((t) => t.party_id === params[0] && t.game === params[1]);
        return { rows: row ? [row] : [] };
      }
      if (q.startsWith("INSERT INTO public.casino_sim_tables (party_id, game, seats, state) VALUES")) {
        const [party_id, game, seatsCount, state] = params;
        const row = { id: next("table"), party_id, game, seats: seatsCount, state: JSON.parse(state), round: 1 };
        tables.set(row.id, row);
        return { rows: [{ id: row.id }] };
      }
      if (q.startsWith("INSERT INTO public.casino_sim_table_seats (table_id, seat, player_id) VALUES ($1,$2,NULL)")) {
        const [table_id, seat] = params;
        if (!seats.some((s) => s.table_id === table_id && s.seat === seat)) {
          seats.push({ table_id, seat, player_id: null });
        }
        return { rows: [] };
      }
      if (q.startsWith("SELECT seat FROM public.casino_sim_table_seats WHERE table_id=$1 AND player_id=$2")) {
        return { rows: seats.filter((s) => s.table_id === params[0] && s.player_id === params[1]).map((s) => ({ seat: s.seat })) };
      }
      if (q.startsWith("SELECT seat, player_id FROM public.casino_sim_table_seats WHERE table_id=$1 ORDER BY seat")) {
        return {
          rows: seats
            .filter((s) => s.table_id === params[0])
            .sort((a, b) => a.seat - b.seat)
            .map((s) => ({ seat: s.seat, player_id: s.player_id }))
        };
      }
      if (q.startsWith("SELECT * FROM public.casino_sim_tables WHERE id=$1")) {
        const row = tables.get(params[0]);
        return { rows: row ? [row] : [] };
      }
      if (q.startsWith("UPDATE public.casino_sim_table_seats SET player_id=NULL WHERE player_id=$1")) {
        for (const s of seats) if (s.player_id === params[0]) s.player_id = null;
        return { rows: [] };
      }
      if (q.startsWith("SELECT player_id FROM public.casino_sim_table_seats WHERE table_id=$1 AND seat=$2")) {
        const s = seats.find((x) => x.table_id === params[0] && x.seat === params[1]);
        return { rows: s ? [{ player_id: s.player_id }] : [] };
      }
      if (q.startsWith("UPDATE public.casino_sim_table_seats SET player_id=$1 WHERE table_id=$2 AND seat=$3")) {
        const s = seats.find((x) => x.table_id === params[1] && x.seat === params[2]);
        if (s) s.player_id = params[0];
        return { rows: [] };
      }
      if (q.startsWith("UPDATE public.casino_sim_tables SET updated_at=now() WHERE id=$1")) {
        return { rows: [] };
      }

      throw new Error(`Unsupported guest-invite fake query: ${q}`);
    }
  };
  return db;
}

// A Lunemo party member can create one active code; a guest redeems it once and gets a seat + session.
{
  const db = createDb();
  db.addLunemo("alice", "Alice");
  const partyId = await createParty(db, "alice");
  const invite = await createGuestInvite(db, "alice");
  assert.match(invite.code, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.ok(new Date(invite.expiresAt).getTime() > Date.now() + 23 * 60 * 60 * 1000);

  const guest = await redeemGuestInvite(db, invite.code.toLowerCase(), "  Guest <One>  ");
  assert.equal(guest.player.is_guest, true);
  assert.equal(guest.player.display, "Guest One");
  assert.equal(guest.token.length, 64);
  assert.ok(db.members.some((m) => m.party_id === partyId && m.player_id === guest.player.id));
  const session = db.sessions.get(guest.token);
  assert.ok(session);
  assert.equal(session.guest_invite_id, db.invites.values().next().value.id);

  await assert.rejects(redeemGuestInvite(db, invite.code, "Second Guest"), /already been used/i);
  await assert.rejects(redeemGuestInvite(db, "NOPE-NOPE", "Someone"), /not valid/i);
  await assert.rejects(redeemGuestInvite(db, invite.code, "x"), /name/i);
}

// Guests cannot create parties, join by party code, or generate invites. Only one code stays active.
{
  const db = createDb();
  db.addLunemo("alice", "Alice");
  await createParty(db, "alice");
  const first = await createGuestInvite(db, "alice");
  const guest = await redeemGuestInvite(db, first.code, "Guest One");
  await assert.rejects(createParty(db, guest.player.id), /Lunemo/i);
  await assert.rejects(joinParty(db, guest.player.id, "ABCDEF"), /Guests/i);
  await assert.rejects(createGuestInvite(db, guest.player.id), /Lunemo/i);

  db.addLunemo("bob", "Bob");
  await assert.rejects(createGuestInvite(db, "bob"), /party/i);

  const second = await createGuestInvite(db, "alice");
  await assert.rejects(redeemGuestInvite(db, first.code, "Too Late"), /already been used/i);

  const third = await createGuestInvite(db, "alice");
  await assert.rejects(redeemGuestInvite(db, second.code, "Revoked"), /no longer valid/i);
  const active = [...db.invites.values()].filter((i) => !i.used_at && !i.revoked_at);
  assert.equal(active.length, 1);
  assert.equal(formatInviteCode(third.code), third.code);

  active[0].expires_at = new Date(Date.now() - 1000);
  await assert.rejects(redeemGuestInvite(db, third.code, "Late Guest"), /expired/i);
}

// The host ending the party removes guests, their sessions, seats, and every invite for good.
{
  const db = createDb();
  db.addLunemo("alice", "Alice");
  db.addLunemo("bob", "Bob");
  const partyId = await createParty(db, "alice");
  await joinParty(db, "bob", db.parties.get(partyId).code);
  const invite = await createGuestInvite(db, "bob");
  const guest = await redeemGuestInvite(db, invite.code, "Guest One");
  const tableId = db.addTableForParty(partyId);
  db.seats.push({ table_id: tableId, player_id: guest.player.id });

  await leaveParty(db, "bob");
  assert.ok(db.parties.has(partyId));
  assert.ok(db.sessions.has(guest.token));
  assert.ok(!db.members.some((m) => m.player_id === "bob"));

  await leaveParty(db, "alice");
  assert.equal(db.parties.size, 0);
  assert.equal(db.members.length, 0);
  assert.equal(db.invites.size, 0);
  assert.equal(db.seats.length, 0);
  assert.ok(!db.sessions.has(guest.token));
  await assert.rejects(redeemGuestInvite(db, invite.code, "Come Back"), /not valid/i);
}

// A guest leaving loses their own session and seat; a host creating a new party dissolves the old one.
{
  const db = createDb();
  db.addLunemo("alice", "Alice");
  const oldParty = await createParty(db, "alice");
  const invite = await createGuestInvite(db, "alice");
  const guest = await redeemGuestInvite(db, invite.code, "Guest One");
  const tableId = db.addTableForParty(oldParty);
  db.seats.push({ table_id: tableId, player_id: guest.player.id });
  await leaveParty(db, guest.player.id);
  assert.ok(!db.sessions.has(guest.token));
  assert.equal(db.seats.length, 0);
  assert.ok(db.parties.has(oldParty));

  const invite2 = await createGuestInvite(db, "alice");
  const guest2 = await redeemGuestInvite(db, invite2.code, "Guest Two");
  await createParty(db, "alice");
  assert.equal(db.parties.has(oldParty), false);
  assert.ok(!db.sessions.has(guest2.token));
  assert.equal(db.invites.size, 0);
}

// Host rules: the host sets starting money and open games; members and guests follow them.
{
  const db = createDb();
  db.addLunemo("alice", "Alice");
  db.addLunemo("bob", "Bob");
  const partyId = await createParty(db, "alice");
  assert.equal(db.players.get("alice").chips, 10000);
  assert.deepEqual(db.parties.get(partyId).games, [
    "slots",
    "roulette",
    "craps",
    "blackjack",
    "poker",
    "baccarat",
    "videopoker",
    "keno"
  ]);

  const earlyInvite = await createGuestInvite(db, "alice");
  const earlyGuest = await redeemGuestInvite(db, earlyInvite.code, "Guest Early");
  await assert.rejects(updatePartySettings(db, "bob", { startingChips: 5000, games: ["roulette"] }), /party/i);
  await assert.rejects(
    updatePartySettings(db, earlyGuest.player.id, { startingChips: 5000, games: ["roulette"] }),
    /Lunemo/i
  );
  await assert.rejects(updatePartySettings(db, "alice", { startingChips: 50, games: ["roulette"] }), /Starting money/i);
  await assert.rejects(updatePartySettings(db, "alice", { startingChips: 5000, games: [] }), /at least one game/i);

  const saved = await updatePartySettings(db, "alice", { startingChips: 2500, games: ["roulette", "poker", "nope"] });
  assert.deepEqual(saved, { startingChips: 2500, games: ["roulette", "poker"] });
  assert.equal(db.players.get("alice").chips, 2500);
  assert.equal(db.players.get(earlyGuest.player.id).chips, 2500);

  await joinParty(db, "bob", db.parties.get(partyId).code);
  assert.equal(db.players.get("bob").chips, 2500);
  await assert.rejects(updatePartySettings(db, "bob", { startingChips: 1000, games: ["roulette"] }), /host/i);

  const lateInvite = await createGuestInvite(db, "alice");
  const lateGuest = await redeemGuestInvite(db, lateInvite.code, "Guest Late");
  assert.equal(lateGuest.player.chips, 2500);
  await assert.rejects(openTable(db, "alice", "slots"), /not open in this party/i);
  await assert.rejects(openTable(db, lateGuest.player.id, "blackjack"), /not open in this party/i);
  const tableId = await openTable(db, "alice", "roulette");
  assert.ok(tableId);

  const back = await updatePartySettings(db, "alice", { startingChips: 7500, games: ["poker"] });
  assert.deepEqual(back, { startingChips: 7500, games: ["poker"] });
  assert.equal(db.players.get("alice").chips, 7500);
  assert.equal(db.players.get("bob").chips, 7500);
  assert.equal(db.players.get(lateGuest.player.id).chips, 7500);
  await assert.rejects(openTable(db, "bob", "roulette"), /not open in this party/i);
}

console.log("guest invite regression passed");
