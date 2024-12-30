import { Component, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-ollama-test',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './ollama-test.component.html',
  styleUrl: './ollama-test.component.scss'
})
export class OllamaTestComponent {
  prompt: string = '';
  response: string = '';
  displayedResponse: string = '';
  loading: boolean = false;
  error: string | null = null;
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
    this.cdr.detectChanges();
  }

  private async typeResponse(text: string) {
    const currentLength = this.displayedResponse.length;
    const targetLength = text.length;

    if (currentLength < targetLength) {
      this.displayedResponse = text.slice(0, currentLength + 1);
      this.cdr.detectChanges();

      this.typeTimeout = setTimeout(() => {
        this.typeResponse(text);
      }, this.typingSpeed);
    }
  }

  async sendPrompt() {
    if (!this.prompt.trim()) return;

    // Cancel any existing stream
    this.cancelStream();

    this.loading = true;
    this.error = null;
    this.response = '';
    this.displayedResponse = '';
    this.abortController = new AbortController();
    this.cdr.markForCheck();

    // Set a 2-minute timeout for the entire stream
    const TIMEOUT_DURATION = 120000; // 2 minutes
    this.streamTimeout = setTimeout(() => {
      if (this.loading) {
        this.error = 'Request timed out after 2 minutes';
        this.cancelStream();
      }
    }, TIMEOUT_DURATION);

    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream',
        },
        body: JSON.stringify({
          model: 'qwen2.5-coder:32b-instruct-q4_K_M',
          prompt: this.prompt,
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
          if (line.trim()) {
            try {
              const data = JSON.parse(line);
              if (data.response) {
                this.response += data.response;
                // Update display with typing effect
                clearTimeout(this.typeTimeout);
                this.typeResponse(this.response);
              }
              if (data.done) {
                console.log('Stream completed');
              }
            } catch (e) {
              console.warn('Failed to parse line:', line);
            }
          }
        }
      }

      // Process any remaining buffer
      if (buffer.trim()) {
        try {
          const data = JSON.parse(buffer);
          if (data.response) {
            this.response += data.response;
            this.typeResponse(this.response);
          }
        } catch (e) {
          console.warn('Failed to parse final buffer:', buffer);
        }
      }

    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        console.log('Stream cancelled by user');
      } else {
        this.error = (error as Error).message || 'An error occurred';
        console.error('Error:', error);
      }
    } finally {
      clearTimeout(this.streamTimeout);
      this.loading = false;
      this.abortController = null;
      this.cdr.detectChanges();
    }
  }
}
