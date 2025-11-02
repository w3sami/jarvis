import fastify from 'fastify';
import cors from '@fastify/cors';
import {registerChatRoutes} from './chat';
import {registerToolRoutes} from './tools';
import {registerSystemToolRoutes} from './systemTools';
import {registerWhisperRoutes} from './whisper';

const server = fastify({ logger: true });

const start = async () => {
  try {
    // Register CORS to allow requests from Angular frontend
    await server.register(cors, {
      origin: true, // Allow all origins in development
    });

    registerChatRoutes(server);
    registerToolRoutes(server);
    registerSystemToolRoutes(server);
    await registerWhisperRoutes(server);

    // Run the server
    await server.listen({ port: 3000, host: '0.0.0.0' });
    console.log('Server is running on http://localhost:3000');
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
};

start();
