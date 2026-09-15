export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details: Record<string, unknown> | undefined;

  constructor(input: {
    statusCode: number;
    code: string;
    message: string;
    details?: Record<string, unknown>;
  }) {
    super(input.message);
    this.name = "AppError";
    this.statusCode = input.statusCode;
    this.code = input.code;
    this.details = input.details;
  }
}

export function authRequiredError(): AppError {
  return new AppError({
    statusCode: 401,
    code: "AUTH_REQUIRED",
    message: "請先使用中央大學 Portal 登入。",
  });
}
