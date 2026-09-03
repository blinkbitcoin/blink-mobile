import { KycFlowType } from '@app/graphql/generated';
import { useKycFlow } from '@app/hooks/use-kyc-flow';
import { act, renderHook } from '@testing-library/react-native';
import { Alert } from 'react-native';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
  }),
}));

let mockThemeMode: string | undefined = 'light';
let mockLocale: string | undefined = 'en';

jest.mock('@rn-vui/themed', () => ({
  useTheme: () => ({
    theme: { mode: mockThemeMode },
  }),
}));

const mockKycFlowStart = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  useKycFlowStartMutation: () => [mockKycFlowStart],
  KycFlowType: {
    Card: 'CARD',
    UpgradeLevelTwo: 'UPGRADE_LEVEL_TWO',
  },
}));

jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => ({
    appConfig: {
      blinkInstance: {
        kycUrl: 'https://kyc.test',
      },
    },
  }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      FullOnboarding: { error: () => 'Error' },
      BlinkAddressScreen: { somethingWentWrong: () => 'Something went wrong' },
      common: { ok: () => 'OK' },
      UpgradeAccountModal: { title: () => 'Upgrade Account' },
    },
    locale: mockLocale,
  }),
}));

jest.mock('@app/navigation/stack-param-lists', () => ({}));

jest.spyOn(Alert, 'alert');

