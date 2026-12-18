import { createArServer } from '../server/src/createServer';

const { server } = createArServer({
  socketPath: '/api/socket-io/socket.io',
});

export default server;
