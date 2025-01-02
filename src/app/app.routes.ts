import { Routes } from '@angular/router';
import { ChatContainerComponent } from './chat/chat-container.component';
import { ChatComponent } from './chat/chat.component';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'chat',
    pathMatch: 'full',
  },
  {
    path: 'chat',
    component: ChatContainerComponent,
    children: [
      { path: '', component: ChatComponent },
      { path: ':id', component: ChatComponent },
    ],
  },
];
