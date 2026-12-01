import { fetchProfiles } from '@app/screens/settings-screen/account/multi-account/utils';
import KeyStoreWrapper from '@app/utils/storage/secureStorage';

jest.mock('@app/utils/storage/secureStorage', () => ({
  __esModule: true,
  default: { getSessionProfiles: jest.fn() },
}));

const mockGetSessionProfiles = KeyStoreWrapper.getSessionProfiles as jest.Mock;

const storedProfiles = [
  { identifier: 'alice', token: 'token-a', userId: 'user-a', lnAddressHostname: 'x' },
  { identifier: 'bob', token: 'token-b', userId: 'user-b', lnAddressHostname: 'x' },
];

describe('fetchProfiles', () => {
  beforeEach(() => {
    mockGetSessionProfiles.mockReset();
  });

  it("returns the stored profiles with only the current token's profile selected", async () => {
    mockGetSessionProfiles.mockResolvedValue(storedProfiles);

    const profiles = await fetchProfiles('token-b');

    expect(profiles).toEqual([
      { ...storedProfiles[0], selected: false },
      { ...storedProfiles[1], selected: true },
    ]);
  });

  it('selects nothing when no profile matches the current token', async () => {
    mockGetSessionProfiles.mockResolvedValue(storedProfiles);

    const profiles = await fetchProfiles('');

    expect(profiles.map((profile) => profile.selected)).toEqual([false, false]);
  });

  it('does not mutate the stored profile objects', async () => {
    mockGetSessionProfiles.mockResolvedValue(storedProfiles);

    await fetchProfiles('token-a');

    expect(storedProfiles[0]).not.toHaveProperty('selected');
  });

  it('returns an empty list when nothing is stored', async () => {
    mockGetSessionProfiles.mockResolvedValue([]);

    await expect(fetchProfiles('token-a')).resolves.toEqual([]);
  });

  it('propagates a storage read failure', async () => {
    mockGetSessionProfiles.mockRejectedValue(new Error('keychain locked'));

    await expect(fetchProfiles('token-a')).rejects.toThrow('keychain locked');
  });
});
