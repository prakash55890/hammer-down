# Hammer Down (online rooms)

IPL 2026 auction game. React + Node + Socket.IO. Unofficial fan project; player ratings are our own estimates.

## Apne computer pe chalana (Node 20+)
    npm install
    npm run build
    npm start
Browser mein http://localhost:3000 kholo. Same Wi-Fi wala friend http://<tumhare-laptop-ka-IP>:3000 khol sakta hai.

## Online daalna (Render)
1. Is folder ko GitHub repo mein push karo.
2. render.com pe New > Web Service, repo select karo.
3. Build command: `npm install --include=dev && npm run build`
4. Start command: `npm start`
5. Jo URL mile, wahan room banao aur invite link friend ko bhejo.

## Dhyan rahe
- Rooms server ki memory mein hain: server restart ya so jaane pe chalta auction chala jayega.
- Free hosting kuch der khali rehne pe so jaati hai; pehli baar khulne mein time lag sakta hai.
- Tab band kiya toh us team mein wapas nahi aa paoge. Reload theek hai.

## Files
- server/game.js: saare auction rules
- server/index.js: rooms aur sockets
- server/data.js: squads, purses, players
- src/App.jsx: screens
- test.js: `npm test`
