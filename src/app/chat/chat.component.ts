import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  ChatService,
  ChatMessage,
  ChatErrorType,
  BaseMessage,
  ErrorMessage,
  ToolMessage,
} from './chat.service';

export interface ApiEndpoint {
  id: 'chat' | 'generate';
  name: string;
}

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './chat.component.html',
  styleUrl: './chat.component.scss',
})
export class ChatComponent {
  prompt: string = '';
  messages: ChatMessage[] = [];
  currentResponse: string = '';
  loading: boolean = false;

  apiEndpoints: ApiEndpoint[] = [
    { id: 'generate', name: 'Code Generation API' },
    { id: 'chat', name: 'Chat API' },
  ];
  selectedEndpoint: 'chat' | 'generate' = 'generate';
  private abortController: AbortController | null = null;
  private typingSpeed = 100;
  private typeTimeout: any = null;
  private streamTimeout: any = null;

  constructor(private chatService: ChatService) {}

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
    if (!this.isBaseMessage(lastMessage)) return;

    const currentLength = lastMessage.content.length;
    const targetLength = text.length;

    if (currentLength < targetLength) {
      lastMessage.content = text.slice(0, currentLength + 1);

      // Calculate delay based on remaining characters
      const remainingChars = targetLength - currentLength;
      const percentRemaining = remainingChars / targetLength;
      // Faster typing when more text remains, slower as we near the end
      // Adding a small base delay (0.2) to prevent it from being too fast at the start
      const dynamicDelay = (0.2 + percentRemaining) * this.typingSpeed;

      this.typeTimeout = setTimeout(() => {
        this.typeResponse(text);
      }, dynamicDelay);
    } else {
      lastMessage.isTyping = false;
    }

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

  // Type guard methods
  isBaseMessage(message: ChatMessage): message is BaseMessage {
    return message.type === 'message';
  }

  isErrorMessage(message: ChatMessage): message is ErrorMessage {
    return message.type === 'error';
  }

  isToolMessage(message: ChatMessage): message is ToolMessage {
    return message.type === 'tool';
  }

  toggleErrorDetails(message: ChatMessage) {
    if (this.isErrorMessage(message)) {
      message.showDetails = !message.showDetails;
    }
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
    const userMessage: BaseMessage = {
      type: 'message',
      role: 'user',
      content: userPrompt,
    };
    this.messages.push(userMessage);

    // Add initial assistant message
    const assistantMessage: BaseMessage = {
      type: 'message',
      role: 'assistant',
      content: '',
      isTyping: true,
    };
    this.messages.push(assistantMessage);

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
        if (
          this.messages.length > 0 &&
          this.messages[this.messages.length - 1].role === 'assistant'
        ) {
          this.messages.pop();
        }

        // Add error message to the chat
        const timeoutMessage: ErrorMessage = {
          type: 'error',
          role: 'assistant',
          content: '',
          error: {
            type: ChatErrorType.TIMEOUT,
            message: 'Request timed out after 2 minutes',
          },
          showDetails: false,
        };
        this.messages.push(timeoutMessage);

        this.cancelStream();
        this.scrollToBottom();
      }
    }, TIMEOUT_DURATION);

    try {
      const chatConfig = {
        model: 'qwen2.5-coder:32b-instruct-q4_K_M',
        endpoint: this.selectedEndpoint,
        timeoutDuration: TIMEOUT_DURATION,
      };

      const stream$ = await this.chatService.streamResponse(
        this.messages,
        chatConfig,
        this.abortController.signal,
      );

      stream$.subscribe({
        next: (response) => {
          if (response.error) {
            // Remove the incomplete assistant message
            if (
              this.messages.length > 0 &&
              this.messages[this.messages.length - 1].role === 'assistant'
            ) {
              this.messages.pop();
            }

            // Add error message
            const errorMessage: ErrorMessage = {
              type: 'error',
              role: 'assistant',
              content: '',
              error: response.error,
              showDetails: false,
            };
            this.messages.push(errorMessage);
            this.scrollToBottom();
          } else if (response.content) {
            this.currentResponse += response.content;
            clearTimeout(this.typeTimeout);
            this.typeResponse(this.currentResponse);
          }
        },
        error: (error) => {
          console.error('Stream error:', error);
        },
        complete: () => {
          clearTimeout(this.streamTimeout);
          this.loading = false;
          this.abortController = null;
          this.prompt = '';
        },
      });
    } catch (error) {
      clearTimeout(this.streamTimeout);
      this.loading = false;
      this.abortController = null;
      this.prompt = '';
      console.error('Error:', error);
    }
  }
}
