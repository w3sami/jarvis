import { Component, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { WhisperService } from '../../services/whisper.service';

@Component({
  selector: 'app-audio-transcription',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="audio-transcription">
      <button (click)="toggleRecording()">
        {{ isRecording ? 'Stop Recording' : 'Start Recording' }}
      </button>
      <div class="transcription" *ngIf="transcription">
        {{ transcription }}
      </div>
    </div>
  `,
  styles: [`
    .audio-transcription {
      padding: 20px;
    }
    button {
      padding: 10px 20px;
      background-color: #007bff;
      color: white;
      border: none;
      border-radius: 4px;
      cursor: pointer;
    }
    button:hover {
      background-color: #0056b3;
    }
    .transcription {
      margin-top: 20px;
      padding: 10px;
      border: 1px solid #ccc;
      border-radius: 4px;
    }
  `]
})
export class AudioTranscriptionComponent implements OnDestroy {
  isRecording = false;
  transcription = '';
  private audioContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;

  constructor(private whisperService: WhisperService) {}

  async toggleRecording() {
    if (this.isRecording) {
      this.stopRecording();
    } else {
      await this.startRecording();
    }
  }

  private async startRecording() {
    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.audioContext = new AudioContext();
      const source = this.audioContext.createMediaStreamSource(this.mediaStream);
      this.processor = this.audioContext.createScriptProcessor(1024, 1, 1);

      source.connect(this.processor);
      this.processor.connect(this.audioContext.destination);

      this.whisperService.startStreaming().subscribe({
        next: (text) => {
          this.transcription = text;
        },
        error: (error) => {
          console.error('Transcription error:', error);
          this.stopRecording();
        }
      });

      this.processor.onaudioprocess = (e) => {
        const audioData = e.inputBuffer.getChannelData(0);
        this.whisperService.sendAudioData(audioData);
      };

      this.isRecording = true;
    } catch (error) {
      console.error('Error starting recording:', error);
    }
  }

  private stopRecording() {
    if (this.processor) {
      this.processor.disconnect();
      this.processor = null;
    }

    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(track => track.stop());
      this.mediaStream = null;
    }

    this.whisperService.stopStreaming();
    this.isRecording = false;
  }

  ngOnDestroy() {
    this.stopRecording();
  }
}