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
      if (outputTransform) {
        return { output: outputTransform(result) };
      }
      console.log(result);
      return { output: String(result) };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message :
        typeof error === 'string' ? error :
          error ? JSON.stringify(error) :
            'Unknown error occurred';

      return { error: errorMessage };
    }
  }

  protected createToolError(message: string): Error {
    const error = new Error(message);
    error.name = 'ToolError';
    return error;
  }
}
