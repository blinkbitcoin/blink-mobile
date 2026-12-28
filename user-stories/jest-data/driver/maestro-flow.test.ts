/** Every command a setup flow may hold, and every one it may not. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Driver } from './driver';
import { runFlowFile } from './maestro-flow';

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'maestro-flow-'));
});
afterEach(() => rmSync(folder, { recursive: true }));

/** A driver that writes down what it is asked, with the texts it is told are on screen. */
const recorder = (visible: string[] = [], platform = 'android') => {
  const asked: unknown[][] = [];
  const own: Record<string, unknown> = {
    platform,
    outputs: { account: { token: 't1', name: 'maria', on: true, texts: 'yes' } },
    isVisible: async (target: { pattern?: string; id?: string }) =>
      visible.includes(target.pattern ?? `#${target.id}`),
  };
  const app = new Proxy(own, {
    get: (known, name: string) =>
      name in known
        ? known[name]
        : async (...given: unknown[]) => {
            asked.push([name, ...given]);
          },
  }) as unknown as Driver;
  return { app, asked };
};

/** What a flow with these commands asks of the driver. */
const played = async (commands: string, on = recorder()): Promise<unknown[][]> => {
  const file = join(folder, 'flow.yaml');
  writeFileSync(file, `appId: app.example\n---\n${commands}\n`);
  await runFlowFile(on.app, file);
  return on.asked;
};

describe('a command', () => {
  it.each([
    ['- tapOn: Next.*', [['tap', { pattern: 'Next.*' }]]],
    ['- tapOn: {id: next}', [['tap', { id: 'next' }]]],
    ['- tapOn: {text: Next}', [['tap', { pattern: 'Next' }]]],
    [
      '- tapOn: {id: logo, repeat: 3, delay: 40}',
      [
        ['tap', { id: 'logo' }],
        ['delay', 40],
        ['tap', { id: 'logo' }],
        ['delay', 40],
        ['tap', { id: 'logo' }],
      ],
    ],
    [
      '- tapOn: {id: logo, repeat: 2}',
      [
        ['tap', { id: 'logo' }],
        ['delay', 0],
        ['tap', { id: 'logo' }],
      ],
    ],
    [
      '- extendedWaitUntil: {visible: Home, timeout: 900}',
      [['expectVisible', { pattern: 'Home' }, 900]],
    ],
    [
      '- extendedWaitUntil: {notVisible: {id: load}, timeout: 90}',
      [['expectNotVisible', { id: 'load' }, 90]],
    ],
    ['- assertVisible: Home', [['expectVisible', { pattern: 'Home' }]]],
    ['- assertNotVisible: Home', [['expectNotVisible', { pattern: 'Home' }]]],
    ['- scrollUntilVisible: {element: Save}', [['scroll', { pattern: 'Save' }, 'down']]],
    [
      '- scrollUntilVisible: {element: {id: top}, direction: UP}',
      [['scroll', { id: 'top' }, 'up']],
    ],
    ['- inputText: 12', [['typeFocused', '12']]],
    ['- eraseText', [['erase']]],
    ['- pressKey: Enter', [['submit']]],
    ['- pressKey: back', [['back']]],
    ['- pressKey: Home', [['background']]],
    ['- launchApp', [['launch', { clearState: false, stopApp: undefined }]]],
    [
      '- launchApp: {clearState: true, stopApp: false}',
      [['launch', { clearState: true, stopApp: false }]],
    ],
    ['- stopApp', [['stop']]],
    ['- openLink: blink://x', [['openLink', 'blink://x']]],
    ['- back', [['back']]],
    ['- hideKeyboard', [['hideKeyboard']]],
    ['- waitForAnimationToEnd', [['settleScreen']]],
    ['- setLocation: {latitude: 13.5, longitude: -89}', [['setLocation', 13.5, -89]]],
    [
      '- runScript: {file: a/run-fixture.js, env: {FIXTURE: account}}',
      [['fixture', 'account', {}]],
    ],
    [
      `- runScript: {file: run-fixture.js, env: {FIXTURE: people, FIXTURE_PARAMS: '{"name":"\${output.account.name}"}'}}`,
      [['fixture', 'people', { name: 'maria' }]],
    ],
  ])('%s', async (command, asks) => {
    expect(await played(command)).toEqual(asks);
  });

  it.each([
    ['- doubleTapOn: Next', 'the Maestro command "doubleTapOn" is not simulated'],
    ['- pressKey: Volume Up', 'the Maestro key "Volume Up" is not simulated'],
    ['- tapOn: {point: "50%,50%"}', 'the Maestro selector {"point":"50%,50%"} is not simulated'],
    ['- runScript: {file: other.js}', 'the Maestro script other.js is not simulated'],
    ['- runScript: {file: run-fixture.js}', 'the Maestro script run-fixture.js is not simulated'],
    [
      '- runFlow: {when: {enabled: Next}, commands: [back]}',
      'the Maestro condition "enabled" is not simulated',
    ],
  ])('%s fails by name', async (command, message) => {
    await expect(played(command)).rejects.toThrow(message);
  });
});

