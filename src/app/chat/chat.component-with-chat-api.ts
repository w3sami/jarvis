import { Component, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

enum ChatErrorType {
  TIMEOUT = 'TIMEOUT',
  NETWORK = 'NETWORK',
  SERVER = 'SERVER',
  STREAM = 'STREAM',
  PARSE = 'PARSE',
  UNKNOWN = 'UNKNOWN',

  // Tool errors (should be kept as context)
  TOOL = 'TOOL'
}

interface ChatError {
  type: ChatErrorType;
  message: string;
  details?: any;
}

interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  isTyping?: boolean;
  error?: ChatError;
  showDetails?: boolean;

  // Additional fields that might be in the response
  toolCalls?: any[];
  toolCallId?: string;
  name?: string;
  toolResponse?: string;
}

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './chat.component.html',
  styleUrl: './chat.component.scss'
})
export class ChatComponent {
  prompt: string = '';
  messages: ChatMessage[] = [];
  currentResponse: string = '';
  loading: boolean = false;
  private abortController: AbortController | null = null;
  private typingSpeed = 1; // Milliseconds per character
  private typeTimeout: any = null;
  private streamTimeout: any = null;

  constructor(private cdr: ChangeDetectorRef) {}

  cancelStream() {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.loading = false;
    clearTimeout(this.streamTimeout);
    clearTimeout(this.typeTimeout);
  }

  private async typeResponse(text: string) {
    if (!this.messages.length) return;

    const lastMessage = this.messages[this.messages.length - 1];
    const currentLength = lastMessage.content.length;
    const targetLength = text.length;

    if (currentLength < targetLength) {
      lastMessage.content = text.slice(0, currentLength + 1);

      this.typeTimeout = setTimeout(() => {
        this.typeResponse(text);
      }, this.typingSpeed);
    } else {
      lastMessage.isTyping = false;
    }

    // Scroll to bottom after each update
    this.scrollToBottom();
  }

  private scrollToBottom() {
    setTimeout(() => {
      const chatContainer = document.querySelector('.chat-container');
      if (chatContainer) {
        chatContainer.scrollTop = chatContainer.scrollHeight;
      }
    }, 0);
  }

  toggleErrorDetails(message: ChatMessage) {
    message.showDetails = !message.showDetails;
  }

  handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (this.prompt.trim()) {
        this.sendPrompt();
      }
    }
  }

  async sendPrompt() {
    if (!this.prompt.trim()) return;

    // Cancel any existing stream
    this.cancelStream();

    const userPrompt = this.prompt.trim();
    this.prompt = ''; // Clear input immediately after getting the value

    // Add user message
    this.messages.push({
      role: 'user',
      content: userPrompt
    });

    // Add initial assistant message
    this.messages.push({
      role: 'assistant',
      content: '',
      isTyping: true
    });

    // Scroll to bottom after adding messages
    this.scrollToBottom();

    this.loading = true;
    this.currentResponse = '';
    this.abortController = new AbortController();

    // Set a 2-minute timeout for the entire stream
    const TIMEOUT_DURATION = 120000; // 2 minutes
    this.streamTimeout = setTimeout(() => {
      if (this.loading) {
        // Remove the incomplete assistant message
        if (this.messages.length > 0 && this.messages[this.messages.length - 1].role === 'assistant') {
          this.messages.pop();
        }

        // Add error message to the chat
        this.messages.push({
          role: 'assistant',
          content: '',
          error: {
            type: ChatErrorType.TIMEOUT,
            message: 'Request timed out after 2 minutes'
          },
          showDetails: false
        });

        this.cancelStream();
        this.scrollToBottom();
      }
    }, TIMEOUT_DURATION);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          model: 'qwen2.5-coder:32b-instruct-q4_K_M',
          messages: this.messages
            .filter(msg => {
              // Keep messages without errors or with tool errors
              return !msg.error || msg.error.type === ChatErrorType.TOOL;
            })
            .map(msg => ({
              role: msg.role,
              content: msg.content
            })),
          stream: true
        }),
        signal: this.abortController.signal
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('Failed to initialize stream reader');
      }

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();

        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const jsonLine = line.startsWith('data: ') ? line.slice(6) : line; // Remove 'data: ' prefix
          if (jsonLine.trim() === '[DONE]') {
            console.log('Stream completed');
            continue;
          }

          try {
            const data = JSON.parse(jsonLine);
            if (data.message?.content) {
              this.currentResponse += data.message.content;
              clearTimeout(this.typeTimeout);
              this.typeResponse(this.currentResponse);
            }
          } catch (e) {
            console.warn('Failed to parse line:', jsonLine);
            // Remove the incomplete assistant message
            if (this.messages.length > 0 && this.messages[this.messages.length - 1].role === 'assistant') {
              this.messages.pop();
            }

            // Add error message to the chat
            this.messages.push({
              role: 'assistant',
              content: '',
              error: {
                type: ChatErrorType.PARSE,
                message: 'Failed to parse server response',
                details: { line: jsonLine, error: e }
              }
            });
            this.scrollToBottom();
          }
        }
      }

      // Process any remaining buffer
      if (buffer.trim()) {
        try {
          if (buffer.startsWith('data: ')) {
            const jsonLine = buffer.slice(6);
            if (jsonLine.trim() !== '[DONE]') {
              const data = JSON.parse(jsonLine);
              if (data.message?.content) {
                this.currentResponse += data.message.content;
                this.typeResponse(this.currentResponse);
              }
            }
          }
        } catch (e) {
          console.warn('Failed to parse final buffer:', buffer);
        }
      }

    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        console.log('Stream cancelled by user');
        // Remove the incomplete assistant message for clean cancellation
        if (this.messages.length > 0 && this.messages[this.messages.length - 1].role === 'assistant') {
          //this.messages.pop();
        }
      } else {
        let errorType = ChatErrorType.UNKNOWN;
        if ((error as Error).message.includes('Failed to initialize stream')) {
          errorType = ChatErrorType.STREAM;
        } else if ((error as Error).message.includes('HTTP error!')) {
          errorType = ChatErrorType.SERVER;
        } else if ((error as Error).message.includes('Failed to fetch')) {
          errorType = ChatErrorType.NETWORK;
        }

        // Remove the incomplete assistant message
        if (this.messages.length > 0 && this.messages[this.messages.length - 1].role === 'assistant') {
          this.messages.pop();
        }

        // Add error message to the chat
        this.messages.push({
          role: 'assistant',
          content: '',
          error: {
            type: errorType,
            message: (error as Error).message || 'An error occurred',
            details: error
          },
          showDetails: false
        });

        console.error('Error:', error);
        this.scrollToBottom();
      }
    } finally {
      clearTimeout(this.streamTimeout);
      this.loading = false;
      this.abortController = null;
      this.prompt = '';
    }
  }
}
