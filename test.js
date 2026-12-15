// Starts the server, joins two players, bids, then finishes the auction.
import { spawn } from 'node:child_process';
import assert from 'node:assert';
import { io } from 'socket.io-client';

const server = spawn('node', ['server/index.js'], { env: { ...process.env, PORT: '3111' } });
await new Promise((r) => server.stdout.once('data', r));
const connect = () => {
  const s = io('http://localhost:3111');
  s.on('state', (v) => (s.view = v));
  return s;
};
const ask = (s, ev, data) => new Promise((r) => s.emit(ev, data, r));
const until = async (fn) => { for (let i = 0; i < 100; i++) { if (fn()) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error('timed out'); };

try {
  const a = connect(), b = connect();
  const { code } = await ask(a, 'create', { token: 'aaaaaaaaaa', name: 'A', team: 'KKR' });
  assert((await ask(b, 'join', { code, token: 'bbbbbbbbbb', name: 'B', team: 'KKR' })).error, 'same team must be refused');
  await ask(b, 'join', { code, token: 'bbbbbbbbbb', name: 'B', team: 'CSK' });
  b.emit('start');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(b.view.phase, 'lobby', 'only the host can start');
  a.emit('start');
  await until(() => a.view?.lot && b.view?.lot);
  a.emit('bid', a.view.lot.next);
  await until(() => b.view.lot.lead === 'KKR');
  b.emit('bid', b.view.lot.next);
  await until(() => a.view.lot.lead === 'CSK');
  a.emit('finish');
  await until(() => a.view.phase === 'done' && b.view.phase === 'done');
  for (const t of a.view.teams) assert(t.squad.length >= 22 && t.squad.length <= 25 && t.overseas <= 8 && t.purse >= 0, t.code);
  console.log('All checks passed');
  a.close(); b.close();
} finally {
  server.kill();
}
