// All auction rules live on the server, so no phone can cheat or drift out of sync.
import { RETAINED, POOL, PURSE } from './data.js';

export const MIN = 22, MAX = 25, OSMAX = 8;
export const TEAMS = Object.keys(PURSE);
const SECONDS = 10000, GAP = 3500;

const inc = (b) => (b < 100 ? 5 : b < 200 ? 10 : b < 500 ? 20 : 25);
const money = (l) => (l >= 100 ? `₹${(l / 100).toFixed(2)} Cr` : `₹${l} L`);
const overseas = (t) => t.squad.filter((p) => p.os).length;

export function bestXI(t) {
  const xi = [], sorted = [...t.squad].sort((a, b) => b.r - a.r);
  const add = (p) => { if (p && xi.length < 11 && !xi.includes(p) && !(p.os && xi.filter((x) => x.os).length >= 4)) xi.push(p); };
  const bowls = (p) => ['AR', 'PACE', 'SPIN'].includes(p.role);
  add(sorted.find((p) => p.role === 'WK'));
  for (const p of sorted) if (bowls(p) && xi.filter(bowls).length < 5) add(p);
  sorted.forEach(add);
  const short = (xi.some((p) => p.role === 'WK') ? 0 : 40) + Math.max(0, 5 - xi.filter(bowls).length) * 25;
  return { names: xi.map((p) => p.name), score: Math.max(0, xi.reduce((s, p) => s + p.r, 0) - short) };
}

export class Room {
  constructor(code, onChange) {
    this.code = code;
    this.onChange = onChange;
    this.members = new Map(); // token -> { name, team, online }
    this.host = null;
    this.phase = 'lobby'; // lobby | live | sold | done
    this.teams = TEAMS.map((c) => ({ code: c, purse: PURSE[c], squad: RETAINED[c].map((p) => ({ ...p })) }));
    this.queue = POOL.map((p) => ({ ...p }));
    this.unsold = [];
    this.i = 0;
    this.round = 1;
    this.log = [];
    this.paused = false;
    this.touched = Date.now();
    this.timer = null;
  }

  join(token, name, team) {
    let m = this.members.get(token);
    if (!m) {
      if (this.phase !== 'lobby') return 'Auction already started';
      if (!TEAMS.includes(team)) return 'Pick a team';
      if ([...this.members.values()].some((x) => x.team === team)) return `${team} is already taken`;
      m = { name: String(name || 'Player').trim().slice(0, 20) || 'Player', team };
      this.members.set(token, m);
      this.host ??= token;
    }
    m.online = true;
    return null;
  }

  leave(token) {
    const m = this.members.get(token);
    if (!m) return;
    m.online = false;
    if (token === this.host) {
      const next = [...this.members].find(([, x]) => x.online);
      if (next) this.host = next[0];
    }
  }

  humanTeam(code) { return [...this.members.values()].some((m) => m.team === code); }
  get player() { return this.queue[this.i]; }
  nextBid() { return this.bid ? this.bid + inc(this.bid) : this.player.base; }

  // keep enough money back to still reach the minimum squad
  canBid(t, amt) {
    const reserve = Math.max(0, MIN - t.squad.length - 1) * 30;
    return t.squad.length < MAX && !(this.player.os && overseas(t) >= OSMAX) && amt <= t.purse - reserve;
  }

  computerLimit(t) {
    const p = this.player;
    let v = p.real ? p.real * (0.55 + Math.random() * 0.7) * (t.code === p.rt ? 1.2 : 1)
      : Math.random() < 0.04 ? p.base * (1 + Math.random() * 0.4) : 0;
    if (t.squad.length < MIN && (this.round === 2 || (p.real && Math.random() < 0.5))) v = Math.max(v, p.base);
    return v;
  }

  start(token) {
    if (token !== this.host || this.phase !== 'lobby') return;
    this.timer = setInterval(() => this.tick(), 200);
    this.openLot();
  }

  openLot() {
    if (this.i >= this.queue.length) {
      if (this.round === 1 && this.unsold.length) {
        this.round = 2; this.queue = this.unsold; this.unsold = []; this.i = 0;
      } else return this.finish();
    }
    this.phase = 'live';
    this.bid = 0;
    this.lead = null;
    this.limits = Object.fromEntries(this.teams.map((t) => [t.code, this.computerLimit(t)]));
    this.resetClock();
    this.onChange();
  }

  resetClock() {
    this.left = SECONDS;
    this.cpuAt = this.left - (800 + Math.random() * 2000);
  }

