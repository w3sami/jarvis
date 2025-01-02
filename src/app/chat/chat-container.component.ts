import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ChatListComponent } from './chat-list.component';
import { ChatComponent } from './chat.component';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-chat-container',
  standalone: true,
  imports: [CommonModule, ChatListComponent, ChatComponent, RouterOutlet],
  template: `
    <div class="chat-container">
      <div class="chat-list-panel">
        <app-chat-list></app-chat-list>
      </div>
      <div class="chat-panel">
        <router-outlet></router-outlet>
      </div>
    </div>
  `,
  styles: [
    `
      .chat-container {
        display: flex;
        height: 100vh;
        width: 100%;
      }

      .chat-list-panel {
        width: 300px;
        border-right: 1px solid #e0e0e0;
        height: 100%;
        overflow-y: auto;
        background-color: #f8f9fa;
      }

      .chat-panel {
        flex: 1;
        height: 100%;
        overflow: hidden;
      }
    `,
  ],
})
export class ChatContainerComponent {}
