import fs from 'node:fs';
import path from 'node:path';

/**
 * Local E2E runs use the Maestro the Nix shell provides; CI installs the release
 * shared-workflows pins. The flake overrides nixpkgs' Maestro to that same release and
 * checksum, so a flow behaves the same in both. This fails when shared-workflows moves
 * the pin and the flake does not follow (or the other way round).
 */
const root = path.resolve(__dirname, '..', '..');

const pinned = (name: string): string => {
  const versions = JSON.parse(
    fs.readFileSync(
      path.join(root, 'node_modules', '@blinkbitcoin', 'app-tooling', 'versions.json'),
      'utf8',
    ),
  );
  const entry = Object.values<{ name: string; value: string }[]>(versions)
    .filter(Array.isArray)
    .flat()
    .find((candidate) => candidate.name === name);
  if (!entry) {
    throw new Error(`${name} is not in app-tooling's versions.json`);
  }
  return entry.value;
};

const flake = fs.readFileSync(path.join(root, 'flake.nix'), 'utf8');
const maestroOverride =
  /maestro\.overrideAttrs[\s\S]*?version = "([^"]+)"[\s\S]*?sha256 = "([0-9a-f]{64})"/u.exec(flake);

describe("the Nix shell's Maestro", () => {
  it('is overridden in flake.nix', () => {
    expect(maestroOverride).not.toBeNull();
  });

  it("is the release shared-workflows' E2E job installs", () => {
    expect(maestroOverride?.[1]).toBe(pinned('MAESTRO_VERSION'));
  });

  it("is checked against that release's checksum", () => {
    expect(maestroOverride?.[2]).toBe(pinned('MAESTRO_SHA256'));
  });
});
