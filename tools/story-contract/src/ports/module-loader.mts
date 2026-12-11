/** Loads a module afresh (never a cached copy) and answers its namespace. */
export interface ModuleLoader {
  load(file: string): Promise<Readonly<Record<string, unknown>>>;
}
