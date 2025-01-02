import fastify, { FastifyRequest, FastifyReply } from 'fastify';
import cors from '@fastify/cors';
import mysql from 'mysql2/promise';

const server = fastify({ logger: true });

// Database connection configuration
const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '3306'),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
};

// Create connection pool
const pool = mysql.createPool(dbConfig);

// Define request interface for creating/updating chat
interface ChatRequest {
  id?: number;
  title?: string;
  messages: any[];
}

// Define request interface for params
interface IdParams {
  id: string;
}

const start = async () => {
  try {
    // Register CORS to allow requests from Angular frontend
    await server.register(cors, {
      origin: true, // Allow all origins in development
    });

    // Store or update chat thread and messages
    server.post<{Body: ChatRequest}>('/api/chat', async (request, reply) => {
      const { id, title, messages } = request.body;
      try {
        if (id) {
          // Update existing thread
          await pool.execute(
            'UPDATE chat SET messages = ? WHERE id = ?',
            [JSON.stringify(messages), id]
          );
          return { success: true, id };
        } else {
          // Create new thread
          const [result]: any = await pool.execute(
            'INSERT INTO chat (title, messages) VALUES (?, ?)',
            [title, JSON.stringify(messages)]
          );
          return { success: true, id: result.insertId };
        }
      } catch (error) {
        request.log.error(error);
        reply.status(500).send({ error });
      }
    });

    // Get list of threads
    server.get('/api/chat/threads', async (request, reply) => {
      try {
        const [rows] = await pool.execute(
          'SELECT id, title, updated_at FROM chat ORDER BY updated_at DESC'
        );
        return rows;
      } catch (error) {
        request.log.error(error);
        reply.status(500).send({ error });
      }
    });

    // Get messages by thread ID
    server.get<{Params: IdParams}>('/api/chat/:id', async (request, reply) => {
      const { id } = request.params;
      try {
        const [rows]: any = await pool.execute(
          'SELECT messages FROM chat WHERE id = ?',
          [id]
        );

        if (rows.length === 0) {
          reply.status(404).send({ error: 'Thread not found' });
          return;
        }

        return { messages: JSON.parse(rows[0].messages) };
      } catch (error) {
        request.log.error(error);
        reply.status(500).send({ error });
      }
    });

    // Delete thread by ID
    server.delete<{Params: IdParams}>('/api/chat/:id', async (request, reply) => {
      const { id } = request.params;
      try {
        const [result]: any = await pool.execute(
          'DELETE FROM chat WHERE id = ?',
          [id]
        );

        if (result.affectedRows === 0) {
          reply.status(404).send({ error: 'Thread not found' });
          return;
        }

        return { success: true };
      } catch (error) {
        request.log.error(error);
        reply.status(500).send({ error });
      }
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
