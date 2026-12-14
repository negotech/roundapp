import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { Server as SocketServer } from 'socket.io';
import { createApp, attachRealtime } from './app';
import { createDatabase, purgeExpiredCheckins, seedVenues } from './db';
import { attachExpress } from './http';
import { VENUE_COORDS, NAIROBI_JOINTS } from '../src/data/mockData';

const databasePath = process.env.DATABASE_PATH || 'data/roundup.sqlite';
if (databasePath !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });

const db = createDatabase(databasePath);
purgeExpiredCheckins(db);
const areas: Record<string, string> = {
  'K1 Klub House': 'Westlands',
  'Tribe Hotel Rooftop': 'Westlands',
  'The Alchemist': 'Westlands',
  'The Nairobi Street Kitchen': 'Kilimani',
  'Artcaffe Oval': 'Westlands',
  'Anza Tigoni': 'Limuru / Tigoni'
};
seedVenues(db, NAIROBI_JOINTS.map((name) => ({
  name,
  neighborhood: areas[name],
  lat: VENUE_COORDS[name].lat,
  lng: VENUE_COORDS[name].lng,
  landmark: VENUE_COORDS[name].landmark
})));

const server = http.createServer();
const io = new SocketServer(server, { serveClient: false, cors: { origin: false } });
attachRealtime(io, db);
const app = createApp(db, io);
attachExpress(server, app);

const port = Number(process.env.PORT || 3000);
const expiryCleanup = setInterval(() => purgeExpiredCheckins(db), 15 * 60 * 1000);
server.listen(port, '0.0.0.0', () => {
  console.log(`RoundUp server listening on port ${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    clearInterval(expiryCleanup);
    io.close();
    db.close();
    process.exit(0);
  });
}