describe('useKycFlow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockThemeMode = 'light';
    mockLocale = 'en';
  });

  it('returns loading false initially', async () => {
    const { result } = await renderHook(() => useKycFlow());

    expect(result.current.loading).toBe(false);
  });

  it('calls mutation and navigates to webView on startKyc', async () => {
    mockKycFlowStart.mockResolvedValue({
      data: {
        kycFlowStart: {
          tokenWeb: 'test-token',
          workflowRunId: 'wf-123',
        },
      },
    });

    const { result } = await renderHook(() => useKycFlow());

    await act(async () => {
      await result.current.startKyc();
    });

    expect(mockKycFlowStart).toHaveBeenCalledWith({
      variables: {
        input: { firstName: undefined, lastName: undefined, type: undefined },
      },
    });
    expect(mockNavigate).toHaveBeenCalledWith('webView', {
      url: expect.stringContaining('https://kyc.test/webflow?'),
      headerTitle: 'Upgrade Account',
    });
  });

  it('passes firstName, lastName, type to mutation input', async () => {
    mockKycFlowStart.mockResolvedValue({
      data: {
        kycFlowStart: {
          tokenWeb: 't',
          workflowRunId: 'w',
        },
      },
    });

    const { result } = await renderHook(() =>
      useKycFlow({ firstName: 'John', lastName: 'Doe', type: KycFlowType.Card }),
    );

    await act(async () => {
      await result.current.startKyc();
    });

    expect(mockKycFlowStart).toHaveBeenCalledWith({
      variables: {
        input: { firstName: 'John', lastName: 'Doe', type: KycFlowType.Card },
      },
    });
  });

  it('trims leading and trailing whitespace from firstName and lastName', async () => {
    mockKycFlowStart.mockResolvedValue({
      data: {
        kycFlowStart: {
          tokenWeb: 't',
          workflowRunId: 'w',
        },
      },
    });

    const { result } = await renderHook(() =>
      useKycFlow({ firstName: '  John ', lastName: '\tDoe\n' }),
    );

    await act(async () => {
      await result.current.startKyc();
    });

    expect(mockKycFlowStart).toHaveBeenCalledWith({
      variables: {
        input: { firstName: 'John', lastName: 'Doe', type: undefined },
      },
    });
  });

  it('preserves internal whitespace in names', async () => {
    mockKycFlowStart.mockResolvedValue({
      data: {
        kycFlowStart: {
          tokenWeb: 't',
          workflowRunId: 'w',
        },
      },
    });

    const { result } = await renderHook(() =>
      useKycFlow({ firstName: 'Mary Jane', lastName: 'van der Berg' }),
    );

    await act(async () => {
      await result.current.startKyc();
    });

    expect(mockKycFlowStart).toHaveBeenCalledWith({
      variables: {
        input: { firstName: 'Mary Jane', lastName: 'van der Berg', type: undefined },
      },
    });
  });

  it('sends empty string for whitespace-only names', async () => {
    mockKycFlowStart.mockResolvedValue({
      data: {
        kycFlowStart: {
          tokenWeb: 't',
          workflowRunId: 'w',
        },
      },
    });

    const { result } = await renderHook(() => useKycFlow({ firstName: '   ', lastName: ' ' }));

    await act(async () => {
      await result.current.startKyc();
    });

    expect(mockKycFlowStart).toHaveBeenCalledWith({
      variables: {
        input: { firstName: '', lastName: '', type: undefined },
      },
    });
  });

  it('builds URL with locale and theme mode', async () => {
    mockKycFlowStart.mockResolvedValue({
      data: {
        kycFlowStart: {
          tokenWeb: 'abc',
          workflowRunId: 'wf-1',
        },
      },
    });

    const { result } = await renderHook(() => useKycFlow());

    await act(async () => {
      await result.current.startKyc();
    });

    const url = mockNavigate.mock.calls[0][1].url as string;
    expect(url).toContain('lang=en');
    expect(url).toContain('theme=light');
    expect(url).toContain('token=abc');
    expect(url).toContain('workflow_run_id=wf-1');
  });

  it('uses default headerTitle from LL.UpgradeAccountModal.title() when not provided', async () => {
    mockKycFlowStart.mockResolvedValue({
      data: {
        kycFlowStart: {
          tokenWeb: 't',
          workflowRunId: 'w',
        },
      },
    });

    const { result } = await renderHook(() => useKycFlow());

    await act(async () => {
      await result.current.startKyc();
    });

    expect(mockNavigate).toHaveBeenCalledWith('webView', {
      url: expect.stringContaining('https://kyc.test'),
      headerTitle: 'Upgrade Account',
    });
  });

  it('uses custom headerTitle when provided', async () => {
    mockKycFlowStart.mockResolvedValue({
      data: {
        kycFlowStart: {
          tokenWeb: 't',
          workflowRunId: 'w',
        },
      },
    });

    const { result } = await renderHook(() => useKycFlow({ headerTitle: 'Custom Title' }));

    await act(async () => {
      await result.current.startKyc();
    });

    expect(mockNavigate).toHaveBeenCalledWith('webView', {
      url: expect.stringContaining('https://kyc.test'),
      headerTitle: 'Custom Title',
    });
  });

  it('calls goBack on canceled error', async () => {
    // The hook logs the simulated failure via console.error; capture it so the
    // expected error doesn't pollute CI logs (and assert it actually happened).
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockKycFlowStart.mockRejectedValue(new Error('Request canceled by user'));

    const { result } = await renderHook(() => useKycFlow());

    await act(async () => {
      await result.current.startKyc();
    });

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      'error:',
      expect.objectContaining({ message: 'Request canceled by user' }),
    );
    consoleErrorSpy.mockRestore();
  });

  it('shows Alert on other errors', async () => {
    // The hook logs the simulated failure via console.error; capture it so the
    // expected error doesn't pollute CI logs (and assert it actually happened).
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockKycFlowStart.mockRejectedValue(new Error('Network failure'));

    const { result } = await renderHook(() => useKycFlow());

    await act(async () => {
      await result.current.startKyc();
    });

    expect(Alert.alert).toHaveBeenCalledWith(
      'Error',
      expect.stringContaining('Network failure'),
      expect.arrayContaining([expect.objectContaining({ text: 'OK' })]),
    );
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      'error:',
      expect.objectContaining({ message: 'Network failure' }),
    );
    consoleErrorSpy.mockRestore();
  });

  it('sets loading true during startKyc, false after', async () => {
    let resolvePromise:
      | ((value: { data: { kycFlowStart: { tokenWeb: string; workflowRunId: string } } }) => void)
      | undefined;
    mockKycFlowStart.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePromise = resolve;
        }),
    );

    const { result } = await renderHook(() => useKycFlow());

    expect(result.current.loading).toBe(false);

    let startPromise: Promise<void> | undefined;
    await act(async () => {
      startPromise = result.current.startKyc();
    });

    expect(result.current.loading).toBe(true);

    await act(async () => {
      expect(resolvePromise).toBeDefined();
      resolvePromise?.({
        data: {
          kycFlowStart: {
            tokenWeb: 't',
            workflowRunId: 'w',
          },
        },
      });
      await startPromise;
    });

    expect(result.current.loading).toBe(false);
  });

  it('builds the exact URL with an empty token and no run id when the mutation returns no data', async () => {
    mockKycFlowStart.mockResolvedValue({ data: null });

    const { result } = await renderHook(() => useKycFlow());

    await act(async () => {
      await result.current.startKyc();
    });

    expect(mockNavigate).toHaveBeenCalledWith('webView', {
      url: 'https://kyc.test/webflow?token=&lang=en&theme=light',
      headerTitle: 'Upgrade Account',
    });
  });

  it('leaves lang and theme out of the URL when neither is set', async () => {
    mockLocale = undefined;
    mockThemeMode = undefined;
    mockKycFlowStart.mockResolvedValue({
      data: { kycFlowStart: { tokenWeb: 'tok', workflowRunId: 'wf-9' } },
    });

    const { result } = await renderHook(() => useKycFlow());

    await act(async () => {
      await result.current.startKyc();
    });

    expect(mockNavigate).toHaveBeenCalledWith('webView', {
      url: 'https://kyc.test/webflow?token=tok&workflow_run_id=wf-9',
      headerTitle: 'Upgrade Account',
    });
  });

  it('goes back when the error alert is acknowledged', async () => {
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockKycFlowStart.mockRejectedValue(new Error('Network failure'));

    const { result } = await renderHook(() => useKycFlow());

    await act(async () => {
      await result.current.startKyc();
    });

    const [title, body, buttons] = jest.mocked(Alert.alert).mock.calls[0];
    expect(title).toBe('Error');
    expect(body).toBe('Something went wrong\n\nNetwork failure');
    expect(mockGoBack).not.toHaveBeenCalled();

    buttons?.[0].onPress?.();

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(result.current.loading).toBe(false);
    consoleErrorSpy.mockRestore();
  });

  it('shows the alert with an empty detail when a non-Error is thrown', async () => {
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockKycFlowStart.mockRejectedValue('canceled');

    const { result } = await renderHook(() => useKycFlow());

    await act(async () => {
      await result.current.startKyc();
    });

    // A thrown string never matches the "canceled" check, because only Error messages are read.
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith(
      'Error',
      'Something went wrong\n\n',
      expect.any(Array),
    );
    consoleErrorSpy.mockRestore();
  });
});
