import { parse } from 'yaml';
import { fail } from '../domain/errors.mts';
import { type Override, parseOverride } from '../domain/override.mts';
import { toText } from '../domain/text.mts';
import type { FileSystem } from '../ports/file-system.mts';
import type { OverrideStore } from '../ports/override-store.mts';

/** Overrides as YAML files in one directory (`<story id>--<scenario slug>.yaml`). */
export type YamlOverrideOptions = { readonly fs: FileSystem; readonly directory: string };

const parseYaml = (file: string, text: string): unknown => {
  try {
    return parse(text);
  } catch (error) {
    return fail('invalid-override', `${file}: ${(error as Error).message.split('\n', 1)[0]}`);
  }
};

const readOverride = async ({ fs, directory }: YamlOverrideOptions, file: string) => {
  const bytes = (await fs.read(`${directory}/${file}`)) ?? new Uint8Array();
  return parseOverride(file, parseYaml(file, toText(bytes)));
};

export const yamlOverrideStore = (options: YamlOverrideOptions): OverrideStore => ({
  load: async (): Promise<readonly Override[]> => {
    const files = (await options.fs.list(options.directory)).filter((file) =>
      file.endsWith('.yaml'),
    );
    return Promise.all(files.map((file) => readOverride(options, file)));
  },
});
