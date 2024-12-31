import { Injectable } from '@angular/core';
import { Observable, Subject } from 'rxjs';

export enum ChatErrorType {
  TIMEOUT = 'TIMEOUT',
  NETWORK = 'NETWORK',
  SERVER = 'SERVER',
  STREAM = 'STREAM',
  PARSE = 'PARSE',
  UNKNOWN = 'UNKNOWN',
  TOOL = 'TOOL'
}

export interface ChatError {
  type: ChatErrorType;
  message: string;
  details?: any;
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  isTyping?: boolean;
  error?: ChatError;
  showDetails?: boolean;
  toolCalls?: any[];
  toolCallId?: string;
  name?: string;
  toolResponse?: string;
}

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
  providedIn: 'root'
})
export class ChatService {
  private readonly DEFAULT_TIMEOUT = 120000; // 2 minutes

  streamResponse(
    messages: ChatMessage[],
    config: ChatConfig,
    signal: AbortSignal
  ): Observable<StreamResponse> {
    const responseSubject = new Subject<StreamResponse>();
    const endpoint = config.endpoint === 'chat' ? '/api/chat' : '/api/generate';

    // Create the fetch request
    const fetchController = new AbortController();
    if (signal) {
      signal.addEventListener('abort', () => fetchController.abort());
    }

    fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': config.endpoint === 'chat' ? 'application/json' : 'text/event-stream',
      },
      body: JSON.stringify({
        model: config.model,
        stream: true,
        ...this.formatMessages(messages, config.endpoint)
      }),
      signal: fetchController.signal
    })
    .then(response => {
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      if (!response.body) {
        throw new Error('Failed to initialize stream reader');
      }
      return response.body.getReader();
    })
    .then(reader => {
      this.processStream(reader, config.endpoint, responseSubject);
    })
    .catch(error => {
      this.handleError(error, responseSubject);
    });

    return responseSubject.asObservable();
  }

  private formatMessages(messages: ChatMessage[], endpoint: 'chat' | 'generate'): any {
    // Remove the last message if it's an empty assistant message
    const messagesWithoutLast = messages.slice(0, -1).filter(msg => !msg.error || msg.error.type === ChatErrorType.TOOL);

    if (endpoint === 'generate') {
      return {
        prompt: messagesWithoutLast
          .map(msg => '[' + msg.role + ']: ' + msg.content)
          .join('\n')
      };
    }

    return {
      messages: messagesWithoutLast.map(msg => ({
        role: msg.role,
        content: msg.content,
        ...(msg.toolCalls && { tool_calls: msg.toolCalls }),
        ...(msg.toolCallId && { tool_call_id: msg.toolCallId }),
        ...(msg.name && { name: msg.name }),
        ...(msg.toolResponse && { tool_response: msg.toolResponse })
      }))
    };
  }

  private async processStream(
    reader: ReadableStreamDefaultReader<Uint8Array>,
    endpoint: 'chat' | 'generate',
    subject: Subject<StreamResponse>
  ) {
    const decoder = new TextDecoder();
    let buffer = '';

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          subject.next({ content: '', done: true });
          subject.complete();
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          try {
            if (endpoint === 'chat') {
              this.processChatApiLine(line, subject);
            } else {
              this.processGenerateApiLine(line, subject);
            }
          } catch (e) {
            subject.next({
              content: '',
              done: false,
              error: {
                type: ChatErrorType.PARSE,
                message: 'Failed to parse server response',
                details: { line, error: e }
              }
            });
          }
        }
      }

      // Process any remaining buffer
      if (buffer.trim()) {
        try {
          if (endpoint === 'chat') {
            this.processChatApiLine(buffer, subject);
          } else {
            this.processGenerateApiLine(buffer, subject);
          }
        } catch (e) {
          console.warn('Failed to parse final buffer:', buffer);
        }
      }

    } catch (error) {
      this.handleError(error as Error, subject);
    }
  }

  private processChatApiLine(line: string, subject: Subject<StreamResponse>) {
    const jsonLine = line.startsWith('data: ') ? line.slice(6) : line;
    if (jsonLine.trim() === '[DONE]') {
      subject.next({ content: '', done: true });
      return;
    }

    const data = JSON.parse(jsonLine);
    if (data.message?.content) {
      subject.next({
        content: data.message.content,
        done: false
      });
    }
  }

  private processGenerateApiLine(line: string, subject: Subject<StreamResponse>) {
    if (!line.trim()) return;

    const data = JSON.parse(line);
    if (data.response) {
      subject.next({
        content: data.response,
        done: false
      });
    }
    if (data.done) {
      subject.next({ content: '', done: true });
    }
  }

  private handleError(error: Error, subject: Subject<StreamResponse>) {
    let errorType = ChatErrorType.UNKNOWN;

    if (error.name === 'AbortError') {
      subject.complete();
      return;
    }

    if (error.message.includes('Failed to initialize stream')) {
      errorType = ChatErrorType.STREAM;
    } else if (error.message.includes('HTTP error!')) {
      errorType = ChatErrorType.SERVER;
    } else if (error.message.includes('Failed to fetch')) {
      errorType = ChatErrorType.NETWORK;
    }

    subject.next({
      content: '',
      done: false,
      error: {
        type: errorType,
        message: error.message || 'An error occurred',
        details: error
      }
    });
    subject.complete();
  }
}
