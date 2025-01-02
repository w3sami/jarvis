import fastify, { FastifyRequest, FastifyReply } from 'fastify';
import cors from '@fastify/cors';

const server = fastify({ logger: true });

const start = async () => {
  try {
    // Register CORS to allow requests from Angular frontend
    await server.register(cors, {
      origin: true, // Allow all origins in development
    });

    // Add a test route
    server.get('/', async (request: FastifyRequest, reply: FastifyReply) => {
      return { hello: 'world' };
    });

    // Run the server
    await server.listen({ port: 3000, host: '0.0.0.0' });
    console.log('Server is running on http://localhost:3000');
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
};

start();
