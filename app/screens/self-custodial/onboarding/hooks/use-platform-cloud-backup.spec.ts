import { usePlatformCloudBackup } from '@app/screens/self-custodial/onboarding/hooks/use-platform-cloud-backup';
import { renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';

const mockDriveBackup = { provider: 'google-drive' };
const mockICloudBackup = { provider: 'icloud' };
const mockUseGoogleDriveBackup = jest.fn(() => mockDriveBackup);
const mockUseICloudBackup = jest.fn(() => mockICloudBackup);

jest.mock('@app/screens/self-custodial/onboarding/hooks/use-google-drive-backup', () => ({
  useGoogleDriveBackup: () => mockUseGoogleDriveBackup(),
}));

jest.mock('@app/screens/self-custodial/onboarding/hooks/use-icloud-backup', () => ({
  useICloudBackup: () => mockUseICloudBackup(),
}));

describe('usePlatformCloudBackup', () => {
  const originalPlatform = Platform.OS;

  const setPlatform = (os: string) =>
    Object.defineProperty(Platform, 'OS', { configurable: true, value: os });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(() => {
    setPlatform(originalPlatform);
  });

  it('uses the iCloud backup on iOS', async () => {
    setPlatform('ios');

    const { result } = await renderHook(() => usePlatformCloudBackup());

    expect(result.current).toBe(mockICloudBackup);
  });

  it('uses the Google Drive backup on Android', async () => {
    setPlatform('android');

    const { result } = await renderHook(() => usePlatformCloudBackup());

    expect(result.current).toBe(mockDriveBackup);
  });

  /** Both hooks run on every platform so the hook order stays fixed. */
  it('calls both platform hooks regardless of the platform', async () => {
    setPlatform('android');

    await renderHook(() => usePlatformCloudBackup());

    expect(mockUseGoogleDriveBackup).toHaveBeenCalledTimes(1);
    expect(mockUseICloudBackup).toHaveBeenCalledTimes(1);
  });
});
