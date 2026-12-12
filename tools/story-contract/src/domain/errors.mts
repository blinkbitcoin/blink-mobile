/** Why an operation failed, so callers and tests branch on a code rather than a message. */
export type ErrorCode =
  | 'usage'
  | 'config'
  | 'source'
  | 'unknown-heading'
  | 'area-mismatch'
  | 'missing-title'
  | 'missing-gherkin'
  | 'multiple-gherkin'
  | 'unclosed-gherkin'
  | 'trailing-content'
  | 'missing-feature-line'
  | 'no-stories'
  | 'duplicate-id'
  | 'invalid-feature'
  | 'not-imported'
  | 'drift'
  | 'inconsistent'
  | 'invalid-step-library'
  | 'ambiguous-step'
  | 'duplicate-scenario'
  | 'invalid-override'
  | 'pending'
  | 'unsupported'
  | 'llm'
  | 'invalid-proposal'
  | 'budget'
  | 'fixture'
  | 'red'
  | 'runner'
  | 'coverage';

export class StoryContractError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'StoryContractError';
    this.code = code;
  }
}

export function fail(code: ErrorCode, message: string): never {
  throw new StoryContractError(code, message);
}
