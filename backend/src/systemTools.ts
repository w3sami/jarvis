import { exec } from 'child_process';
import { promisify } from 'util';
import os from 'os';
import path from 'path';
import {FastifyInstance} from 'fastify/types/instance';

const execAsync = promisify(exec);

interface SystemInfoResponse {
  architecture: string;
  platform: string;
  tmpDir: string;
  hostname: string;
}

export function registerSystemToolRoutes(server: FastifyInstance) {

  const systemTools = new SystemTools();

  server.get('/api/tools/info', async (request, reply) => {
    try {
      return await systemTools.getSystemInfo();
    } catch (error) {
      request.log.error(error);
      reply.status(500).send({ error });
    }
  });

  server.post<{Body: {command: string; workingDir?: string}}>('/api/tools/exec', async (request, reply) => {
    try {
      const { command, workingDir } = request.body;

      if (systemTools.isUnsafeCommand(command)) {
        reply.status(403).send({ error: 'Command not allowed for security reasons' });
        return;
      }

      return await systemTools.executeCommand(command, workingDir);
    } catch (error) {
      request.log.error(error);
      reply.status(500).send({ error });
    }
  });

  server.post<{Body: {url: string}}>('/api/tools/curl', async (request, reply) => {
    try {
      const { url } = request.body;
      const tmpFile = await systemTools.executeCurl(url);
      return {
        success: true,
        tmpFile,
        message: `Output saved to ${tmpFile}`
      };
    } catch (error) {
      request.log.error(error);
      reply.status(500).send({ error });
    }
  });

  server.post<{Body: {query: string; filename: string; linesBefore?: number; linesAfter?: number}}>('/api/tools/grep', async (request, reply) => {
    try {
      const { query, filename, linesBefore = 0, linesAfter = 0 } = request.body;
      return await systemTools.executeGrep(query, filename, linesBefore, linesAfter);
    } catch (error) {
      request.log.error(error);
      reply.status(500).send({ error });
    }
  });
}

class SystemTools {
  private readonly tmpDir: string;

  constructor() {
    this.tmpDir = os.tmpdir();
  }

  async getSystemInfo(): Promise<SystemInfoResponse> {
    return {
      architecture: os.arch(),
      platform: os.platform(),
      tmpDir: this.tmpDir,
      hostname: os.hostname()
    };
  }

  async executeCommand(command: string, workingDir?: string): Promise<{stdout: string; stderr: string}> {
    try {
      const options = {
        maxBuffer: 1024 * 1024 * 10, // 10MB buffer
        cwd: workingDir || process.cwd()
      };

      const { stdout, stderr } = await execAsync(command, options);
      return { stdout, stderr };
    } catch (error:any) {
      throw new Error(`Command execution failed: ${error.message}`);
    }
  }

  async executeCurl(url: string): Promise<string> {
    try {
      const tmpFile = path.join(this.tmpDir, `curl-${Date.now()}.txt`);
      const command = `curl -L "${url}" > "${tmpFile}"`;
      await this.executeCommand(command);
      return tmpFile;
    } catch (error:any) {
      throw new Error(`Curl execution failed: ${error.message}`);
    }
  }

  async executeGrep(
    query: string,
    filename: string,
    linesBefore: number = 0,
    linesAfter: number = 0
  ): Promise<{stdout: string; stderr: string}> {
    try {
      const command = `grep -n -B ${linesBefore} -A ${linesAfter} "${query}" "${filename}"`;
      return await this.executeCommand(command);
    } catch (error:any) {
      throw new Error(`Grep execution failed: ${error.message}`);
    }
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
