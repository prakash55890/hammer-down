import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';

const socket = io();
const TEAMS = { CSK: '#f5c518', MI: '#2f7de1', RCB: '#e23b3b', KKR: '#8b5cf6', SRH: '#ff8a1f', RR: '#ec4899', DC: '#38bdf8', PBKS: '#f87171', GT: '#94a3b8', LSG: '#2dd4bf' };
const ROLE = { BAT: 'Batter', WK: 'Keeper', AR: 'All-rounder', PACE: 'Pacer', SPIN: 'Spinner' };
const money = (l) => (l >= 100 ? `₹${(l / 100).toFixed(2)} Cr` : `₹${l} L`);

// one id per tab, kept across reloads so you get your team back
let token = sessionStorage.getItem('token');
if (!token) {
  token = Math.random().toString(36).slice(2) + Date.now().toString(36);
  sessionStorage.setItem('token', token);
}
const roomInLink = () => new URLSearchParams(location.search).get('room')?.toUpperCase() ?? '';

export default function App() {
  const [room, setRoom] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const rejoin = () => {
      const code = roomInLink();
      if (code && sessionStorage.getItem('joined') === code)
        socket.emit('join', { code, token }, (r) => r.error && (setRoom(null), setError(r.error)));
    };
    socket.on('state', setRoom);
    socket.on('connect', rejoin);
    if (socket.connected) rejoin();
    return () => { socket.off('state', setRoom); socket.off('connect', rejoin); };
  }, []);

  const entered = (r) => {
    if (r.error) return setError(r.error);
    sessionStorage.setItem('joined', r.code);
    history.replaceState(null, '', `?room=${r.code}`);
    setError('');
  };

  return (
    <main>
      <h1>HAMMER DOWN</h1>
      {error && <p className="error">{error}</p>}
      {!room ? <Home entered={entered} /> : room.phase === 'lobby' ? <Lobby room={room} /> : <Auction room={room} />}
    </main>
  );
}

function Home({ entered }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState(roomInLink);
  const [team, setTeam] = useState('');
  const [taken, setTaken] = useState([]);
  useEffect(() => {
    if (code.length === 6) socket.emit('peek', code, setTaken);
    else setTaken([]);
  }, [code]);
  const ready = name.trim() && team && !taken.includes(team);
  return (
    <section className="card">
      <label>Your name<input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} /></label>
      <p>Pick your team</p>
      <div className="grid">
        {Object.entries(TEAMS).map(([t, c]) => (
          <button key={t} style={{ borderColor: c }} className={team === t ? 'on' : ''} disabled={taken.includes(t)} onClick={() => setTeam(t)}>{t}</button>
        ))}
      </div>
      <button className="go" disabled={!ready} onClick={() => socket.emit('create', { token, name, team }, entered)}>Create room</button>
      <label>Or join with a code<input value={code} maxLength={6} onChange={(e) => setCode(e.target.value.toUpperCase())} /></label>
      <button disabled={!ready || code.length !== 6} onClick={() => socket.emit('join', { code, token, name, team }, entered)}>Join room</button>
    </section>
  );
}

