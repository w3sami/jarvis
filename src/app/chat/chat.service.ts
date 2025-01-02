import { Injectable } from '@angular/core';
import { Observable, from, defer, throwError, EMPTY } from 'rxjs';
import { map, catchError, takeUntil, mergeMap, expand } from 'rxjs/operators';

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

export interface BaseMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  isTyping?: boolean;
  type: 'message';
}

export interface ErrorMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  isTyping?: boolean;
  type: 'error';
  error: ChatError;
  showDetails?: boolean;
}

export interface ToolMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  isTyping?: boolean;
  type: 'tool';
  toolCalls: any[];
  toolCallId?: string;
  name?: string;
  toolResponse?: string;
}

export type ChatMessage = BaseMessage | ErrorMessage | ToolMessage;

export interface StreamResponse {
  content: string;
  done: boolean;
  error?: ChatError;
}

export interface ChatConfig {
  model: string;
  endpoint: 'chat' | 'generate';
  timeoutDuration?: number;
}

@Injectable({
  providedIn: 'root',
})
export class ChatService {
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
            map(({ done, value }) => {
              if (done) {
                return { content: '', done: true } as StreamResponse;
              }

              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split('\n');
              buffer = lines.pop() || '';

              // Process all complete lines
              const responses: StreamResponse[] = [];
              for (const line of lines) {
                if (config.endpoint === 'chat') {
                  responses.push(...this.processChatApiLine(line));
                } else {
                  responses.push(...this.processGenerateApiLine(line));
                }
              }

              // Return the last response or an empty one
              return (
                responses[responses.length - 1] || { content: '', done: false }
              );
            }),
            catchError((error) => this.handleStreamError(error)),
          );
        }),
        takeUntil(
          new Observable((subscriber) => {
            signal?.addEventListener('abort', () => subscriber.next());
          }),
        ),
      );
    });
  }

  // Type guard functions
  private isErrorMessage(msg: ChatMessage): msg is ErrorMessage {
    return msg.type === 'error';
  }

  private isToolMessage(msg: ChatMessage): msg is ToolMessage {
    return msg.type === 'tool';
  }

  private formatMessages(
    messages: ChatMessage[],
    endpoint: 'chat' | 'generate',
  ): any {
    // Remove the last message if it's an empty assistant message
    const messagesWithoutLast = messages.slice(0, -1).filter((msg) => {
      if (this.isErrorMessage(msg)) {
        return msg.error.type === ChatErrorType.TOOL;
      }
      return true;
    });

    if (endpoint === 'generate') {
      return {
        prompt: messagesWithoutLast
          .map((msg) => '[' + msg.role + ']: ' + msg.content)
          .join('\n'),
      };
    }

    return {
      messages: messagesWithoutLast.map((msg) => {
        const baseMessage = {
          role: msg.role,
          content: msg.content,
        };

        if (this.isToolMessage(msg)) {
          return {
            ...baseMessage,
            ...(msg.toolCalls && { tool_calls: msg.toolCalls }),
            ...(msg.toolCallId && { tool_call_id: msg.toolCallId }),
            ...(msg.name && { name: msg.name }),
            ...(msg.toolResponse && { tool_response: msg.toolResponse }),
          };
        }

        return baseMessage;
      }),
    };
  }

  private processChatApiLine(line: string): StreamResponse[] {
    const jsonLine = line.startsWith('data: ') ? line.slice(6) : line;
    if (jsonLine.trim() === '[DONE]') {
      return [{ content: '', done: true }];
    }

    try {
      const data = JSON.parse(jsonLine);
      if (data.message?.content) {
        // Create a valid StreamResponse
        const response: StreamResponse = {
          content: data.message.content,
          done: false,
        };
        return [response];
      }
    } catch (e) {
      // Create a StreamResponse with error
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
    return [];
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
