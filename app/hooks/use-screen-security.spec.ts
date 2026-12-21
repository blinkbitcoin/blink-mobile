import { useScreenSecurity } from '@app/hooks/use-screen-security';
import type { ScreenSecurityLease } from '@app/utils/screen-security';
import { renderHook, waitFor } from '@testing-library/react-native';

const mockAcquireScreenSecurity = jest.fn();
jest.mock('@app/utils/screen-security', () => ({
  acquireScreenSecurity: (...args: readonly unknown[]) => mockAcquireScreenSecurity(...args),
}));

const mockReportError = jest.fn();
jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: readonly unknown[]) => mockReportError(...args),
}));

let themeBlack = '#000000';
jest.mock('@rn-vui/themed', () => ({
  useTheme: () => ({
    theme: { colors: { textOnBackground: themeBlack } },
  }),
}));

const deferred = <T>() => {
  let resolve: (value: T) => void = () => {};
  let reject: (reason: Error) => void = () => {};
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const leaseWith = (ready: Promise<void>): ScreenSecurityLease & { release: jest.Mock } => ({
  ready,
  release: jest.fn(() => Promise.resolve()),
});

describe('useScreenSecurity', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    themeBlack = '#000000';
  });

  it("starts activating and acquires a lease with the theme's background color", async () => {
    mockAcquireScreenSecurity.mockReturnValue(leaseWith(new Promise(() => {})));

    const { result } = await renderHook(() => useScreenSecurity());

    expect(result.current).toBe('activating');
    expect(mockAcquireScreenSecurity).toHaveBeenCalledWith('#000000');
  });

  it('becomes active once the guard is on', async () => {
    const registration = deferred<void>();
    mockAcquireScreenSecurity.mockReturnValue(leaseWith(registration.promise));

    const { result } = await renderHook(() => useScreenSecurity());

    registration.resolve(undefined);
    await waitFor(() => expect(result.current).toBe('active'));
  });

  it('becomes failed and reports when registration is exhausted', async () => {
    const registration = deferred<void>();
    const failure = new Error('native failure');
    mockAcquireScreenSecurity.mockReturnValue(leaseWith(registration.promise));

    const { result } = await renderHook(() => useScreenSecurity());

    registration.reject(failure);
    await waitFor(() => expect(result.current).toBe('failed'));
    expect(mockReportError).toHaveBeenCalledWith('Enable screen security', failure);
  });

  it('releases the lease exactly once on unmount', async () => {
    const lease = leaseWith(new Promise(() => {}));
    mockAcquireScreenSecurity.mockReturnValue(lease);

    const { unmount } = await renderHook(() => useScreenSecurity());
    await unmount();

    expect(lease.release).toHaveBeenCalledTimes(1);
  });

  it('ignores a late settlement arriving after unmount', async () => {
    const registration = deferred<void>();
    mockAcquireScreenSecurity.mockReturnValue(leaseWith(registration.promise));

    const { result, unmount } = await renderHook(() => useScreenSecurity());
    await unmount();

    registration.resolve(undefined);
    await Promise.resolve();

    expect(result.current).toBe('activating');
    expect(mockReportError).not.toHaveBeenCalled();
  });

  it('reports a rejected release on unmount', async () => {
    const failure = new Error('native failure');
    const lease = leaseWith(new Promise(() => {}));
    lease.release.mockRejectedValue(failure);
    mockAcquireScreenSecurity.mockReturnValue(lease);

    const { unmount } = await renderHook(() => useScreenSecurity());
    await unmount();

    await waitFor(() =>
      expect(mockReportError).toHaveBeenCalledWith('Disable screen security', failure),
    );
  });

  /** A theme flip re-runs the effect: the old lease is released and the new one
   *  asks for the new color. The state must fall back to "activating" until that
   *  lands, since a re-registration that exhausts its retries brings the guard
   *  down, so the gate re-hides the content. */
  it('re-gates while re-acquiring after the background color changes', async () => {
    const first = deferred<void>();
    const firstLease = leaseWith(first.promise);
    mockAcquireScreenSecurity.mockReturnValue(firstLease);

    const { result, rerender } = await renderHook(() => useScreenSecurity());
    first.resolve(undefined);
    await waitFor(() => expect(result.current).toBe('active'));

    const second = deferred<void>();
    mockAcquireScreenSecurity.mockReturnValue(leaseWith(second.promise));
    themeBlack = '#111111';
    await rerender({});

    await waitFor(() => expect(result.current).toBe('activating'));
    expect(firstLease.release).toHaveBeenCalledTimes(1);
    expect(mockAcquireScreenSecurity).toHaveBeenCalledWith('#111111');

    second.resolve(undefined);
    await waitFor(() => expect(result.current).toBe('active'));
  });
});