function Lobby({ room }) {
  const [copied, setCopied] = useState(false);
  const link = `${location.origin}?room=${room.code}`;
  return (
    <section className="card">
      <p>Room code</p>
      <div className="big">{room.code}</div>
      <button onClick={() => navigator.clipboard?.writeText(link).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy invite link'}</button>
      <p className="mute">{link}</p>
      <ul>
        {room.members.map((m) => (
          <li key={m.team}><b style={{ color: TEAMS[m.team] }}>{m.team}</b> {m.name}{m.online ? '' : ' (away)'}</li>
        ))}
      </ul>
      <p className="mute">The computer runs every team nobody picks. Squads: 22 to 25, at most 8 overseas.</p>
      {room.isHost ? <button className="go" onClick={() => socket.emit('start')}>Start auction</button> : <p>Waiting for the host to start…</p>}
    </section>
  );
}

function Auction({ room }) {
  const [view, setView] = useState(room.me.team);
  const { lot, phase } = room;
  const shown = room.teams.find((t) => t.code === view);
  const owner = Object.fromEntries(room.members.map((m) => [m.team, m.name]));
  const rows = phase === 'done' ? [...room.teams].sort((a, b) => b.xi.score - a.xi.score || b.purse - a.purse) : room.teams;
  const mine = room.teams.find((t) => t.code === room.me.team);
  return (
    <>
      {phase === 'done' ? (
        <section className="card"><h2>{rows[0].code} WIN THE AUCTION</h2><p>Best XI score {rows[0].xi.score}</p><a href="/">New room</a></section>
      ) : (
        <Lot room={room} lot={lot} mine={mine} />
      )}
      <section className="card scroll">
        <table>
          <thead><tr><th>Team</th><th>Purse</th><th>Squad</th><th>OS</th><th>XI score</th></tr></thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.code} className={view === t.code ? 'on' : ''} onClick={() => setView(t.code)}>
                <td><b style={{ color: TEAMS[t.code] }}>{t.code}</b> {owner[t.code] ?? ''}</td>
                <td>{money(t.purse)}</td><td>{t.squad.length}</td><td>{t.overseas}</td><td>{t.xi.score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="card scroll">
        <h2>{shown.code} SQUAD</h2>
        <table>
          <tbody>
            {shown.squad.map((p) => (
              <tr key={p.name}>
                <td>{p.name}{p.os ? ' ✈' : ''}</td><td>{ROLE[p.role]}</td><td>{money(p.paid)}{p.kept ? ' · retained' : ''}</td><td>{shown.xi.names.includes(p.name) ? 'XI' : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="card"><h2>SALES</h2>{room.log.map((m) => <div key={m} className="mute">{m}</div>)}</section>
    </>
  );
}

function Lot({ room, lot, mine }) {
  const [left, setLeft] = useState(lot.left);
  useEffect(() => {
    setLeft(lot.left);
    if (room.paused) return;
    const end = Date.now() + lot.left;
    const id = setInterval(() => setLeft(Math.max(0, end - Date.now())), 100);
    return () => clearInterval(id);
  }, [lot, room.paused]);
  const p = lot.player;
  const sold = room.phase === 'sold';
  return (
    <section className="card">
      <p className="mute">{lot.round === 2 ? 'Unsold round · ' : ''}Player {lot.number} of {lot.total}</p>
      <h2 className="name">{p.name}</h2>
      <p className="mute">{ROLE[p.role]} · {p.os ? 'Overseas' : 'Indian'} · Rating {p.r} · Base {money(p.base)}</p>
      <div className="big">{sold && !lot.lead ? 'UNSOLD' : money(lot.bid || p.base)}</div>
      <p>{lot.lead ? <b style={{ color: TEAMS[lot.lead] }}>{sold ? 'SOLD to' : 'Leading:'} {lot.lead}</b> : 'No bids yet'}</p>
      {sold ? <p className="mute">Real auction: {p.real ? `${p.rt} for ${money(p.real)}` : 'unsold'}</p> : <progress value={left} max={10000} />}
      <button className="paddle" disabled={!lot.canBid || room.paused} onClick={() => socket.emit('bid', lot.next)}>
        {lot.lead === mine.code ? 'You lead' : lot.canBid ? `Bid ${money(lot.next)}` : sold ? 'Next player soon' : 'Cannot bid'}
      </button>
      <p className="mute">{mine.code}: {money(mine.purse)} left · {mine.squad.length}/25 players</p>
      {room.paused && <p>Paused by host</p>}
      {room.isHost && (
        <div className="row">
          <button onClick={() => socket.emit('pause')}>{room.paused ? 'Resume' : 'Pause'}</button>
          <button onClick={() => socket.emit('finish')}>Auto-finish auction</button>
        </div>
      )}
    </section>
  );
}
