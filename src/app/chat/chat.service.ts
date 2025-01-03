import { Injectable } from '@angular/core';
import {Observable, from, defer, throwError, EMPTY, firstValueFrom} from 'rxjs';
import { map, catchError, takeUntil, mergeMap, expand } from 'rxjs/operators';
import { ChatMessage } from './chat-message.model';
import { ApiMessage } from './api-message.model';
import { ChatApiService } from './chat-api.service';
import { ChatResponseParserService } from './chat-response-parser.service';
import {tools} from './tools';

export enum ChatErrorType {
  TIMEOUT = 'TIMEOUT',
  NETWORK = 'NETWORK',
  SERVER = 'SERVER',
  STREAM = 'STREAM',
  PARSE = 'PARSE',
  UNKNOWN = 'UNKNOWN',
  TOOL = 'TOOL',
}

export interface ChatError {
  type: ChatErrorType;
  message: string;
  details?: any;
}

export interface StreamResponse {
  content: string;
  done: boolean;
  error?: ChatError;
  isToolResponse?: boolean;
}

export interface ChatConfig {
  model: string;
  endpoint: 'chat' | 'generate';
  timeoutDuration?: number;
}

export interface ToolResponse {
  output?: string;
  error?: string;
}

@Injectable({
  providedIn: 'root',
})
export class ChatService {
  private currentThreadId?: number;
  reloadThreadList?: Function;

  constructor(
    private chatApiService: ChatApiService,
    private responseParser: ChatResponseParserService
  ) {}

  private async executeTool(toolName: string, parameters: Record<string, any>): Promise<any> {
    try {
      return  await this.chatApiService.tool(toolName, parameters);
    } catch (error: any) {
      throw {
        type: ChatErrorType.TOOL,
        message: error.message || 'Tool execution failed',
        details: error
      };
    }
  }