  computers() {
    const amt = this.nextBid();
    return this.teams.filter((t) => !this.humanTeam(t.code) && t.code !== this.lead && this.limits[t.code] >= amt && this.canBid(t, amt));
  }

  place(code) {
    this.bid = this.nextBid();
    this.lead = code;
    this.resetClock();
  }

  // amount = the price the player saw, so a late tap never pays a higher price by surprise
  humanBid(token, amount) {
    const m = this.members.get(token);
    if (!m || this.phase !== 'live' || this.paused || m.team === this.lead) return;
    const t = this.teams.find((x) => x.code === m.team);
    if (amount !== this.nextBid() || !this.canBid(t, amount)) return;
    this.place(t.code);
    this.onChange();
  }

  tick() {
    if (this.paused) return;
    this.left -= 200;
    if (this.phase === 'sold') {
      if (this.left <= 0) { this.i++; this.openLot(); }
      return;
    }
    if (this.left <= this.cpuAt) {
      this.cpuAt = this.left - (700 + Math.random() * 1500);
      const c = this.computers();
      if (c.length) { this.place(c[Math.floor(Math.random() * c.length)].code); this.onChange(); }
    }
    if (this.left <= 0) { this.hammer(); this.onChange(); }
  }

  hammer() {
    const p = this.player;
    if (this.lead) {
      const t = this.teams.find((x) => x.code === this.lead);
      t.purse -= this.bid;
      t.squad.push({ ...p, paid: this.bid });
      this.log.unshift(`${p.name} → ${t.code} for ${money(this.bid)}`);
    } else {
      if (this.round === 1) this.unsold.push(p);
      this.log.unshift(`${p.name}: unsold`);
    }
    this.log.length = Math.min(this.log.length, 30);
    this.phase = 'sold';
    this.left = GAP;
  }

  togglePause(token) {
    if (token !== this.host || this.phase === 'lobby' || this.phase === 'done') return;
    this.paused = !this.paused;
    this.onChange();
  }

  // computers bid for everyone until the end
  autoFinish(token) {
    if (token !== this.host || this.phase === 'lobby' || this.phase === 'done') return;
    const humans = this.humanTeam;
    this.humanTeam = () => false;
    const quiet = this.onChange;
    this.onChange = () => {};
    this.paused = false;
    while (this.phase !== 'done') {
      if (this.phase === 'live') {
        for (const t of this.teams) if (this.humanIs(t.code)) this.limits[t.code] = this.computerLimit(t);
        let c, n = 0;
        while ((c = this.computers()).length && n++ < 500) this.place(c[Math.floor(Math.random() * c.length)].code);
        this.hammer();
      }
      this.i++;
      this.openLot();
    }
    this.humanTeam = humans;
    this.onChange = quiet;
    this.onChange();
  }

  humanIs(code) { return [...this.members.values()].some((m) => m.team === code); }

  finish() {
    clearInterval(this.timer);
    this.phase = 'done';
    // short squads are topped up from leftover players at base price
    const taken = new Set(this.teams.flatMap((t) => t.squad.map((p) => p.name)));
    const pool = POOL.filter((p) => !taken.has(p.name)).sort((a, b) => b.r - a.r);
    let moved = true;
    while (moved) {
      moved = false;
      for (const t of this.teams) {
        if (t.squad.length >= MIN) continue;
        const k = pool.findIndex((p) => p.base <= t.purse && !(p.os && overseas(t) >= OSMAX));
        if (k >= 0) { const [p] = pool.splice(k, 1); t.purse -= p.base; t.squad.push({ ...p, paid: p.base }); moved = true; }
      }
    }
    this.onChange();
  }

  close() { clearInterval(this.timer); }

  view(token) {
    const me = this.members.get(token);
    const live = this.phase === 'live' || this.phase === 'sold';
    const mine = me && this.teams.find((t) => t.code === me.team);
    return {
      code: this.code,
      phase: this.phase,
      paused: this.paused,
      isHost: token === this.host,
      me: me ? { name: me.name, team: me.team } : null,
      members: [...this.members.values()].map((m) => ({ name: m.name, team: m.team, online: m.online })),
      teams: this.teams.map((t) => ({ code: t.code, purse: t.purse, squad: t.squad, overseas: overseas(t), xi: bestXI(t) })),
      lot: live ? {
        number: this.i + 1, total: this.queue.length, round: this.round, player: this.player,
        bid: this.bid, lead: this.lead, next: this.nextBid(), left: this.left,
        canBid: !!mine && this.phase === 'live' && me.team !== this.lead && this.canBid(mine, this.nextBid()),
      } : null,
      log: this.log,
    };
  }
}
