import { Routes } from '@angular/router';
import { ChatComponent } from './chat/chat.component';
import { ChatListComponent } from './chat/chat-list.component';

export const routes: Routes = [
  {
    path: 'chat',
    children: [
      { path: '', component: ChatComponent },
      { path: ':id', component: ChatComponent },
    ],
  },
  { path: 'chats', component: ChatListComponent },
];
