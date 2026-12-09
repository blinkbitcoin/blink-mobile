import fs from 'node:fs';
import path from 'node:path';

/**
 * A one-way move: on Android, async-storage 3 copies everything the app has stored
 * (the self-custodial wallet index, backup state, settings, the Apollo cache) from
 * v2's SQLite file (RKStorage) into its own Room database the first time it starts,
 * and from then on reads and writes only the copy. The old file stays on the phone,
 * frozen at the moment of the upgrade.
 *
 * A build that went back to async-storage 2 would read that frozen file: anything
 * stored since the upgrade - a wallet created, a backup completed - would seem to
 * vanish. Play does not install an older build over a newer one, so a "rollback"
 * is always a new build; it has to keep async-storage 3. Fix forward: revert the
 * offending change on top of the current code, never rebuild an old tag.
 */
describe('async-storage stays on 3 or later', () => {
  const root = path.resolve(__dirname, '..', '..');
  const major = (version: string) => Number(/(\d+)\./.exec(version)?.[1]);

  it('declares 3 or later', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    expect(
      major(pkg.dependencies['@react-native-async-storage/async-storage']),
    ).toBeGreaterThanOrEqual(3);
  });

  it('installs 3 or later', () => {
    const installed = JSON.parse(
      fs.readFileSync(
        path.join(
          root,
          'node_modules',
          '@react-native-async-storage',
          'async-storage',
          'package.json',
        ),
        'utf8',
      ),
    );
    expect(major(installed.version)).toBeGreaterThanOrEqual(3);
  });
});
