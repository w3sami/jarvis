import { Component, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  ChatService,
  ChatMessage,
  ChatErrorType,
  ChatError,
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
  private typingSpeed = 1; // Milliseconds per character
  private typeTimeout: any = null;
  private streamTimeout: any = null;

  constructor(
    private chatService: ChatService,
    private cdr: ChangeDetectorRef,
  ) {}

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
      content: userPrompt,
    });

    // Add initial assistant message
    this.messages.push({
      role: 'assistant',
      content: '',
      isTyping: true,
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
        if (
          this.messages.length > 0 &&
          this.messages[this.messages.length - 1].role === 'assistant'
        ) {
          this.messages.pop();
        }

        // Add error message to the chat
        this.messages.push({
          role: 'assistant',
          content: '',
          error: {
            type: ChatErrorType.TIMEOUT,
            message: 'Request timed out after 2 minutes',
          },
          showDetails: false,
        });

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
            this.messages.push({
              role: 'assistant',
              content: '',
              error: response.error,
              showDetails: false,
            });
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
