import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'node:url';
import { Room } from './game.js';

const app = express();
const http = createServer(app);
const io = new Server(http);
app.use(express.static(fileURLToPath(new URL('../dist', import.meta.url))));

const rooms = new Map();
const newCode = () => {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do c = Array.from({ length: 6 }, () => abc[Math.floor(Math.random() * abc.length)]).join('');
  while (rooms.has(c));
  return c;
};

async function broadcast(room) {
  room.touched = Date.now();
  for (const s of await io.in(room.code).fetchSockets()) s.emit('state', room.view(s.data.token));
}

io.on('connection', (socket) => {
  const enter = (room, { token, name, team }, reply) => {
    if (typeof token !== 'string' || token.length < 8) return reply({ error: 'Bad session' });
    const error = room.join(token, name, team);
    if (error) return reply({ error });
    socket.data = { token, code: room.code };
    socket.join(room.code);
    reply({ code: room.code });
    broadcast(room);
  };
  const current = () => rooms.get(socket.data.code);
  const act = (fn) => { const r = current(); if (r) { fn(r, socket.data.token); broadcast(r); } };

  socket.on('create', (data, reply) => {
    if (typeof reply !== 'function') return;
    if (rooms.size >= 200) return reply({ error: 'Server is full, try later' });
    const room = new Room(newCode(), () => broadcast(room));
    rooms.set(room.code, room);
    enter(room, data ?? {}, reply);
  });
  socket.on('join', (data, reply) => {
    if (typeof reply !== 'function') return;
    const room = rooms.get(String(data?.code ?? '').toUpperCase());
    if (!room) return reply({ error: 'No room with that code' });
    enter(room, data, reply);
  });
  // used by the lobby to grey out teams that are taken
  socket.on('peek', (code, reply) => {
    if (typeof reply !== 'function') return;
    const room = rooms.get(String(code).toUpperCase());
    reply(room ? [...room.members.values()].map((m) => m.team) : []);
  });
  socket.on('start', () => act((r, t) => r.start(t)));
  socket.on('bid', (amount) => current()?.humanBid(socket.data.token, amount));
  socket.on('pause', () => act((r, t) => r.togglePause(t)));
  socket.on('finish', () => act((r, t) => r.autoFinish(t)));
  socket.on('disconnect', async () => {
    const room = current();
    if (!room) return;
    const others = await io.in(room.code).fetchSockets();
    if (!others.some((s) => s.data.token === socket.data.token)) room.leave(socket.data.token);
    broadcast(room);
  });
});

// drop rooms nobody has used for two hours
setInterval(() => {
  for (const [code, room] of rooms)
    if (Date.now() - room.touched > 2 * 3600e3) { room.close(); rooms.delete(code); }
}, 600e3).unref();

const port = process.env.PORT || 3000;
http.listen(port, () => console.log(`Hammer Down on http://localhost:${port}`));
