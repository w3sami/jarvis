import { Injectable } from '@angular/core';
import {ChatMessage, MessageRole} from './chat-message.model';
import { tools } from './tools';

interface LlamaResponse {
  model: string;
  created_at: string;
  message: {
    role: MessageRole;
    content: string;
    tool_calls?: Array<{
      function: {
        name: string;
        arguments: Record<string, any>;
      };
    }>;
  };
  done: boolean;
  done_reason: string;
  total_duration: number;
  load_duration: number;
  prompt_eval_count: number;
  prompt_eval_duration: number;
  eval_count: number;
  eval_duration: number;
}

interface Tool {
  type: string;
  function: {
    name: string;
    description: string;
    parameters: {
      type: string;
      properties: Record<string, any>;
      required?: string[];
    };
  };
}

interface ValidationError {
  message: string;
  path: string[];
}

@Injectable({
  providedIn: 'root'
})
export class ChatResponseParserService {
  private readonly toolsMap: Map<string, Tool>;

  constructor() {
    // Initialize tools map for faster lookups
    this.toolsMap = new Map(
      tools.map(tool => [tool.function.name, tool])
    );
  }

  parseResponse(response: LlamaResponse): ChatMessage[] {
    const messages: ChatMessage[] = [];

    // Add main content message if not empty
    if (response.message.content) {
      messages.push(ChatMessage.createBaseMessage(
        response.message.role,
        response.message.content
      ));
    }

    // Add tool calls if present
    if (response.message.tool_calls?.length) {
      for (const toolCall of response.message.tool_calls) {
        // Validate tool call
        const validationErrors = this.validateToolCall(
          toolCall.function.name,
          toolCall.function.arguments
        );

        if (validationErrors.length > 0) {
          console.warn(
            `Invalid tool call for ${toolCall.function.name}:`,
            validationErrors
          );
          continue;
        }

        messages.push(ChatMessage.createToolMessage({
          role: response.message.role,
          content: '',
          toolCalls: [{
            name: toolCall.function.name,
            parameters: toolCall.function.arguments
          }]
        }));
      }
    }

    return messages;
  }

  private validateToolCall(
    toolName: string,
    args: Record<string, any>
  ): ValidationError[] {
    const errors: ValidationError[] = [];
    const tool = this.toolsMap.get(toolName);

    if (!tool) {
      errors.push({
        message: `Unknown tool: ${toolName}`,
        path: []
      });
      return errors;
    }

    const schema = tool.function.parameters;

    // Check required parameters
    if (schema.required) {
      for (const requiredParam of schema.required) {
        if (!(requiredParam in args)) {
          errors.push({
            message: `Missing required parameter: ${requiredParam}`,
            path: [requiredParam]
          });
        }
      }
    }

    // Validate parameter types
    for (const [paramName, paramValue] of Object.entries(args)) {
      const paramSchema = schema.properties[paramName];
      if (!paramSchema) {
        errors.push({
          message: `Unknown parameter: ${paramName}`,
          path: [paramName]
        });
        continue;
      }

      // Type validation
      const typeError = this.validateType(
        paramValue,
        paramSchema.type,
        [paramName]
      );
      if (typeError) {
        errors.push(typeError);
      }

      // Additional validations based on parameter type
      if (paramSchema.type === 'array' && Array.isArray(paramValue)) {
        if (paramSchema.minItems && paramValue.length < paramSchema.minItems) {
          errors.push({
            message: `Array must have at least ${paramSchema.minItems} items`,
            path: [paramName]
          });
        }
        if (paramSchema.maxItems && paramValue.length > paramSchema.maxItems) {
          errors.push({
            message: `Array must have at most ${paramSchema.maxItems} items`,
            path: [paramName]
          });
        }
      }
    }

    return errors;
  }

  private validateType(
    value: any,
    expectedType: string,
    path: string[]
  ): ValidationError | null {
    const actualType = Array.isArray(value) ? 'array' : typeof value;

    if (expectedType === 'array' && !Array.isArray(value)) {
      return {
        message: `Expected array, got ${actualType}`,
        path
      };
    }

    if (expectedType !== 'array' && actualType !== expectedType) {
      return {
        message: `Expected ${expectedType}, got ${actualType}`,
        path
      };
    }

    return null;
  }
}
