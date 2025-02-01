import { promises as fs } from 'fs';
import path from 'path';
import {FastifyInstance} from 'fastify/types/instance';
import { BaseTools, ToolResponse } from './baseTools';
import {exec} from 'child_process';

// Type definitions
type Command = 'view' | 'create' | 'str_replace' | 'insert' | 'undo_edit';

interface ViewRequest {
  path: string;
  viewRange?: [number, number];
}

interface CreateRequest {
  path: string;
  fileText: string;
}

interface StrReplaceRequest {
  path: string;
  oldStr: string;
  newStr: string | null;
}

interface InsertRequest {
  path: string;
  insertLine: number;
  newStr: string;
}

interface UndoRequest {
  path: string;
}

export function registerToolRoutes(server: FastifyInstance) {
  const editTool = new EditTool();
  server.post<{Body: ViewRequest}>('/api/tools/view', async (request, reply) => {
    const response = await editTool.execute({
      command: 'view',
      ...request.body
    });
    if (response.error) {
      request.log.error(response.error);
      reply.status(500).send(response);
      return;
    }
    reply.send(response);
  });

  // Create file
  server.post<{Body: CreateRequest}>('/api/tools/create', async (request, reply) => {
    const response = await editTool.execute({
      command: 'create',
      ...request.body
    });
    if (response.error) {
      request.log.error(response.error);
      reply.status(500).send(response);
      return;
    }
    reply.send(response);
  });

  // Replace string in file
  server.post<{Body: StrReplaceRequest}>('/api/tools/replace', async (request, reply) => {
    // @ts-ignore
    const response = await editTool.execute({
      command: 'str_replace',
      ...request.body
    });
    if (response.error) {
      request.log.error(response.error);
      reply.status(500).send(response);
      return;
    }
    reply.send(response);
  });

  // Insert at line
  server.post<{Body: InsertRequest}>('/api/tools/insert', async (request, reply) => {
    const response = await editTool.execute({
      command: 'insert',
      ...request.body
    });
    if (response.error) {
      request.log.error(response.error);
      reply.status(500).send(response);
      return;
    }
    reply.send(response);
  });

  // Undo last edit
  server.post<{Body: UndoRequest}>('/api/tools/undo', async (request, reply) => {
    const response = await editTool.execute({
      command: 'undo_edit',
      ...request.body
    });
    if (response.error) {
      request.log.error(response.error);
      reply.status(500).send(response);
      return;
    }
    reply.send(response);
  });
}

const SNIPPET_LINES = 4;

class EditTool extends BaseTools {
  private fileHistory: Map<string, string[]>;
  readonly name = 'str_replace_editor';
  readonly apiType = 'text_editor_20241022';

  constructor() {
    super();
    this.fileHistory = new Map();
  }

  toParams(): { name: string; type: string } {
    return {
      name: this.name,
      type: this.apiType,
    };
  }

  private validatePath(command: Command, filePath: string): void {
    if (!path.isAbsolute(filePath)) {
      const suggestedPath = path.join('/', filePath);
      throw this.createToolError(
        `The path ${filePath} is not an absolute path, it should start with '/'. Maybe you meant ${suggestedPath}?`
      );
    }
  }

  private async readFile(filePath: string): Promise<string> {
    try {
      return await fs.readFile(filePath, 'utf8');
    } catch (e) {
      throw this.createToolError(`Ran into ${e} while trying to read ${filePath}`);
    }
  }

  private async writeFile(filePath: string, content: string): Promise<void> {
    try {
      await fs.writeFile(filePath, content);
    } catch (e) {
      throw this.createToolError(`Ran into ${e} while trying to write to ${filePath}`);
    }
  }

  private makeOutput(
    fileContent: string,
    fileDescriptor: string,
    initLine: number = 1,
    expandTabs: boolean = true
  ): string {
    if (expandTabs) {
      fileContent = fileContent.replace(/\t/g, '    ');
    }

    const lines = fileContent.split('\n').map((line, i) =>
      `${(i + initLine).toString().padStart(6)}\t${line}`
    ).join('\n');

    return `Here's the result of running \`cat -n\` on ${fileDescriptor}:\n${lines}\n`;
  }

