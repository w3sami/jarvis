import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {firstValueFrom, Observable} from 'rxjs';
import { environment } from '../../environments/environment';

export interface ChatThread {
  id: number;
  title: string;
  updated_at: string;
}

export interface ChatMessages {
  messages: any[];
}

@Injectable({
  providedIn: 'root',
})
export class ChatApiService {
  private apiUrl = `${environment.apiUrl}/_chat`;

  constructor(private http: HttpClient) {}

  // Store or update chat thread
  saveThread(
    title: string | undefined,
    messages: any[],
    threadId?: number,
  ): Observable<{ success: boolean; id: number }> {
    return this.http.post<{ success: boolean; id: number }>(this.apiUrl, {
      id: threadId,
      title,
      messages,
    });
  }

  // Get list of threads
  getThreads(): Observable<ChatThread[]> {
    return this.http.get<ChatThread[]>(`${this.apiUrl}/threads`);
  }

  // Get messages for a specific thread
  getMessages(threadId: number): Observable<ChatMessages> {
    return this.http.get<ChatMessages>(`${this.apiUrl}/${threadId}`);
  }

  // Delete a thread
  deleteThread(threadId: number): Observable<{ success: boolean }> {
    return this.http.delete<{ success: boolean }>(`${this.apiUrl}/${threadId}`);
  }

  tool(toolName: string,parameters: Record<string, any> ): Promise<any> {
    return firstValueFrom(
      this.http.post(`/api/tools/${toolName}`, parameters)
    );
  }
}
