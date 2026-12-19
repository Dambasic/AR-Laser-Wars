import { createArServer } from './createServer.js';

const { env, server, io } = createArServer({ socketPath: '/socket.io' });

server.on('error', (err) => {
  console.error('[ar-laser-wars-server] HTTP server error:', err.message);
  process.exit(1);
});

server.listen(env.port, '0.0.0.0', () => {
  console.log(
    `[ar-laser-wars-server] listening on 0.0.0.0:${env.port} (env=${env.nodeEnv}, cors=${env.allowedOrigins === true ? 'open-dev' : env.allowedOrigins.join(',')})`,
  );
});

let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[ar-laser-wars-server] received ${signal}, shutting down...`);
  const forceExit = setTimeout(() => process.exit(0), 5000);
  forceExit.unref();
  io.close(() => {
    server.close(() => process.exit(0));
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error('[ar-laser-wars-server] unhandledRejection:', reason);
});
