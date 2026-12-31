import fs from 'node:fs';
import path from 'node:path';

/**
 * Dependencies whose upgrade moves users' data one way: once a phone runs a release with
 * the newer version, its data is in a shape the older version cannot read (or reads stale).
 * Play does not install an older build over a newer one, so a "rollback" is always a new
 * build, and that build must keep at least these versions. Fix forward: revert the offending
 * change on top of the current code, never rebuild an old tag.
 */
const ONE_WAY_UPGRADES: { name: string; floor: string; why: string }[] = [
  {
    name: '@react-native-async-storage/async-storage',
    floor: '3.2.1',
    why: "On Android, v3 copies everything the app stored (the self-custodial wallet index, backup state, settings, the Apollo cache) from v2's SQLite file into its own Room database once, then uses only the copy. v2 would read the frozen file: anything stored since would seem to vanish. Before 3.2.1 the copy leaves out what Android 9 still holds in the write-ahead log, which loses the latest writes for good.",
  },
  {
    name: '@breeztech/breez-sdk-spark-react-native',
    floor: '0.29.0',
    why: "0.23-0.29 add eight forward-only migrations to each wallet's SDK database (deposit claim state, refund state, leaf recoveries, withdrawal outputs with a full transfer re-sync). A 0.22 build would open a database it does not know.",
  },
];

const root = path.resolve(__dirname, '..', '..');
const readJson = (...parts: string[]) =>
  JSON.parse(fs.readFileSync(path.join(root, ...parts), 'utf8'));

/** major.minor.patch as numbers; a range's leading ^ or ~ and any prerelease are ignored. */
const parts = (version: string) =>
  (/(\d+)\.(\d+)\.(\d+)/.exec(version) ?? []).slice(1, 4).map(Number);

const atLeast = (version: string, floor: string) => {
  const [a, b] = [parts(version), parts(floor)];
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return true;
};

describe.each(ONE_WAY_UPGRADES)('$name stays at $floor or later', ({ name, floor }) => {
  it('is declared at the floor or later', () => {
    expect(atLeast(readJson('package.json').dependencies[name], floor)).toBe(true);
  });

  it('is installed at the floor or later', () => {
    expect(
      atLeast(readJson('node_modules', ...name.split('/'), 'package.json').version, floor),
    ).toBe(true);
  });
});

describe('the version comparison', () => {
  it.each([
    ['3.1.1', '3.0.0', true],
    ['^3.1.1', '3.0.0', true],
    ['3.0.0', '3.0.0', true],
    ['2.2.0', '3.0.0', false],
    ['0.29.0', '0.29.0', true],
    ['0.28.6', '0.29.0', false],
    ['0.30.0-rc.1', '0.29.0', true],
  ])('%s against floor %s is %s', (version, floor, expected) => {
    expect(atLeast(version, floor)).toBe(expected);
  });
});
