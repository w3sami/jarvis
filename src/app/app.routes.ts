import { Routes } from '@angular/router';
import { TestComponent } from './test/test.component';
import {OllamaTestComponent} from './ollama-test/ollama-test.component';

export const routes: Routes = [
  { path: '', component: TestComponent },
  { path: 'ai', component: OllamaTestComponent }
];
