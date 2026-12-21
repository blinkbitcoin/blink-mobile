import { ApplicationStatus } from '@app/graphql/generated';
import {
  APPROVAL_POLL_INTERVAL_MS,
  APPROVAL_WAIT_MS,
  useCardApplicationApproval,
} from '@app/screens/card-screen/onboarding/card-flow/use-card-application-approval';
import { act, renderHook } from '@testing-library/react-native';

const mockUseStatusQuery = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCardApplicationStatusQuery: (options: Record<string, unknown>) => mockUseStatusQuery(options),
}));

const answerWith = (applications: { id: string; status: ApplicationStatus }[]) =>
  mockUseStatusQuery.mockReturnValue({
    data: {
      me: {
        id: 'user-1',
        defaultAccount: {
          id: 'account-1',
          cardConsumerApplications: applications.map(({ id, status }) => ({
            id,
            applicationStatus: status,
          })),
        },
      },
    },
  });

describe('useCardApplicationApproval', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockUseStatusQuery.mockReset();
    mockUseStatusQuery.mockReturnValue({ data: undefined });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("asks the server for the application's status every few seconds", async () => {
    await renderHook(() => useCardApplicationApproval('application-1'));

    expect(mockUseStatusQuery).toHaveBeenCalledWith({
      fetchPolicy: 'network-only',
      pollInterval: APPROVAL_POLL_INTERVAL_MS,
      skip: false,
    });
  });

  it('waits while there is no answer yet', async () => {
    const { result } = await renderHook(() => useCardApplicationApproval('application-1'));

    expect(result.current).toBe('waiting');
  });

  it('waits while the issuer is still reviewing', async () => {
    answerWith([{ id: 'application-1', status: ApplicationStatus.Pending }]);

    const { result } = await renderHook(() => useCardApplicationApproval('application-1'));

    expect(result.current).toBe('waiting');
  });

  it('reports the approval of the application it follows', async () => {
    answerWith([{ id: 'application-1', status: ApplicationStatus.Approved }]);

    const { result } = await renderHook(() => useCardApplicationApproval('application-1'));

    expect(result.current).toBe('approved');
  });

  it("ignores another application's answer", async () => {
    answerWith([
      { id: 'application-0', status: ApplicationStatus.Approved },
      { id: 'application-1', status: ApplicationStatus.Pending },
    ]);

    const { result } = await renderHook(() => useCardApplicationApproval('application-1'));

    expect(result.current).toBe('waiting');
  });

  const REFUSED = [ApplicationStatus.Denied, ApplicationStatus.Canceled, ApplicationStatus.Locked];
  REFUSED.forEach((status) => {
    it(`reports a ${status} application as declined at once`, async () => {
      answerWith([{ id: 'application-1', status }]);

      const { result } = await renderHook(() => useCardApplicationApproval('application-1'));

      expect(result.current).toBe('declined');
    });
  });

  it('stops waiting and asking once the minute is up', async () => {
    answerWith([{ id: 'application-1', status: ApplicationStatus.ManualReview }]);
    const { result } = await renderHook(() => useCardApplicationApproval('application-1'));

    await act(() => {
      jest.advanceTimersByTime(APPROVAL_WAIT_MS - 1);
    });
    expect(result.current).toBe('waiting');

    await act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(result.current).toBe('timedOut');
    expect(mockUseStatusQuery).toHaveBeenLastCalledWith(expect.objectContaining({ skip: true }));
  });

  // RNTL 14's async render and unmount leave timers of their own under fake timers, so
  // jest.getTimerCount() cannot be 0 here: the wait's own timeout is followed instead.
  it('leaves no timer behind when the screen goes away first', async () => {
    const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
    const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');
    const { unmount } = await renderHook(() => useCardApplicationApproval('application-1'));
    const waitCall = setTimeoutSpy.mock.calls.findIndex(([, ms]) => ms === APPROVAL_WAIT_MS);
    expect(waitCall).toBeGreaterThanOrEqual(0);
    const waitTimer = setTimeoutSpy.mock.results[waitCall].value;

    await unmount();

    expect(clearTimeoutSpy).toHaveBeenCalledWith(waitTimer);
    setTimeoutSpy.mockRestore();
    clearTimeoutSpy.mockRestore();
  });
});
