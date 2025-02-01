import { exec } from 'child_process';
import { promisify } from 'util';
import os from 'os';
import path from 'path';
import { promises as fs } from 'fs';
import { FastifyInstance } from 'fastify/types/instance';
import { BaseTools, ToolResponse } from './baseTools';

const execAsync = promisify(exec);

class SystemTools extends BaseTools {
  private readonly tmpDir: string;

  constructor() {
    super();
    this.tmpDir = os.tmpdir();
  }

  async getSystemInfo(): Promise<ToolResponse> {
    return this.processToolResponse(
      async () => ({
        architecture: os.arch(),
        platform: os.platform(),
        tmpDir: this.tmpDir,
        hostname: os.hostname()
      }),
      (info:any) => JSON.stringify(info, null, 2)
    );
  }

  async executeCommand(command: string, workingDir?: string): Promise<ToolResponse> {
    return this.processToolResponse(
      async () => {
        const options = {
          maxBuffer: 1024 * 1024 * 10, // 10MB buffer
          cwd: workingDir || process.cwd()
        };

        const { stdout, stderr } = await execAsync(command, options);
        return { stdout, stderr };
      },
      (result) => result.stderr ? `${result.stdout}\nStderr: ${result.stderr}` : result.stdout
    );
  }

  async executeCurl(url: string): Promise<ToolResponse> {
    return this.processToolResponse(async () => {
      const tmpFile = path.join(this.tmpDir, `curl-${Date.now()}.txt`);

      try {
        // Execute curl and save to temp file
        const command = `curl -L "${url}" > "${tmpFile}"`;
        await execAsync(command);

        // Read the file contents
        const content = await fs.readFile(tmpFile, 'utf-8');

        return content;
      } finally {
        // Clean up temp file
        try {
          await fs.unlink(tmpFile);
        } catch {
          // Ignore cleanup errors
        }
      }
    });
  }

  async executeGrep(
    query: string,
    filename: string,
    linesBefore: number = 0,
    linesAfter: number = 0
  ): Promise<ToolResponse> {
    return this.processToolResponse(
      async () => {
        const command = `grep -E -r -n -B ${linesBefore} -A ${linesAfter} "${query}" ${filename}`;
        const { stdout, stderr } = await execAsync(command);
        return { stdout, stderr };
      },
      (result) => result.stderr ? `${result.stdout}\nStderr: ${result.stderr}` : result.stdout
    );
  }

  isUnsafeCommand(command: string): boolean {
    const dangerousPatterns = [
      /rm\s+-rf/i,
      /mkfs/i,
      /dd/i,
      />(>?)\s*\//i, // Writing to root
      /;\s*rm/i,
      /;\s*mkfs/i,
      /;\s*dd/i,
    ];

    return dangerousPatterns.some(pattern => pattern.test(command));
  }
}

export function registerSystemToolRoutes(server: FastifyInstance) {
  const systemTools = new SystemTools();

  server.get('/api/tools/info', async (request, reply) => {
    const response = await systemTools.getSystemInfo();
    if (response.error) {
      request.log.error(response.error);
      reply.status(500).send(response);
      return;
    }
    reply.send(response);
  });

  server.post<{Body: {command: string; workingDir?: string}}>('/api/tools/exec', async (request, reply) => {
    const { command, workingDir } = request.body;

    if (systemTools.isUnsafeCommand(command)) {
      reply.status(403).send({ error: 'Command not allowed for security reasons' });
      return;
    }

    const response = await systemTools.executeCommand(command, workingDir);
    if (response.error) {
      request.log.error(response.error);
      reply.status(500).send(response);
      return;
    }
    reply.send(response);
  });

  server.post<{Body: {url: string}}>('/api/tools/curl', async (request, reply) => {
    const { url } = request.body;
    const response = await systemTools.executeCurl(url);
    if (response.error) {
      request.log.error(response.error);
      reply.status(500).send(response);
      return;
    }
    reply.send(response);
  });

  server.post<{Body: {query: string; filename: string; linesBefore?: number; linesAfter?: number}}>('/api/tools/grep', async (request, reply) => {
    const { query, filename, linesBefore = 0, linesAfter = 0 } = request.body;
    const response = await systemTools.executeGrep(query, filename, linesBefore, linesAfter);
    if (response.error) {
      request.log.error(response.error);
      reply.status(500).send(response);
      return;
    }
    reply.send(response);
  });
}
