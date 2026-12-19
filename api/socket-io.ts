import { createArServer } from '../server/src/createServer.js';

const { server } = createArServer({
  socketPath: '/api/socket-io',
});

export default server;
