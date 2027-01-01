/**
 * The Breez wallet library on the virtual phone: the real library, in the build Breez
 * publishes for a computer (`@breeztech/breez-sdk-spark`, same version as the phone package),
 * on Breez's regtest network as on an emulator.
 *
 * The two packages are generated from the same Rust code by different tools, so the same
 * value has two shapes: `Network.Regtest` here is `"regtest"` there, `new Seed.Mnemonic({…})`
 * is `{ type: "mnemonic", … }`, and a satoshi amount is a bigint here and a number there.
 * Nothing is listed by hand: both packages' type files are read, and every value is converted
 * by the type its call declares. The phone package's own enums and classes are the real ones,
 * so the app's `instanceOf` and tag checks hold.
 */
import fs from 'node:fs';
import { join } from 'node:path';
import { diskPath, never, phone, processOf, strict } from '@blinkbitcoin/story-contract/jest';

type Direction = 'toComputer' | 'toPhone';
type Fields = Map<string, string>;
type Variant = { fields: Fields; whole?: string };
type Call = { params: string[]; result: string };
type Schema = {
  records: Map<string, Fields>;
  enums: Set<string>;
  unions: Map<string, Map<string, Variant>>;
  /** Every class of the computer build (the wallet itself, a signer), with its methods. */
  classes: Map<string, Map<string, Call>>;
  functions: Map<string, Call>;
  /** Fields the phone package types as bigint: per record, and by name anywhere. */
  bigByRecord: Map<string, Set<string>>;
  bigAnywhere: Set<string>;
  /** Fields the phone package types as raw bytes (an ArrayBuffer), per record. */
  bytesByRecord: Map<string, Set<string>>;
  /**
   * The kinds of error the phone package throws (`SdkError.InvalidInput`), each with what it
   * holds: null for one text, or the names of its fields (none for a kind that holds nothing).
   */
  errors: Map<string, string[] | null>;
};
type Loose = Record<string, unknown>;

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Splits at a separator that is not inside brackets or quotes. */
const splitTop = (text: string, separator: string): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let from = 0;
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at];
    if (char === '"') quoted = !quoted;
    if (quoted) continue;
    if ('{(<['.includes(char)) depth += 1;
    else if ('})]'.includes(char) || (char === '>' && text[at - 1] !== '=')) depth -= 1;
    else if (depth === 0 && char === separator) {
      parts.push(text.slice(from, at));
      from = at + 1;
    }
  }
  parts.push(text.slice(from));
  return parts.map((part) => part.trim()).filter((part) => part !== '');
};

const fieldsOf = (body: string): Fields => {
  const fields: Fields = new Map();
  for (const statement of splitTop(body.replaceAll('\n', ' '), ';')) {
    const match = /^(\w+)\??:\s*(.+)$/s.exec(statement);
    if (match) fields.set(match[1], match[2].trim());
  }
  return fields;
};

const callOf = (params: string, result: string): Call => ({
  params: splitTop(params, ',').map((param) => param.slice(param.indexOf(':') + 1).trim()),
  result: /^Promise<(.+)>$/s.exec(result.trim())?.[1] ?? result.trim(),
});

