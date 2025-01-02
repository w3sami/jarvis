import {FastifyInstance} from 'fastify/types/instance';
import mysql from 'mysql2/promise';

// Database connection configuration
const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '3306'),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
};

interface ChatRequest {
  id?: number;
  title?: string;
  messages: any[];
}

interface IdParams {
  id: string;
}

export function registerChatRoutes(server: FastifyInstance) {
  // Create connection pool
  const pool = mysql.createPool(dbConfig);

  // Store or update chat thread and messages
  server.post<{Body: ChatRequest}>('/api/_chat', async (request, reply) => {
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
  server.get('/api/_chat/threads', async (request, reply) => {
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
  server.get<{Params: IdParams}>('/api/_chat/:id', async (request, reply) => {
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
  server.delete<{Params: IdParams}>('/api/_chat/:id', async (request, reply) => {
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
}
