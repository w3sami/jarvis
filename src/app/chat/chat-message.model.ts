import { ChatError } from './chat.service';

export type MessageRole = 'user' | 'assistant' | 'system';
export type MessageType = 'message' | 'error' | 'tool';

export interface MessageData {
  role: MessageRole;
  content: string;
  isTyping?: boolean;
  type: MessageType;
  error?: ChatError;
  showDetails?: boolean;
  toolCalls?: any[];
  toolCallId?: string;
  name?: string;
  toolResponse?: string;
  processTime?: number;
  responseTime?: number;
}

interface BaseApiMessage {
  role: MessageRole;
  content: string;
}

interface ToolApiMessage extends BaseApiMessage {
  tool_calls?: any[];
  tool_call_id?: string;
  name?: string;
  tool_response?: string;
}

export type ApiMessage = BaseApiMessage | ToolApiMessage;

export class ChatMessage {
  readonly role: MessageRole;
  readonly type: MessageType;
  content: string;
  isTyping?: boolean;
  error?: ChatError;
  showDetails?: boolean;
  toolCalls?: any[];
  toolCallId?: string;
  name?: string;
  toolResponse?: string;
  processTime?: number;
  responseTime?: number;

  constructor(data: MessageData) {
    this.role = data.role;
    this.type = data.type;
    this.content = data.content;
    this.isTyping = data.isTyping;
    this.processTime = data.processTime;
    this.responseTime = data.responseTime;

    if (this.isErrorMessage()) {
      this.error = data.error!;
      this.showDetails = data.showDetails;
    }

    if (this.isToolMessage()) {
      this.toolCalls = data.toolCalls;
      this.toolCallId = data.toolCallId;
      this.name = data.name;
      this.toolResponse = data.toolResponse;
    }
  }

  isBaseMessage(): this is ChatMessage & { type: 'message' } {
    return this.type === 'message';
  }

  isErrorMessage(): this is ChatMessage & { type: 'error'; error: ChatError } {
    return this.type === 'error';
  }

  isToolMessage(): this is ChatMessage & { type: 'tool' } {
    return this.type === 'tool';
  }

  toggleErrorDetails(): void {
    if (this.isErrorMessage()) {
      this.showDetails = !this.showDetails;
    }
  }

  toApiFormat(): ApiMessage {
    const baseMessage = {
      role: this.role,
      content: this.content,
    };

    if (this.isToolMessage()) {
      return {
        ...baseMessage,
        ...(this.toolCalls && { tool_calls: this.toolCalls }),
        ...(this.toolCallId && { tool_call_id: this.toolCallId }),
        ...(this.name && { name: this.name }),
        ...(this.toolResponse && { tool_response: this.toolResponse }),
      };
    }

    return baseMessage;
  }

  static createBaseMessage(
    role: MessageRole,
    content: string,
    isTyping?: boolean,
  ): ChatMessage {
    return new ChatMessage({
      type: 'message',
      role,
      content,
      isTyping,
    });
  }

  static createErrorMessage(
    role: MessageRole,
    error: ChatError,
    showDetails?: boolean,
  ): ChatMessage {
    return new ChatMessage({
      type: 'error',
      role,
      content: '',
      error,
      showDetails,
    });
  }

  static createToolMessage(
    data: Omit<MessageData & { type: 'tool' }, 'type'>,
  ): ChatMessage {
    return new ChatMessage({
      ...data,
      type: 'tool',
    });
  }
}