  streamResponse(
    messages: ChatMessage[],
    config: ChatConfig,
    signal: AbortSignal,
  ): Observable<StreamResponse> {
    const endpoint = config.endpoint === 'chat' ? '/api/chat' : '/api/generate';

    return defer(() => {
      const fetchController = new AbortController();
      if (signal) {
        signal.addEventListener('abort', () => fetchController.abort());
      }

      return from(
        fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept:
              config.endpoint === 'chat'
                ? 'application/json'
                : 'text/event-stream',
          },
          body: JSON.stringify({
            model: config.model,
            stream: true,
            ...this.formatMessages(messages, config.endpoint),
          }),
          signal: fetchController.signal,
        }),
      ).pipe(
        mergeMap((response) => {
          if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
          }
          if (!response.body) {
            throw new Error('Failed to initialize stream reader');
          }

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          // Create an observable that reads the stream
          return defer(() => from(reader.read())).pipe(
            expand((result) => {
              if (result.done) {
                return EMPTY;
              }
              return from(reader.read());
            }),
            mergeMap(async ({ done, value }) => {
              if (done) {
                return { content: '', done: true } as StreamResponse;
              }

              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split('\n');
              buffer = lines.pop() || '';

              // Process all complete lines
              const allResponses: StreamResponse[] = [];
              for (const line of lines) {
                if (config.endpoint === 'chat') {
                  const responses = await this.processChatApiLine(line);
                  allResponses.push(...responses);
                } else {
                  allResponses.push(...this.processGenerateApiLine(line));
                }
              }

              // Return the last response or an empty one
              return allResponses[allResponses.length - 1] || { content: '', done: false };
            }),
            catchError((error) => this.handleStreamError(error))
          );
        }),
        takeUntil(
          new Observable((subscriber) => {
            signal?.addEventListener('abort', () => subscriber.next());
          })
        )
      );
    });
  }

  private formatMessages(
    messages: ChatMessage[],
    endpoint: 'chat' | 'generate',
  ): { prompt?: string; messages?: ApiMessage[]; context_length: number, tools?: any[] } {
    // Remove the last message if it's an empty assistant message
    const messagesWithoutLast = messages.slice(0, -1).filter((msg) => {
      if (msg.isErrorMessage()) {
        return msg.error.type === ChatErrorType.TOOL;
      }
      return true;
    });

    if (endpoint === 'generate') {
      return {
        context_length: 8192,
        prompt: messagesWithoutLast
          .map((msg) => '[' + msg.role + ']: ' + msg.content)
          .join('\n'),
      };
    }



    return {
      context_length: 8192,
      messages: [...messagesWithoutLast.map((msg) => msg.toApiFormat())],
      tools
    };
  }

  private async processChatApiLine(line: string): Promise<StreamResponse[]> {
    const jsonLine = line.startsWith('data: ') ? line.slice(6) : line;

    if (jsonLine.trim() === '[DONE]') {
      return [{ content: '', done: true }];
    }

    try {
      const data = JSON.parse(jsonLine);

      // Early return if no message
      if (!data.message) {
        return [];
      }

      // Process the response using the parser service
      const messages = this.responseParser.parseResponse(data);

      // Handle tool calls if present
      for (const message of messages) {
        if (message.isToolMessage() && message.toolCalls?.length) {
          for (const toolCall of message.toolCalls) {
            try {
              // Execute the tool
              const toolResponse: ToolResponse = await this.executeTool(
                toolCall.name,
                toolCall.parameters
              );

              // If there was an error, return it as a stream response
              if (toolResponse.error) {
                return [{
                  content: '',
                  done: false,
                  error: {
                    type: ChatErrorType.TOOL,
                    message: toolResponse.error,
                  }
                }];
              }

              // Tool executed successfully
              if (toolResponse.output) {
                return [
                  // First show the tool call
                  {
                    content: `Tool Call: ${toolCall.name}\nArguments: ${JSON.stringify(toolCall.parameters, null, 2)}`,
                    done: false,
                    isToolResponse: true
                  },
                  // Then show the tool response
                  {
                    content: `Tool Response:\n${toolResponse.output}`,
                    done: false,
                    isToolResponse: true
                  }
                ];
              }

              // No output or error (shouldn't happen with our implementation)
              return [{
                content: '',
                done: false,
                error: {
                  type: ChatErrorType.TOOL,
                  message: 'Tool returned no output or error'
                }
              }];
            } catch (error: any) {
              return [{
                content: '',
                done: false,
                error: {
                  type: ChatErrorType.TOOL,
                  message: error.message || 'Tool execution failed',
                  details: error
                }
              }];
            }
          }
        }
      }

      // For non-tool messages, return content as before
      const content = this.messagesToContent(messages);
      return [{
        content: content || data.message.content,
        done: data.done ?? false
      }];

    } catch (e) {
      return [{
        content: '',
        done: false,
        error: {
          type: ChatErrorType.PARSE,
          message: 'Failed to parse server response',
          details: { line, error: e }
        }
      }];
    }
  }

  private messagesToContent(messages: ChatMessage[]): string {
    return messages
      .map(message => {
        if (message.isBaseMessage()) {
          return message.content;
        }
        return '';
      })
      .filter(content => content)
      .join('\n\n');
  }

  private processGenerateApiLine(line: string): StreamResponse[] {
    if (!line.trim()) return [];

    try {
      const data = JSON.parse(line);
      const responses: StreamResponse[] = [];

      if (data.response) {
        const contentResponse: StreamResponse = {
          content: data.response,
          done: false,
        };
        responses.push(contentResponse);
      }
      if (data.done) {
        const doneResponse: StreamResponse = {
          content: '',
          done: true,
        };
        responses.push(doneResponse);
      }
      return responses;
    } catch (e) {
      const errorResponse: StreamResponse = {
        content: '',
        done: false,
        error: {
          type: ChatErrorType.PARSE,
          message: 'Failed to parse server response',
          details: { line, error: e },
        },
      };
      return [errorResponse];
    }
  }

  // Method to save the chat thread after receiving full AI response
  saveThread(messages: ChatMessage[]): Observable<number> {
    const title = this.generateTitle(messages);
    return this.chatApiService
      .saveThread(title, messages, this.currentThreadId)
      .pipe(
        map((response: any) => {
          if (!this.currentThreadId) {
            this.reloadThreadList?.();
          }
          this.currentThreadId = response.id;
          return response.id;
        }),
      );
  }

  // Load an existing thread
  loadThread(threadId: number, messages: any[]): ChatMessage[] {
    this.currentThreadId = threadId;
    return messages.map((m) => new ChatMessage(m));
  }

  // Get the current thread ID
  getCurrentThreadId(): number | undefined {
    return this.currentThreadId;
  }

  // Clear the current thread (for starting a new chat)
  clearCurrentThread(): void {
    this.currentThreadId = undefined;
  }

  // Generate a title from the first user message
  private generateTitle(messages: ChatMessage[]): string {
    const firstUserMessage = messages.find((msg) => msg.role === 'user');
    if (!firstUserMessage) return 'New Chat';

    // Take first 50 characters of the first user message
    const title = firstUserMessage.content.substring(0, 50);
    return title.length < firstUserMessage.content.length
      ? title + '...'
      : title;
  }

  private handleStreamError(error: Error): Observable<StreamResponse> {
    if (error.name === 'AbortError') {
      return EMPTY;
    }

    let errorType = ChatErrorType.UNKNOWN;
    if (error.message.includes('Failed to initialize stream')) {
      errorType = ChatErrorType.STREAM;
    } else if (error.message.includes('HTTP error!')) {
      errorType = ChatErrorType.SERVER;
    } else if (error.message.includes('Failed to fetch')) {
      errorType = ChatErrorType.NETWORK;
    }

    return throwError(() => ({
      content: '',
      done: false,
      error: {
        type: errorType,
        message: error.message || 'An error occurred',
        details: error,
      },
    }));
  }
}
