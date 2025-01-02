export interface ApiMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  toolCalls?: Array<{
    name: string;
    parameters: Record<string, any>;
  }>;
  toolResponse?: string;
}