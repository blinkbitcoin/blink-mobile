import { useScreenSecurity } from '@app/hooks/use-screen-security';
import { renderHook } from '@testing-library/react-native';

const mockEnableScreenSecurity = jest.fn();
const mockDisableScreenSecurity = jest.fn();

jest.mock('@app/utils/screen-security', () => ({
  enableScreenSecurity: (...args: string[]) => mockEnableScreenSecurity(...args),
  disableScreenSecurity: () => mockDisableScreenSecurity(),
}));

jest.mock('@rn-vui/themed', () => ({
  useTheme: () => ({
    theme: { colors: { black: '#000000' } },
  }),
}));

describe('useScreenSecurity', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockEnableScreenSecurity.mockResolvedValue(undefined);
    mockDisableScreenSecurity.mockResolvedValue(undefined);
  });

  it('enables screen security on mount', async () => {
    await renderHook(() => useScreenSecurity());

    expect(mockEnableScreenSecurity).toHaveBeenCalledWith('#000000');
  });

  it('disables screen security on unmount', async () => {
    const { unmount } = await renderHook(() => useScreenSecurity());

    await unmount();

    expect(mockDisableScreenSecurity).toHaveBeenCalled();
  });
});
