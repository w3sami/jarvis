export interface ToolResponse {
  output?: string;
  error?: string;
}

export class BaseTools {
  protected async processToolResponse<T>(
    action: () => Promise<T>,
    outputTransform?: (result: T) => string
  ): Promise<ToolResponse> {
    try {
      const result = await action();
      if (result instanceof Error) {
        throw result;
      }
      return { 
        output: outputTransform ? 
          outputTransform(result) : 
          (typeof result === 'object' ? 
            JSON.stringify(result, null, 2) : 
            String(result))
      };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message :
          typeof error === 'string' ? error :
          JSON.stringify(error)
      };
    }
  }

  protected createToolError(message: string): Error {
    const error = new Error(message);
    error.name = 'ToolError';
    return error;
  }
}