  private async listDirectory(dirPath: string): Promise<ToolResponse> {
    try {
      const files = await fs.readdir(dirPath);
      const fileList = await Promise.all(
        files
          .filter(file => !file.startsWith('.')) // Skip hidden files
          .sort()
          .map(async file => {
            const fullPath = path.join(dirPath, file);
            try {
              const stats = await fs.stat(fullPath);
              return `${stats.isDirectory() ? 'd' : 'f'} ${file}`;
            } catch {
              return `? ${file}`; // Mark files we can't stat
            }
          })
      );
      return { output: `Directory listing of ${dirPath}:\n${fileList.join('\n')}` };
    } catch (error) {
      return { error: `Error reading directory: ${error instanceof Error ? error.message : String(error)}` };
    }
  }

  async view(filePath: string, viewRange?: [number, number]): Promise<ToolResponse> {
    // Check if path exists
    const stats = await fs.stat(filePath);
    
    // Handle directory
    if (stats.isDirectory()) {
      const files = await fs.readdir(filePath);
      const fileList = await Promise.all(
        files
          .filter(file => !file.startsWith('.')) // Skip hidden files
          .sort()
          .map(async file => {
            const fullPath = path.join(filePath, file);
            try {
              const stats = await fs.stat(fullPath);
              return `${stats.isDirectory() ? 'd' : 'f'} ${file}`;
            } catch {
              return `? ${file}`; // Mark files we can't stat
            }
          })
      );
      return { output: `Directory listing of ${filePath}:\n${fileList.join('\n')}` };
    }

    // Handle file
    const content = await this.readFile(filePath);
    const lines = content.split('\n');
    const totalLines = lines.length;

    // If view range is specified, validate it
    if (viewRange) {
      const [start, end] = viewRange;
      if (start < 1) {
        return { error: 'Start line must be at least 1' };
      }
      if (start > end) {
        return { error: 'Start line cannot be greater than end line' };
      }
      if (end > totalLines) {
        return { error: `End line ${end} is beyond the file's total lines (${totalLines})` };
      }

      // Show specific lines
      const selectedLines = lines.slice(start - 1, end).join('\n');
      return { output: this.makeOutput(selectedLines, `${filePath} (lines ${start}-${end})`, start) };
    }

    // Show full file
    return { output: this.makeOutput(content, filePath) };
  }

  async strReplace(filePath: string, oldStr: string, newStr: string | null): Promise<ToolResponse> {
    return this.processToolResponse(async () => {
      const fileContent = (await this.readFile(filePath)).replace(/\t/g, '    ');
      const oldStrExpanded = oldStr.replace(/\t/g, '    ');
      const newStrExpanded = newStr?.replace(/\t/g, '    ') ?? '';

      const occurrences = fileContent.split(oldStrExpanded).length - 1;
      if (occurrences === 0) {
        throw this.createToolError(
          `No replacement was performed, old_str \`${oldStr}\` did not appear verbatim in ${filePath}.`
        );
      }

      if (occurrences > 1) {
        const fileLines = fileContent.split('\n');
        const lines = fileLines
          .map((line, idx) => line.includes(oldStrExpanded) ? idx + 1 : -1)
          .filter(idx => idx !== -1);

        throw this.createToolError(
          `No replacement was performed. Multiple occurrences of old_str \`${oldStr}\` in lines ${lines}. Please ensure it is unique`
        );
      }

      const newFileContent = fileContent.replace(oldStrExpanded, newStrExpanded);
      await this.writeFile(filePath, newFileContent);

      // Save to history
      const history = this.fileHistory.get(filePath) ?? [];
      history.push(fileContent);
      this.fileHistory.set(filePath, history);

      // Create snippet
      const replacementLine = fileContent.split(oldStrExpanded)[0].split('\n').length - 1;
      const startLine = Math.max(0, replacementLine - SNIPPET_LINES);
      const endLine = replacementLine + SNIPPET_LINES + newStrExpanded.split('\n').length;
      const snippet = newFileContent.split('\n').slice(startLine, endLine + 1).join('\n');

      return `The file ${filePath} has been edited. ${
        this.makeOutput(snippet, `a snippet of ${filePath}`, startLine + 1)
      }Review the changes and make sure they are as expected. Edit the file again if necessary.`;
    });
  }

