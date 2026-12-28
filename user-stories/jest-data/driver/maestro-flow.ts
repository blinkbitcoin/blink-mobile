/**
 * Runs a Maestro flow file on the driver: the flows that follow a fixture on the phone
 * (`contract.fixtureFlows`), which log the app in and set its developer switches. They are
 * written once, as Maestro flows, and both the emulator and the Jest data adapter run them.
 *
 * A command this does not know fails by name. It never passes silently.
 */
import { readFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { parseAllDocuments } from 'yaml';
import type { Driver, Target } from './driver';

type Command = string | Record<string, unknown>;
type Fields = Record<string, unknown>;

/** A `${…}` of a flow, worked out as Maestro's own JavaScript does, with the fixtures' answers. */
const evaluate = (value: unknown, app: Driver): unknown => {
  if (typeof value !== 'string' || !value.includes('${')) return value;
  const run = (expression: string) =>
    new Function('output', `return (${expression});`)(app.outputs) as unknown;
  const whole = /^\$\{([\s\S]+)\}$/.exec(value);
  if (whole && !whole[1].includes('${')) return run(whole[1]);
  return value.replace(/\$\{([^}]+)\}/g, (_match, expression: string) => String(run(expression)));
};

/** Maestro's selector: a text is a pattern the whole text or label must match; or an id. */
const targetOf = (selector: unknown, app: Driver): Target => {
  if (typeof selector === 'string') return { pattern: String(evaluate(selector, app)) };
  const fields = selector as Fields;
  if (typeof fields.id === 'string') return { id: String(evaluate(fields.id, app)) };
  if (typeof fields.text === 'string') return { pattern: String(evaluate(fields.text, app)) };
  throw new Error(`the Maestro selector ${JSON.stringify(selector)} is not simulated`);
};

const holds = async (when: Fields | undefined, app: Driver): Promise<boolean> => {
  for (const [condition, value] of Object.entries(when ?? {})) {
    if (condition === 'true') {
      const answer = evaluate(value, app);
      if (answer !== true && answer !== 'true') return false;
    } else if (condition === 'platform') {
      if (String(value).toLowerCase() !== app.platform) return false;
    } else if (condition === 'visible') {
      // The emulator's keyboard is asked for by the id of its window: there is none here.
      if (JSON.stringify(value).includes('inputmethod')) return false;
      if (!(await app.isVisible(targetOf(value, app)))) return false;
    } else if (condition === 'notVisible') {
      if (await app.isVisible(targetOf(value, app))) return false;
    } else {
      throw new Error(`the Maestro condition "${condition}" is not simulated`);
    }
  }
  return true;
};

const COMMANDS: Record<string, (value: unknown, app: Driver, folder: string) => Promise<void>> = {
  tapOn: async (value, app) => {
    const fields = typeof value === 'string' ? {} : (value as Fields);
    const times = Number(fields.repeat ?? 1);
    for (let turn = 0; turn < times; turn += 1) {
      await app.tap(targetOf(value, app));
      if (turn + 1 < times) await app.delay(Number(fields.delay ?? 0));
    }
  },
  extendedWaitUntil: async (value, app) => {
    const { visible, notVisible, timeout } = value as Fields;
    if (visible !== undefined) await app.expectVisible(targetOf(visible, app), Number(timeout));
    if (notVisible !== undefined)
      await app.expectNotVisible(targetOf(notVisible, app), Number(timeout));
  },
  assertVisible: async (value, app) => app.expectVisible(targetOf(value, app)),
  assertNotVisible: async (value, app) => app.expectNotVisible(targetOf(value, app)),
  scrollUntilVisible: async (value, app) => {
    const { element, direction } = value as Fields;
    await app.scroll(
      targetOf(element, app),
      String(direction ?? 'DOWN').toLowerCase() as 'up' | 'down',
    );
  },
  inputText: async (value, app) => app.typeFocused(String(evaluate(value, app))),
  eraseText: async (_value, app) => app.erase(),
  pressKey: async (value, app) => {
    const key = String(value).toLowerCase();
    if (key === 'enter') await app.submit();
    else if (key === 'back') await app.back();
    else if (key === 'home') await app.background();
    else throw new Error(`the Maestro key "${String(value)}" is not simulated`);
  },
  launchApp: async (value, app) => {
    const { clearState, stopApp } = (value ?? {}) as Fields;
    await app.launch({ clearState: clearState === true, stopApp: stopApp as boolean | undefined });
  },
  stopApp: async (_value, app) => app.stop(),
  openLink: async (value, app) => app.openLink(String(evaluate(value, app))),
  back: async (_value, app) => app.back(),
  hideKeyboard: async (_value, app) => app.hideKeyboard(),
  waitForAnimationToEnd: async (_value, app) => app.settleScreen(),
  setLocation: async (value, app) => {
    const { latitude, longitude } = value as Fields;
    app.setLocation(Number(latitude), Number(longitude));
  },
  // The fixture script, the one script a flow runs: it asks the fixture service.
  runScript: async (value, app) => {
    const { file, env } = value as { file: string; env?: Record<string, string> };
    if (basename(file) !== 'run-fixture.js' || !env?.FIXTURE)
      throw new Error(`the Maestro script ${file} is not simulated`);
    await app.fixture(env.FIXTURE, JSON.parse(String(evaluate(env.FIXTURE_PARAMS ?? '{}', app))));
  },
  runFlow: async (value, app, folder) => {
    if (typeof value === 'string') {
      await runFlowFile(app, resolve(folder, value));
      return;
    }
    const { when, commands, file } = value as {
      when?: Fields;
      commands?: Command[];
      file?: string;
    };
    if (!(await holds(when, app))) return;
    if (file) await runFlowFile(app, resolve(folder, file));
    if (commands) await runCommands(app, commands, folder);
  },
};

const runCommands = async (app: Driver, commands: Command[], folder: string): Promise<void> => {
  for (const command of commands) {
    const [name, value] =
      typeof command === 'string' ? [command, undefined] : Object.entries(command)[0];
    const run = COMMANDS[name];
    if (!run) throw new Error(`the Maestro command "${name}" is not simulated`);
    await run(value, app, folder);
  }
};

/** Runs the commands of a flow file: its last YAML document, after the one naming the app. */
export const runFlowFile = async (app: Driver, file: string): Promise<void> => {
  const documents = parseAllDocuments(readFileSync(file, 'utf8')).map(
    (document) => document.toJS() as unknown,
  );
  const commands = documents.findLast((document) => Array.isArray(document)) as
    | Command[]
    | undefined;
  if (!commands) throw new Error(`${file} holds no Maestro commands`);
  await runCommands(app, commands, dirname(file));
};
