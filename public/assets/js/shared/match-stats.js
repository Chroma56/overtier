// ─────────────────────────────────────────────────────────────────────────────
// Match analysis: turns one MatchDetail (see worker/src/providers/henrikdev.js)
// into everything the match page shows. Pure functions, no network or DOM.
//
// Definitions (standard community meanings, computed only from real match events):
//  • ACS   = combat score ÷ rounds          • ADR = damage dealt ÷ rounds
//  • KAST  = % of rounds with a Kill, Assist, Survived, or Traded
//  • Trade = killing an enemy within 5 s of them killing your teammate
//  • FK/FD = first kill / first death of a round
//  • Clutch = last player alive on your team, vs ≥1 enemy, and your team wins the round
//  • DDΔ   = (damage dealt − damage received) ÷ rounds
//  • Buy type is an ESTIMATE from average loadout value (labelled as such in the UI).
// ─────────────────────────────────────────────────────────────────────────────

export const TRADE_WINDOW_MS = 5000;

export function buyType(avgLoadout, roundNo) {
  if (roundNo === 1 || roundNo === 13) return 'pistol';
  if (!Number.isFinite(avgLoadout)) return null;
  if (avgLoadout < 1500) return 'eco';
  if (avgLoadout < 3700) return 'half';
  return 'full';
}
export const BUY_LABEL = { pistol: 'Pistol', eco: 'Eco', half: 'Half buy', full: 'Full buy' };

/** Human wording for the API's round-end reason. Unknown values are shown as given. */
export function roundEnd(result) {
  const r = String(result ?? '');
  if (/elim/i.test(r)) return { key: 'elim', label: 'Elimination' };
  if (/detonat|explod/i.test(r)) return { key: 'boom', label: 'Spike detonated' };
  if (/defus/i.test(r)) return { key: 'defuse', label: 'Spike defused' };
  if (/time/i.test(r)) return { key: 'time', label: 'Time ran out' };
  if (/surrender/i.test(r)) return { key: 'ff', label: 'Surrender' };
  return { key: 'other', label: r || 'Round end' };
}

const isAttack = (role) => /^att/i.test(String(role ?? ''));

/**
 * @param {object} m           MatchDetail
 * @param {string|null} focus  puuid of the connected player (decides "your team")
 */
