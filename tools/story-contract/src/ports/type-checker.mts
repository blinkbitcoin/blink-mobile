/** A type error, by file and 1-based line. */
export type TypeDiagnostic = {
  readonly file: string;
  readonly line: number;
  readonly message: string;
};

/** Type-checks TypeScript files as the consumer's step library is checked. */
export interface TypeChecker {
  check(files: readonly string[]): Promise<readonly TypeDiagnostic[]>;
}
