import { Injectable } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class WhisperService {
  private ws: WebSocket | null = null;
  private transcriptionSubject = new Subject<string>();

  constructor() {}

  startStreaming(): Observable<string> {
    if (this.ws) {
      this.ws.close();
    }

    this.ws = new WebSocket(`${environment.wsUrl}/api/whisper`);

    console.log(this.ws);
    this.ws.onmessage = (event) => {
      try {
        console.log(event.data);
        const data = JSON.parse(event.data);
        if (data.error) {
          console.error('Whisper error:', data.error);
          this.transcriptionSubject.error(data.error);
        } else {
          this.transcriptionSubject.next(data.text);
        }
      } catch (error) {
        console.error('Error parsing WebSocket message:', error);
      }
    };

    this.ws.onerror = (error) => {
      console.error('WebSocket error:', error);
      this.transcriptionSubject.error('WebSocket connection error');
    };

    return this.transcriptionSubject.asObservable();
  }

  sendAudioData(audioData: Float32Array) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(audioData);
    }
  }

  stopStreaming() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
