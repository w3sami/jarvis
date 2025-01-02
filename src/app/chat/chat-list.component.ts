import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { ChatApiService, ChatThread } from './chat-api.service';
import { ChatService } from './chat.service';

@Component({
  selector: 'app-chat-list',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="chat-list">
      <h3>Chat History</h3>
      <div
        *ngFor="let thread of threads"
        class="chat-item"
        (click)="loadChat(thread)"
      >
        <div class="chat-title">{{ thread.title || 'Untitled Chat' }}</div>
        <div class="chat-date">{{ thread.updated_at | date: 'short' }}</div>
      </div>
    </div>
  `,
  styles: [
    `
      .chat-list {
        padding: 1rem;
      }
      .chat-item {
        padding: 0.5rem;
        border-bottom: 1px solid #eee;
        cursor: pointer;
      }
      .chat-item:hover {
        background-color: #f5f5f5;
      }
      .chat-title {
        font-weight: bold;
      }
      .chat-date {
        font-size: 0.8rem;
        color: #666;
      }
    `,
  ],
})
export class ChatListComponent implements OnInit {
  threads: ChatThread[] = [];

  constructor(
    private router: Router,
    private chatApiService: ChatApiService,
    private chatService: ChatService,
  ) {}

  ngOnInit(): void {
    this.loadThreads();
  }

  loadThreads(): void {
    this.chatApiService.getThreads().subscribe({
      next: (threads) => {
        this.threads = threads;
      },
      error: (error) => {
        console.error('Error loading chat threads:', error);
      },
    });
  }

  loadChat(thread: ChatThread): void {
    this.router.navigate(['/chat', thread.id]);
  }
}