/** Without comments, which the phone package writes within a type too: `maxFeeSats: (u64) bigint`. */
const uncommented = (types: string): string => types.replace(/\/\*[\s\S]*?\*\//g, '');

const readSchema = (computerTypes: string, commentedPhoneTypes: string): Schema => {
  const text = uncommented(computerTypes);
  const phoneTypes = uncommented(commentedPhoneTypes);
  const schema: Schema = {
    records: new Map(),
    enums: new Set(),
    unions: new Map(),
    classes: new Map(),
    functions: new Map(),
    bigByRecord: new Map(),
    bigAnywhere: new Set(),
    bytesByRecord: new Map(),
    errors: new Map(),
  };
  for (const [, name, body] of text.matchAll(/^export interface (\w+)[^{]*\{\n([\s\S]*?)^\}/gm))
    schema.records.set(name, fieldsOf(body));
  for (const [, name, raw] of text.matchAll(/^export type (\w+) =([\s\S]*?);\n/gm)) {
    const parts = splitTop(raw, '|');
    if (parts.every((part) => /^"[^"]*"$/.test(part))) {
      schema.enums.add(name);
      continue;
    }
    const variants = new Map<string, Variant>();
    for (const part of parts) {
      const [shape, whole] = splitTop(part.replace(/^\((.*)\)$/s, '$1'), '&');
      const match = /^\{\s*type:\s*"(\w+)"\s*;?(.*)\}$/s.exec(shape);
      // A shape nobody wrote a rule for must not go through unconverted, and unnoticed.
      if (!match)
        throw new Error(
          `virtual phone: the converter does not know the shape of the Breez library's type ${name}: ${part}`,
        );
      variants.set(match[1], { fields: fieldsOf(match[2]), whole });
    }
    schema.unions.set(name, variants);
  }
  for (const [, owner, body] of text.matchAll(/^export class (\w+) \{\n([\s\S]*?)^\}/gm)) {
    const methods = new Map<string, Call>();
    for (const [, name, params, result] of body.matchAll(/^\s+(\w+)\(([^)]*)\):\s*(.+);$/gm))
      methods.set(name, callOf(params, result));
    schema.classes.set(owner, methods);
  }
  for (const [, name, params, result] of text.matchAll(
    /^export function (\w+)\(([^)]*)\):\s*(.+);$/gm,
  ))
    schema.functions.set(name, callOf(params, result));

  const big = /(\w+)\??:\s*(?:Array<\s*)?bigint\b/g;
  for (const [, name] of phoneTypes.matchAll(big)) schema.bigAnywhere.add(name);
  const bytes = /(\w+)\??:\s*ArrayBuffer\b/g;
  for (const [, name, body] of phoneTypes.matchAll(/^export type (\w+) = \{\n([\s\S]*?)^\};/gm)) {
    schema.bigByRecord.set(name, new Set([...body.matchAll(big)].map((match) => match[1])));
    schema.bytesByRecord.set(name, new Set([...body.matchAll(bytes)].map((match) => match[1])));
  }
  const kinds = /^export declare const SdkError: Readonly<\{\n([\s\S]*?)^\}>;/m.exec(
    phoneTypes,
  ) as RegExpExecArray;
  for (const [, tag, params] of kinds[1].matchAll(/^ {4}(\w+): \{\s+new \(([^)]*)\)/gm)) {
    const given = params.trim();
    const fields = [...given.matchAll(/(\w+)\??:/g)].map((match) => match[1]).slice(1);
    schema.errors.set(tag, given === '' ? [] : given.startsWith('inner:') ? fields : null);
  }
  return schema;
};

/**
 * What an error of the computer build says only in its text. The phone package's own notes
 * give the words, "for bindings that only see the text": a conversion's amount out of range
 * starts with "Conversion amount is below the minimum" or "… is above the maximum".
 */
const SAID_IN_TEXT: Record<string, (message: string) => Loose> = {
  ConversionAmountOutOfRange: (message) => ({
    tooSmall: message.includes('Conversion amount is below the minimum'),
  }),
};

const withoutOptional = (type: string): string =>
  splitTop(type, '|')
    .filter((part) => part !== 'undefined' && part !== 'null')
    .join(' | ');

const asBigint = (value: unknown): unknown =>
  typeof value === 'number' ? BigInt(Math.trunc(value)) : value;

/** The converter between the two packages' shapes, for the phone package given. */
const converter = (schema: Schema, phonePackage: Loose) => {
  const big = (owner: string, field: string): boolean =>
    schema.bigByRecord.get(owner)?.has(field) ?? schema.bigAnywhere.has(field);

  const fields = (value: Loose, declared: Fields, direction: Direction, owner: string): Loose => {
    const out: Loose = {};
    for (const [name, type] of declared) {
      let converted = convert(value[name], type, direction);
      if (direction === 'toPhone' && big(owner, name)) {
        converted = Array.isArray(converted) ? converted.map(asBigint) : asBigint(converted);
      }
      // Raw bytes are a list of numbers on the computer and an ArrayBuffer on the phone.
      if (
        direction === 'toPhone' &&
        Array.isArray(converted) &&
        schema.bytesByRecord.get(owner)?.has(name)
      )
        converted = Uint8Array.from(converted as number[]).buffer;
      if (converted !== undefined || direction === 'toPhone') out[name] = converted;
    }
    return out;
  };

  const union = (value: Loose, name: string, direction: Direction): unknown => {
    const variants = schema.unions.get(name) as Map<string, Variant>;
    if (direction === 'toComputer') {
      if (typeof value.tag !== 'string') return value;
      const type = lowerFirst(value.tag);
      const variant: Variant = variants.get(type) ?? { fields: new Map() };
      const inner = value.inner;
      if (variant.whole && Array.isArray(inner))
        return { type, ...(convert(inner[0], variant.whole, direction) as Loose) };
      return {
        type,
        ...(inner && typeof inner === 'object'
          ? fields(inner as Loose, variant.fields, direction, name)
          : {}),
      };
    }
    if (typeof value.type !== 'string') return value;
    const tag = upperFirst(value.type);
    const variant: Variant = variants.get(value.type) ?? { fields: new Map() };
    const Made = (phonePackage[name] as Loose | undefined)?.[tag] as
      | (new (
          ...args: unknown[]
        ) => unknown)
      | undefined;
    const inner = variant.whole
      ? convert(value, variant.whole, direction)
      : fields(value, variant.fields, direction, `${name}.${tag}`);
    if (typeof Made !== 'function') return { tag, inner };
    return variant.whole || variant.fields.size > 0 ? new Made(inner) : new Made();
  };

  const convert = (value: unknown, declared: string, direction: Direction): unknown => {
    if (value === undefined || value === null) return undefined;
    const type = withoutOptional(declared);
    if (type.endsWith('[]')) {
      const raw = Object.prototype.toString.call(value) === '[object ArrayBuffer]';
      const items = raw ? new Uint8Array(value as ArrayBuffer) : (value as unknown[]);
      return Array.from(items, (item) => convert(item, type.slice(0, -2), direction));
    }
    const map = /^Map<(.+)>$/s.exec(type);
    if (map) {
      const of = splitTop(map[1], ',')[1];
      const entries = value instanceof Map ? [...value] : Object.entries(value as Loose);
      return new Map(entries.map(([key, item]) => [key, convert(item, of, direction)]));
    }
    if (type === 'number') return typeof value === 'bigint' ? Number(value) : value;
    if (type === 'bigint') return asBigint(value);
    if (schema.enums.has(type)) {
      const names = phonePackage[type] as Loose | undefined;
      if (direction === 'toComputer')
        return typeof value === 'number' && names ? lowerFirst(String(names[value])) : value;
      return names?.[upperFirst(String(value))] ?? value;
    }
    if (schema.unions.has(type)) return union(value as Loose, type, direction);
    const record = schema.records.get(type);
    if (record && typeof value === 'object') return fields(value as Loose, record, direction, type);
    return value;
  };
  return convert;
};

