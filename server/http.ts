import type { Application } from 'express';
import type { Server } from 'node:http';

export function attachExpress(server: Server, app: Application) {
  server.on('request', (req, res) => {
    if (req.url?.startsWith('/socket.io/')) return;
    app(req, res);
  });
}
