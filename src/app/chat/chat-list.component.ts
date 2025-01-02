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
      <button class="new-chat-button" (click)="startNewChat()">
        Start New Chat
      </button>
      <div *ngFor="let thread of threads" class="chat-item">
        <div (click)="loadChat(thread)">
          <div class="chat-title">{{ thread.title || 'Untitled Chat' }}</div>
          <div class="chat-date">{{ thread.updated_at | date: 'd.M.yyyy HH:mm' }}</div>
        </div>
        <button
          class="delete-button"
          (dblclick)="deleteThread(thread)"
          title="Double-click to delete"
        >
          Delete
        </button>
      </div>
    </div>
  `,
  styles: [
    `
      .chat-list {
        padding: 1rem;
        height: 100%;
        overflow-y: auto;
      }
      .chat-item {
        padding: 0.75rem;
        border-bottom: 1px solid #eee;
        transition: background-color 0.2s;
        display: flex;
        justify-content: space-between;
        align-items: center;
      }
      .chat-item:hover {
        background-color: #e9ecef;
      }
      .chat-item > div {
        flex-grow: 1;
        cursor: pointer;
      }
      .delete-button {
        padding: 0.4rem 0.8rem;
        background-color: #dc3545;
        color: white;
        border: none;
        border-radius: 4px;
        cursor: pointer;
        font-size: 0.9rem;
        opacity: 0.7;
        transition: opacity 0.2s;
      }
      .delete-button:hover {
        opacity: 1;
      }
      .chat-title {
        font-weight: bold;
        margin-bottom: 0.25rem;
      }
      .chat-date {
        font-size: 0.8rem;
        color: #666;
      }
      .new-chat-button {
        display: block;
        width: 100%;
        padding: 0.75rem;
        margin: 1rem 0;
        background-color: #007bff;
        color: white;
        border: none;
        border-radius: 4px;
        cursor: pointer;
        font-size: 1rem;
        transition: background-color 0.2s;
      }
      .new-chat-button:hover {
        background-color: #0056b3;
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
    this.chatService.reloadThreadList = () => this.loadThreads();
  }

  loadThreads(): void {
    this.chatApiService.getThreads().subscribe({
      next: (threads) => {
        this.threads = threads;
      },
      error: (error: any) => {
        console.error('Error loading chat threads:', error);
      },
    });
  }

  loadChat(thread: ChatThread): void {
    this.router.navigate(['/chat', thread.id]);
  }

  startNewChat(): void {
    this.router.navigate(['/chat']);
    this.chatService.clearCurrentThread();
  }

  deleteThread(thread: ChatThread): void {
    if (!thread.id) return;

    this.chatApiService.deleteThread(thread.id).subscribe({
      next: () => {
        // Remove the thread from the local array
        this.threads = this.threads.filter((t) => t.id !== thread.id);
      },
      error: (error: any) => {
        console.error('Error deleting chat thread:', error);
      },
    });
  }
}
