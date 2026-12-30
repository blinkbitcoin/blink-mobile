import { setDevScenario } from '@app/config/dev-scenario';
import { useIsCardBackendAvailable } from '@app/hooks/use-is-card-backend-available';
import { renderHook } from '@testing-library/react-native';

const mockUseAppConfig = jest.fn();
jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => mockUseAppConfig(),
}));

const onInstance = (id: string) =>
  mockUseAppConfig.mockReturnValue({ appConfig: { blinkInstance: { id } } });

describe('useIsCardBackendAvailable', () => {
  afterEach(() => {
    setDevScenario(null);
  });

  it('is available on staging, where the card service runs', async () => {
    onInstance('Staging');

    expect((await renderHook(() => useIsCardBackendAvailable())).result.current).toBe(true);
  });

  it('is not available on the other instances yet', async () => {
    onInstance('Main');

    expect((await renderHook(() => useIsCardBackendAvailable())).result.current).toBe(false);
  });

  it('stands in for the card service with a card dev scenario where dev scenarios run', async () => {
    onInstance('Local');
    setDevScenario('card:none');

    expect((await renderHook(() => useIsCardBackendAvailable())).result.current).toBe(true);
  });

  it('is not available with a dev scenario of another kind', async () => {
    onInstance('Local');
    setDevScenario('send:low-daily-limit');

    expect((await renderHook(() => useIsCardBackendAvailable())).result.current).toBe(false);
  });

  it('ignores a card dev scenario where dev scenarios do not run', async () => {
    onInstance('Main');
    setDevScenario('card:none');

    expect((await renderHook(() => useIsCardBackendAvailable())).result.current).toBe(false);
  });
});