export function analyseMatch(m, focus = null) {
  const byPuuid = new Map(m.players.map((p) => [p.puuid, p]));
  const teamOf = (id) => byPuuid.get(id)?.team ?? null;
  const me = focus && byPuuid.get(focus) ? focus : null;
  const myTeam = me ? teamOf(me) : m.teams[0]?.id ?? null;
  const enemyTeam = m.teams.find((t) => t.id !== myTeam)?.id ?? null;
  const roundCount = m.rounds.length || Math.max(0, ...m.teams.map((t) => t.roundsWon + t.roundsLost));

  const acc = new Map(m.players.map((p) => [p.puuid, {
    fk: 0, fd: 0, trades: 0, kast: 0, multi: { 2: 0, 3: 0, 4: 0, 5: 0 }, clutches: [], plants: 0, defuses: 0,
  }]));
  const A = (id) => acc.get(id);
  const duels = new Map(); // "killer>victim" → count
  const killsByRound = new Map();
  for (const k of [...m.kills].sort((a, b) => a.round - b.round || a.timeMs - b.timeMs)) {
    if (!killsByRound.has(k.round)) killsByRound.set(k.round, []);
    killsByRound.get(k.round).push(k);
    if (k.killer && k.victim && teamOf(k.killer) !== teamOf(k.victim)) {
      const key = `${k.killer}>${k.victim}`;
      duels.set(key, (duels.get(key) ?? 0) + 1);
    }
  }

  const rounds = [];
  let myScore = 0, enemyScore = 0;
  const halves = { first: [0, 0], second: [0, 0], ot: [0, 0] };
  const sides = { attack: [0, 0], defence: [0, 0] }; // [won, played] for my team
  const teamMembers = (team) => m.players.filter((p) => p.team === team).map((p) => p.puuid);

  for (const r of m.rounds) {
    const ks = (killsByRound.get(r.n) ?? []).filter((k) => k.killer || k.victim);
    const enemyKills = ks.filter((k) => k.killer && teamOf(k.killer) !== teamOf(k.victim));

    // First blood
    const fb = enemyKills[0] ?? null;
    if (fb) { A(fb.killer) && A(fb.killer).fk++; A(fb.victim) && A(fb.victim).fd++; }

    // Multi-kills
    const perKiller = new Map();
    for (const k of enemyKills) perKiller.set(k.killer, (perKiller.get(k.killer) ?? 0) + 1);
    for (const [id, c] of perKiller) if (c >= 2 && A(id)) A(id).multi[Math.min(5, c)]++;

    // Trades
    const traded = new Set();
    const tradeKills = new Set();
    enemyKills.forEach((k, i) => {
      for (const k2 of enemyKills.slice(i + 1)) {
        if (k2.timeMs - k.timeMs > TRADE_WINDOW_MS) break;
        if (k2.victim === k.killer && teamOf(k2.killer) === teamOf(k.victim)) {
          traded.add(k.victim);
          if (!tradeKills.has(k2)) { tradeKills.add(k2); A(k2.killer) && A(k2.killer).trades++; }
          break;
        }
      }
    });

    // KAST (every player who was in the match this round)
    const present = r.players.length ? r.players.map((p) => p.puuid) : m.players.map((p) => p.puuid);
    for (const id of present) {
      const kast = ks.some((k) => k.killer === id) || ks.some((k) => k.assistants.includes(id))
        || !ks.some((k) => k.victim === id) || traded.has(id);
      if (kast && A(id)) A(id).kast++;
    }

    // Clutches: first moment a team is down to its last player while enemies remain.
    const alive = new Map(m.teams.map((t) => [t.id, new Set(teamMembers(t.id))]));
    const clutch = new Map(); // team → { puuid, vs }
    for (const k of ks) {
      alive.get(teamOf(k.victim))?.delete(k.victim);
      for (const [team, set] of alive) {
        const other = [...alive.entries()].find(([t]) => t !== team)?.[1];
        if (!clutch.has(team) && set.size === 1 && other && other.size >= 1) clutch.set(team, { puuid: [...set][0], vs: other.size });
      }
    }
    const won = clutch.get(r.winner);
    if (won && A(won.puuid)) A(won.puuid).clutches.push({ round: r.n, vs: won.vs });

    if (r.plant?.by && A(r.plant.by)) A(r.plant.by).plants++;
    if (r.defuse?.by && A(r.defuse.by)) A(r.defuse.by).defuses++;

    // Score, halves, sides (from my team's point of view)
    const iWon = r.winner === myTeam;
    if (iWon) myScore++; else enemyScore++;
    const half = r.n <= 12 ? 'first' : r.n <= 24 ? 'second' : 'ot';
    halves[half][iWon ? 0 : 1]++;
    let mySide = null;
    if (r.winnerRole) mySide = (iWon ? isAttack(r.winnerRole) : !isAttack(r.winnerRole)) ? 'attack' : 'defence';
    if (mySide) { sides[mySide][1]++; if (iWon) sides[mySide][0]++; }

    // Economy (team average loadout → estimated buy type)
    const econ = {};
    for (const t of m.teams) {
      const vals = r.players.filter((p) => teamOf(p.puuid) === t.id && Number.isFinite(p.loadout)).map((p) => p.loadout);
      const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
      const bank = r.players.filter((p) => teamOf(p.puuid) === t.id && Number.isFinite(p.remaining)).reduce((a, p) => a + p.remaining, 0);
      econ[t.id] = { avgLoadout: avg, buy: buyType(avg, r.n), bank };
    }

    rounds.push({
      n: r.n, winner: r.winner, iWon, end: roundEnd(r.result), mySide,
      plant: r.plant, defuse: r.defuse, firstBlood: fb ? { killer: fb.killer, victim: fb.victim } : null,
      kills: ks, econ, score: [myScore, enemyScore], clutch: won ?? null,
      players: r.players,
    });
  }

  // Per-player totals
  const players = m.players.map((p) => {
    const a = A(p.puuid);
    const s = p.stats;
    const n = roundCount || 1;
    const shots = s.headshots + s.bodyshots + s.legshots;
    return {
      ...p,
      isMe: p.puuid === me,
      acs: s.score / n,
      adr: s.damageDealt / n,
      kd: s.deaths ? s.kills / s.deaths : s.kills,
      plusMinus: s.kills - s.deaths,
      hs: shots ? (s.headshots / shots) * 100 : null,
      kast: roundCount ? (a.kast / roundCount) * 100 : null,
      ddDelta: (s.damageDealt - s.damageReceived) / n,
      fk: a.fk, fd: a.fd, trades: a.trades, multi: a.multi, mk: a.multi[3] + a.multi[4] + a.multi[5],
      clutches: a.clutches, plants: a.plants, defuses: a.defuses,
    };
  });

  const teamSummary = (team) => {
    const ps = players.filter((p) => p.team === team);
    const sum = (f) => ps.reduce((x, p) => x + f(p), 0);
    return {
      id: team,
      won: m.teams.find((t) => t.id === team)?.won ?? false,
      score: m.teams.find((t) => t.id === team)?.roundsWon ?? 0,
      kills: sum((p) => p.stats.kills),
      firstKills: sum((p) => p.fk),
      trades: sum((p) => p.trades),
      clutches: sum((p) => p.clutches.length),
      adr: ps.length ? sum((p) => p.adr) / ps.length : 0,
      acs: ps.length ? sum((p) => p.acs) / ps.length : 0,
      plants: sum((p) => p.plants),
      defuses: sum((p) => p.defuses),
      players: ps.sort((x, y) => y.acs - x.acs),
    };
  };

  // Win rate by buy type for my team
  const buyRecord = {};
  for (const r of rounds) {
    const b = r.econ[myTeam]?.buy;
    if (!b) continue;
    buyRecord[b] ??= [0, 0];
    buyRecord[b][1]++;
    if (r.iWon) buyRecord[b][0]++;
  }

  return {
    me, myTeam, enemyTeam, roundCount,
    mine: teamSummary(myTeam),
    enemy: teamSummary(enemyTeam),
    rounds, halves, sides, buyRecord,
    duel: (a, b) => duels.get(`${a}>${b}`) ?? 0,
    mvp: players.slice().sort((x, y) => y.acs - x.acs)[0]?.puuid ?? null,
  };
}
