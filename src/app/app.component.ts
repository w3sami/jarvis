import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AudioTranscriptionComponent } from './components/audio-transcription/audio-transcription.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, AudioTranscriptionComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent {
  title = 'jarvis';
}
