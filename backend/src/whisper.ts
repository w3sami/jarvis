import { FastifyInstance } from 'fastify';
import { WebSocket, RawData } from 'ws';
import fastifyWebsocket from '@fastify/websocket';

export const registerWhisperRoutes = async (server: FastifyInstance) => {
  await server.register(fastifyWebsocket);

  server.get('/api/whisper', { websocket: true }, (connection, request) => {
    console.log('New client connected to whisper endpoint');
    const client: WebSocket = connection; // Corrected: connection itself is the WebSocket instance
    let whisperWs: WebSocket | null = null;
    let isReconnecting = false;

    const connectToWhisper = async () => {
      if (isReconnecting || (whisperWs && whisperWs.readyState === WebSocket.OPEN)) {
        return;
      }
      isReconnecting = true;

      try {
        whisperWs = new WebSocket('ws://whisper-container:8000/v1/audio/transcriptions', {
          headers: {
            'Authorization': 'Bearer local-dev-key',
            'Content-Type': 'audio/wav' // Adjust based on your format
          }
        });

        console.log('Connecting to Whisper service...');

        whisperWs.onopen = () => {
          console.log('Connected to Whisper service');
          isReconnecting = false;
          whisperWs!.send(JSON.stringify({ model: "whisper-1", language: "en" }));
        };

        whisperWs.onmessage = (event) => {
          if (client.readyState === WebSocket.OPEN) {
            console.log('Received from Whisper:', event.data);
            client.send(event.data);
          }
        };

        whisperWs.onerror = (error) => {
          console.error('Whisper WebSocket error:', error);
          isReconnecting = false;
          attemptReconnect();
        };

        whisperWs.onclose = () => {
          console.log('Whisper connection closed');
          whisperWs = null;
          attemptReconnect();
        };

      } catch (error) {
        console.error('Error connecting to Whisper:', error);
        attemptReconnect();
      }
    };

    const attemptReconnect = async () => {
      if (isReconnecting) return;
      console.log('Reconnecting to Whisper...');
      await new Promise(resolve => setTimeout(resolve, 2000));
      connectToWhisper();
    };

    connectToWhisper();

    client.on('message', async (data: RawData) => {
      try {
        if (!whisperWs || whisperWs.readyState !== WebSocket.OPEN) {
          console.log('Whisper connection not ready, reconnecting...');
          await attemptReconnect();
        }

        if (whisperWs && whisperWs.readyState === WebSocket.OPEN) {
          whisperWs.send(data);
        } else {
          throw new Error('Could not send data to Whisper service');
        }
      } catch (error) {
        console.error('Error processing audio:', error);
        if (client.readyState === WebSocket.OPEN) {
          client.send(JSON.stringify({ error: 'Failed to process audio' }));
        }
      }
    });

    client.on('close', () => {
      console.log('Client disconnected from Whisper service');
      if (whisperWs) {
        whisperWs.close();
        whisperWs = null;
      }
    });
  });
};
