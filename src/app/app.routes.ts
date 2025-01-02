import { Routes } from '@angular/router';
import { TestComponent } from './test/test.component';
import { ChatComponent } from './chat/chat.component';

export const routes: Routes = [
  { path: '', component: TestComponent },
  { path: 'ai', component: ChatComponent },
];