describe('a ${…}', () => {
  it.each([
    ['whole', '${output.account.token}', 't1'],
    [
      'within a text',
      'login?token=${output.account.token}&as=${output.account.name}',
      'login?token=t1&as=maria',
    ],
    ['two and nothing else', '${output.account.token}${output.account.name}', 't1maria'],
    ['absent', 'plain', 'plain'],
  ])('%s is worked out with the fixtures’ answers', async (_what, text, typed) => {
    expect(await played(`- inputText: '${text}'`)).toEqual([['typeFocused', typed]]);
  });

  it('stands in a selector too', async () => {
    expect(
      await played(
        "- tapOn: '${output.account.name}'\n- tapOn: {id: 'user-${output.account.name}'}",
      ),
    ).toEqual([
      ['tap', { pattern: 'maria' }],
      ['tap', { id: 'user-maria' }],
    ]);
  });
});

describe('commands under a condition', () => {
  it.each([
    ["true: '${output.account.on}'", true],
    ["true: '${String(output.account.on)}'", true],
    ["true: '${output.account.texts}'", false],
    ['true: true', true],
    ["true: '${!output.account.on}'", false],
    ['platform: Android', true],
    ['platform: iOS', false],
    ['visible: Home', true],
    ['visible: Other', false],
    ['visible: {id: menu}', true],
    ['notVisible: Home', false],
    ['notVisible: Other', true],
    // The emulator's keyboard window, which there is none of here.
    ['visible: {id: .*inputmethod.*}', false],
    ['platform: Android, visible: Other', false],
    ['platform: Android, visible: Home', true],
  ])('{%s}: run %s', async (when, runs) => {
    const on = recorder(['Home', '#menu', '#.*inputmethod.*']);
    expect(await played(`- runFlow: {when: {${when}}, commands: [back]}`, on)).toEqual(
      runs ? [['back']] : [],
    );
  });

  it('run without one, and a condition alone runs nothing', async () => {
    expect(await played('- runFlow: {commands: [back]}')).toEqual([['back']]);
    expect(await played('- runFlow: {when: {platform: Android}}')).toEqual([]);
  });
});

describe('a flow file', () => {
  it('runs another, found from where the first lies', async () => {
    mkdirSync(join(folder, 'inner'));
    writeFileSync(join(folder, 'inner', 'one.yaml'), 'appId: x\n---\n- runFlow: ../two.yaml\n');
    writeFileSync(join(folder, 'two.yaml'), 'appId: x\n---\n- back\n');
    expect(await played('- runFlow: inner/one.yaml')).toEqual([['back']]);
    expect(await played('- runFlow: {file: inner/one.yaml}')).toEqual([['back']]);
  });

  it('without commands fails by name', async () => {
    const file = join(folder, 'empty.yaml');
    writeFileSync(file, 'appId: x\n');
    await expect(runFlowFile(recorder().app, file)).rejects.toThrow(
      `${file} holds no Maestro commands`,
    );
  });
});