  async insert(filePath: string, insertLine: number, newStr: string): Promise<ToolResponse> {
    return this.processToolResponse(async () => {
      const fileText = await this.readFile(filePath);
      const fileLines = fileText.split('\n');
      const nLinesFile = fileLines.length;

      if (insertLine < 0 || insertLine > nLinesFile) {
        throw this.createToolError(
          `Invalid \`insert_line\` parameter: ${insertLine}. It should be within the range of lines of the file: [0, ${nLinesFile}]`
        );
      }

      const newStrLines = newStr.split('\n');
      const newFileLines = [
        ...fileLines.slice(0, insertLine),
        ...newStrLines,
        ...fileLines.slice(insertLine)
      ];

      const snippetLines = [
        ...fileLines.slice(Math.max(0, insertLine - SNIPPET_LINES), insertLine),
        ...newStrLines,
        ...fileLines.slice(insertLine, insertLine + SNIPPET_LINES)
      ];

      const newFileText = newFileLines.join('\n');
      const snippet = snippetLines.join('\n');

      await this.writeFile(filePath, newFileText);

      // Save to history
      const history = this.fileHistory.get(filePath) ?? [];
      history.push(fileText);
      this.fileHistory.set(filePath, history);

      return `The file ${filePath} has been edited. ${
        this.makeOutput(
          snippet,
          'a snippet of the edited file',
          Math.max(1, insertLine - SNIPPET_LINES + 1)
        )
      }Review the changes and make sure they are as expected (correct indentation, no duplicate lines, etc). Edit the file again if necessary.`;
    });
  }

  async undoEdit(filePath: string): Promise<ToolResponse> {
    return this.processToolResponse(async () => {
      const history = this.fileHistory.get(filePath);
      if (!history?.length) {
        throw this.createToolError(`No edit history found for ${filePath}.`);
      }

      const oldText = history.pop()!;
      await this.writeFile(filePath, oldText);

      return `Last edit to ${filePath} undone successfully. ${
        this.makeOutput(oldText, filePath)
      }`;
    });
  }

  async execute(params: {
    command: Command;
    path: string;
    fileText?: string;
    viewRange?: [number, number];
    oldStr?: string;
    newStr?: string;
    insertLine?: number;
  }): Promise<ToolResponse> {
    try {
      const { command, path: filePath } = params;

      this.validatePath(command, filePath);

      switch (command) {
        case 'view': {
          const result = await this.view(filePath, params.viewRange);
          return result;
        }
        case 'create': {
          if (!params.fileText) {
            return { error: 'Parameter `file_text` is required for command: create' };
          }
          await this.writeFile(filePath, params.fileText);
          this.fileHistory.set(filePath, [params.fileText]);
          return { output: `File created successfully at: ${filePath}` };
        }
        case 'str_replace': {
          if (!params.oldStr) {
            return { error: 'Parameter `old_str` is required for command: str_replace' };
          }
          const result = await this.strReplace(filePath, params.oldStr, params.newStr ?? null);
          return result;
        }
        case 'insert': {
          if (params.insertLine === undefined) {
            return { error: 'Parameter `insert_line` is required for command: insert' };
          }
          if (!params.newStr) {
            return { error: 'Parameter `new_str` is required for command: insert' };
          }
          const result = await this.insert(filePath, params.insertLine, params.newStr);
          return result;
        }
        case 'undo_edit': {
          const result = await this.undoEdit(filePath);
          return result;
        }
        default:
          return { error: `Unrecognized command ${command}. The allowed commands for the ${this.name} tool are: view, create, str_replace, insert, undo_edit` };
      }
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }
  }