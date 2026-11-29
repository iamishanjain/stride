import type { ProblemDetails } from '@stride/contracts';

export interface FieldIssue {
  readonly path: string;
  readonly message: string;
}

/**
 * Every failure the API reports on purpose is an AppError with a stable machine-readable `code`.
 * Anything else is a bug: it is logged and the client only ever sees a generic 500.
 */
export abstract class AppError extends Error {
  abstract readonly status: number;
  abstract readonly code: string;
  abstract readonly title: string;
  /** Safe to show to the client. Never put internal details here. */
  readonly publicDetail: string | undefined;
  readonly issues: readonly FieldIssue[] | undefined;

  constructor(publicDetail?: string, issues?: readonly FieldIssue[]) {
    super(publicDetail ?? new.target.name);
    this.name = new.target.name;
    this.publicDetail = publicDetail;
    this.issues = issues;
  }
}

export class ValidationError extends AppError {
  readonly status = 400;
  readonly code = 'validation_failed';
  readonly title = 'Request validation failed';
}
export class InvalidJsonError extends AppError {
  readonly status = 400;
  readonly code = 'invalid_json';
  readonly title = 'Malformed JSON body';
}
export class UnauthorizedError extends AppError {
  readonly status = 401;
  readonly code = 'unauthorized';
  readonly title = 'Authentication required';
}
export class ForbiddenError extends AppError {
  readonly status = 403;
  readonly code = 'forbidden';
  readonly title = 'Not allowed';
}
export class NotFoundError extends AppError {
  readonly status = 404;
  readonly code = 'not_found';
  readonly title = 'Not found';
}
export class RequestTimeoutError extends AppError {
  readonly status = 408;
  readonly code = 'request_timeout';
  readonly title = 'Request timed out';
}
export class ConflictError extends AppError {
  readonly status = 409;
  readonly code = 'conflict';
  readonly title = 'Conflict';
}
export class PayloadTooLargeError extends AppError {
  readonly status = 413;
  readonly code = 'payload_too_large';
  readonly title = 'Payload too large';
}
export class UnsupportedMediaTypeError extends AppError {
  readonly status = 415;
  readonly code = 'unsupported_media_type';
  readonly title = 'Unsupported media type';
}
export class RateLimitedError extends AppError {
  readonly status = 429;
  readonly code = 'rate_limited';
  readonly title = 'Too many requests';
}
export class FeatureDisabledError extends AppError {
  readonly status = 404;
  readonly code = 'feature_disabled';
  readonly title = 'Feature unavailable';
}
export class InvalidCredentialsError extends AppError {
  readonly status = 401;
  readonly code = 'invalid_credentials';
  readonly title = 'Invalid credentials';
}
export class MfaRequiredError extends AppError {
  readonly status = 403;
  readonly code = 'mfa_required';
  readonly title = 'Multi-factor authentication required';
}
export class AgeConfirmationRequiredError extends AppError {
  readonly status = 400;
  readonly code = 'age_confirmation_required';
  readonly title = 'Age confirmation required';
}
export class EmailNotVerifiedError extends AppError {
  readonly status = 403;
  readonly code = 'email_not_verified';
  readonly title = 'Email not verified';
}
export class InvalidTokenError extends AppError {
  readonly status = 400;
  readonly code = 'invalid_token';
  readonly title = 'Invalid or expired link';
}
export class InternalError extends AppError {
  readonly status = 500;
  readonly code = 'internal_error';
  readonly title = 'Internal server error';
}
export class ServiceUnavailableError extends AppError {
  readonly status = 503;
  readonly code = 'service_unavailable';
  readonly title = 'Service unavailable';
}

/** The one place an error becomes a response body. Only whitelisted fields leave the process. */
export function toProblem(error: AppError, requestId: string): ProblemDetails {
  return {
    type: `https://stride.app/problems/${error.code}`,
    title: error.title,
    status: error.status,
    code: error.code,
    requestId,
    ...(error.publicDetail === undefined ? {} : { detail: error.publicDetail }),
    ...(error.issues === undefined
      ? {}
      : { errors: error.issues.map((issue) => ({ path: issue.path, message: issue.message })) }),
  };
}
