import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { ChatService, ChatErrorType } from './chat.service';
import { ChatApiService } from './chat-api.service';
import { ChatMessage } from './chat-message.model';

export interface ApiEndpoint {
  id: 'chat' | 'generate';
  name: string;
}

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './chat.component.html',
  styleUrl: './chat.component.scss',
})
export class ChatComponent implements OnInit {
  prompt: string = '';
  messages: ChatMessage[] = [];
  currentResponse: string = '';
  loading: boolean = false;

  apiEndpoints: ApiEndpoint[] = [
    { id: 'generate', name: 'Code Generation API' },
    { id: 'chat', name: 'Chat API' },
  ];
  selectedEndpoint: 'chat' | 'generate' = 'chat';
  private abortController: AbortController | null = null;
  private typingSpeed = 100;
  private typeTimeout: any = null;
  private streamTimeout: any = null;
  private waitingInterval: any = null;
  private requestStartTime: number = 0;
  public charsRemaining = 0;

  constructor(
    private route: ActivatedRoute,
    private chatService: ChatService,
    private chatApiService: ChatApiService,
  ) {}

  ngOnInit(): void {
    this.route.paramMap.subscribe((params) => {
      const threadId = Number(params.get('id'));
      if (threadId) {
        this.loading = true;
        this.chatApiService.getMessages(threadId).subscribe({
          next: (response) => {
            this.messages = this.chatService.loadThread(
              threadId,
              response.messages,
            );
            this.loading = false;
          },
          error: (error) => {
            console.error('Error loading chat messages:', error);
            this.loading = false;
          },
        });
      }
    });
  }

  cancelStream() {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    this.loading = false;
    clearTimeout(this.streamTimeout);
    clearTimeout(this.typeTimeout);
    clearInterval(this.waitingInterval);
  }

  private async typeResponse(text: string) {
    if (!this.messages.length) return;

    const lastMessage = this.messages[this.messages.length - 1];
    if (!lastMessage.isBaseMessage()) return;

    // If this is the first character being typed, initialize timing
    if (lastMessage.content.length === 0) {
      clearInterval(this.waitingInterval); // Stop the waiting timer
      lastMessage.processTime =
        Date.now() - (this.requestStartTime || Date.now());
      lastMessage.responseTime = 0;
    }

    const currentLength = lastMessage.content.length;
    const targetLength = text.length;

    if (currentLength < targetLength) {
      lastMessage.content = text.slice(0, currentLength + 1);

      // Update response time as we type
      lastMessage.responseTime =
        Date.now() - (this.requestStartTime || Date.now());

      // Calculate delay based on remaining characters
      const remainingChars = targetLength - currentLength;
      const percentRemaining = remainingChars / targetLength;
      this.charsRemaining = remainingChars;
      // Faster typing when more text remains, slower as we near the end
      // Adding a small base delay (0.2) to prevent it from being too fast at the start
      const dynamicDelay = 100 - remainingChars;

      this.typeTimeout = setTimeout(() => {
        this.typeResponse(text);
      }, dynamicDelay);
      lastMessage.isTyping = true;
    } else {
      lastMessage.isTyping = false;
      // Final update to response time
      lastMessage.responseTime =
        Date.now() - (this.requestStartTime || Date.now());
      this.scrollToBottom();
    }
  }

  formatTime(ms: number | undefined): string {
    if (!ms) return '0s';

    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;

    if (minutes === 0) {
      return `${remainingSeconds}s`;
    }
    return `${minutes}m ${remainingSeconds}s`;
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
    message.toggleErrorDetails();
  }

  handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (this.prompt.trim()) {
        this.sendPrompt();
      }
    }
  }

  async sendPrompt(followUp: boolean = false) {
    if (!followUp && !this.prompt.trim()) return;

    // Cancel any existing stream
    this.cancelStream();

    // Initialize request start time
    this.requestStartTime = Date.now();

    if (!followUp) {
      const userPrompt = this.prompt.trim();
      this.prompt = ''; // Clear input immediately after getting the value

      // Add user message
      const userMessage = ChatMessage.createBaseMessage('user', userPrompt);
      this.messages.push(userMessage);
    }

    // Add initial assistant message
    const assistantMessage = ChatMessage.createBaseMessage(
      'assistant',
      '',
      true,
    );
    assistantMessage.processTime = 0; // Initialize to 0 for waiting display
    this.messages.push(assistantMessage);

    // Start waiting time interval
    this.waitingInterval = setInterval(() => {
      const lastMessage = this.messages[this.messages.length - 1];
      if (lastMessage && lastMessage.isBaseMessage()) {
        lastMessage.processTime = Date.now() - this.requestStartTime;
      }
    }, 100); // Update every 100ms

    // Scroll to bottom after adding messages
    this.scrollToBottom();

    this.loading = true;
    this.currentResponse = '';
    this.abortController = new AbortController();

    // Set a 2-minute timeout for the entire stream
    const TIMEOUT_DURATION = 1200000; // 2 minutes
    this.streamTimeout = setTimeout(() => {
      if (this.loading) {
        // Add error message to the chat
        const timeoutMessage = ChatMessage.createErrorMessage(
          'assistant',
          {
            type: ChatErrorType.TIMEOUT,
            message: 'Request timed out after 2 minutes',
          },
          false,
        );
        this.messages.push(timeoutMessage);

        this.cancelStream();
        this.scrollToBottom();
      }
    }, TIMEOUT_DURATION);

    try {
      const chatConfig = {
        model: 'qwen2.5-coder:32b-instruct-q4_K_M',
        //model: 'deepseek-r1:32b', // sadly no tool support :(:(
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
            const errorMessage = ChatMessage.createErrorMessage(
              'assistant',
              response.error,
              false,
            );
            this.messages.push(errorMessage);
            this.scrollToBottom();
            if (response.error.details.type === 'TOOL' && response.error.details.error?.error) {
              this.messages.push(ChatMessage.createBaseMessage(
                'assistant',
                'tool errored with: ' + response.error.details.error.error,
                false,
              ));
              this.sendPrompt(true);
            }
          } else if (response.content) {
            if (response.isToolResponse) {
              // For tool responses, update the message content immediately
              const lastMessage = this.messages[this.messages.length - 1];
              if (lastMessage && lastMessage.isBaseMessage()) {
                lastMessage.content = lastMessage.content + (lastMessage.content ? '\n' : '') + response.content;
                lastMessage.isTyping = false;
                this.scrollToBottom();

                this.sendPrompt(true);
              }
            } else {
              // For regular responses, continue with the typing animation
              this.currentResponse += response.content;
              clearTimeout(this.typeTimeout);
              this.typeResponse(this.currentResponse);
            }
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

          // Save the chat thread after getting complete response
          if (
            this.messages.length > 0 &&
            !this.messages[this.messages.length - 1].isErrorMessage()
          ) {
            this.chatService.saveThread(this.messages).subscribe({
              next: (threadId) => {
                console.log('Chat thread saved with ID:', threadId);
              },
              error: (error) => {
                console.error('Error saving chat thread:', error);
              },
            });
          }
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