type ComputerSdk = Record<string, (...args: unknown[]) => Promise<unknown>>;
type ComputerBuild = {
  connect: (request: Loose) => Promise<ComputerSdk>;
  defaultConfig: (network: unknown) => Loose;
  defaultExternalSigners: (...args: unknown[]) => {
    breezSigner: ComputerSdk;
    sparkSigner: ComputerSdk;
  };
  initLogging: (
    logger: { log: (entry: { line: string; level: string }) => void },
    filter?: string,
  ) => Promise<void>;
  getSparkStatus: () => Promise<unknown>;
};

const PACKAGES = join(process.cwd(), 'node_modules/@breeztech');
const PHONE_PACKAGE = join(PACKAGES, 'breez-sdk-spark-react-native');
const COMPUTER_ENTRY = join(PACKAGES, 'breez-sdk-spark/nodejs/index.js');

/** What the app imports as `@breeztech/breez-sdk-spark-react-native`. */
export const wallet = (computerEntry = COMPUTER_ENTRY) => {
  // The phone package's own values and classes, without its start-up call into native code.
  const generated: Loose = jest.requireActual(
    join(PHONE_PACKAGE, 'lib/commonjs/generated/breez_sdk_spark.js'),
  );
  const computer: ComputerBuild = jest.requireActual(computerEntry);
  const schema = readSchema(
    fs.readFileSync(join(computerEntry, '..', 'breez_sdk_spark_wasm.d.ts'), 'utf8'),
    fs.readFileSync(
      join(PHONE_PACKAGE, 'lib/typescript/module/src/generated/breez_sdk_spark.d.ts'),
      'utf8',
    ),
  );
  const convert = converter(schema, generated);
  const process = processOf();
  // Anything the phone package still asks of its native half fails by name.
  (globalThis as Loose).NativeBreezSdkSpark = strict('the Breez native library', {});

  /**
   * An error of the computer build, as the phone package's SdkError the app checks for. The
   * computer build names the kind of error (`kind: "invalidInput"`) and says the rest in its
   * text, which leads with the kind's own words ("Invalid input: …"); the phone package has a
   * class per kind (`SdkError.InvalidInput`), holding the text without that lead, or the
   * fields the kind has. Of those fields the computer build's error carries its guide link and
   * no other: the text is its reason, and what the text alone says is read from it.
   */
  const asPhoneError = (error: unknown): unknown => {
    const message = error instanceof Error ? error.message : String(error);
    const carried = error && typeof error === 'object' ? (error as Loose) : {};
    const tag =
      typeof carried.kind === 'string' && schema.errors.has(upperFirst(carried.kind))
        ? upperFirst(carried.kind)
        : 'Generic';
    const Kind = (generated.SdkError as Record<string, new (...args: unknown[]) => unknown>)[tag];
    const named = schema.errors.get(tag) as string[] | null;
    if (named === null) {
      const lead = `${tag.replace(/(?!^)[A-Z]/g, (letter) => ` ${letter}`)}: `;
      return new Kind(
        message.toLowerCase().startsWith(lead.toLowerCase()) ? message.slice(lead.length) : message,
      );
    }
    if (named.length === 0) return new Kind();
    const told: Loose = { reason: message, ...SAID_IN_TEXT[tag]?.(message), ...carried };
    return new Kind(Object.fromEntries(named.map((name) => [name, told[name]])));
  };

  /** An object of the computer build (the wallet, a signer) as the phone package's own of that class. */
  const onPhone = (sdk: ComputerSdk, className: string) => {
    const made = new Map<string, unknown>();
    const call = (name: string) => {
      // What every object of the phone package carries, to give its native half back at once.
      if (name === 'uniffiDestroy' && typeof sdk.free === 'function') return () => void sdk.free();
      const declared = schema.classes.get(className)?.get(name);
      if (!declared || typeof sdk[name] !== 'function')
        throw new Error(`virtual phone: the Breez library's ${className}.${name} is not simulated`);
      if (name === 'addEventListener')
        return async (listener: { onEvent: (event: unknown) => unknown }) =>
          sdk.addEventListener({
            onEvent: (event: unknown) => {
              if (process.alive()) void listener.onEvent(convert(event, 'SdkEvent', 'toPhone'));
            },
          });
      return async (...args: unknown[]) => {
        if (!process.alive()) return never();
        try {
          const result = await sdk[name](
            ...args.map((arg, at) => convert(arg, declared.params[at] ?? '', 'toComputer')),
          );
          return process.alive() ? convert(result, declared.result, 'toPhone') : never();
        } catch (error) {
          if (!process.alive()) return never();
          throw asPhoneError(error);
        }
      };
    };
    return new Proxy(
      {},
      {
        get: (_target, name) => {
          if (typeof name !== 'string' || name === 'then') return undefined;
          if (!made.has(name)) made.set(name, call(name));
          return made.get(name);
        },
      },
    );
  };

  const connect = async (request: Loose) => {
    const asked = convert(request, 'ConnectRequest', 'toComputer') as Loose;
    asked.storageDir = diskPath(String(request.storageDir));
    fs.mkdirSync(asked.storageDir as string, { recursive: true });
    let sdk: ComputerSdk;
    try {
      sdk = await computer.connect(asked);
    } catch (error) {
      if (!process.alive()) return never();
      throw asPhoneError(error);
    }
    // The wallet's connections end with the app's process, also when it ended before they began.
    const disconnect = () => void sdk.disconnect().catch(() => undefined);
    if (!process.alive()) {
      disconnect();
      return never();
    }
    phone().running.connections.add({ close: disconnect });
    return onPhone(sdk, 'BreezSdk');
  };

  const module = {
    ...generated,
    connect,
    defaultConfig: (network: unknown) =>
      convert(
        computer.defaultConfig(convert(network, 'Network', 'toComputer')),
        'Config',
        'toPhone',
      ),
    // The signers a recovery phrase gives, with no wallet connected: the app reads the
    // wallet's identity from one. The two halves are the computer build's own objects.
    defaultExternalSigners: (...args: unknown[]) => {
      const declared = (schema.functions.get('defaultExternalSigners') as Call).params;
      try {
        const both = computer.defaultExternalSigners(
          ...args.map((arg, at) => convert(arg, declared[at] ?? '', 'toComputer')),
        );
        return {
          breezSigner: onPhone(both.breezSigner, 'ExternalBreezSignerHandle'),
          sparkSigner: onPhone(both.sparkSigner, 'ExternalSparkSignerHandle'),
        };
      } catch (error) {
        throw asPhoneError(error);
      }
    },
    // The library's log: `sdk.log` in the folder the app names, opened at once and never
    // closed while the process lives, and each entry handed to the app's own listener too.
    // The computer build has the entries and no file, so the file is written here.
    initLogging: (
      logDir?: string,
      appLogger?: { log: (entry: unknown) => void },
      logFilter?: string,
    ) => {
      const file = logDir === undefined ? null : join(diskPath(logDir), 'sdk.log');
      if (file) {
        fs.mkdirSync(join(file, '..'), { recursive: true });
        fs.closeSync(fs.openSync(file, 'a'));
      }
      const log = (entry: { line: string; level: string }) => {
        if (!process.alive()) return;
        if (file)
          fs.appendFileSync(file, `[${new Date().toISOString()} ${entry.level}] ${entry.line}\n`);
        appLogger?.log(convert(entry, 'LogEntry', 'toPhone'));
      };
      // The phone's call answers at once; a logger that could not be installed says so nowhere.
      void computer.initLogging({ log }, logFilter).catch(() => undefined);
    },
    getSparkStatus: async () =>
      convert(
        await computer.getSparkStatus(),
        (schema.functions.get('getSparkStatus') as Call).result,
        'toPhone',
      ),
  };
  return { __esModule: true, ...module, default: module };
};
