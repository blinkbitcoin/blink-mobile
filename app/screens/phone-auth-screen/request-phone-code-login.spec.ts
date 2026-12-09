import { PhoneCodeChannelType } from '@app/graphql/generated';
import {
  ErrorType,
  PhoneCodeChannelToFriendlyName,
  RequestPhoneCodeStatus,
  useRequestPhoneCodeLogin,
} from '@app/screens/phone-auth-screen/request-phone-code-login';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import axios, { AxiosError, AxiosHeaders } from 'axios';

type MockDeviceLocation = { countryCode: string | undefined; loading: boolean };
let mockDeviceLocation: MockDeviceLocation = { countryCode: undefined, loading: false };
const mockUseDeviceLocation = jest.fn<MockDeviceLocation, [unknown]>(() => mockDeviceLocation);
jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  default: (options?: unknown) => mockUseDeviceLocation(options),
}));

const defaultCountries = {
  data: {
    globals: {
      supportedCountries: [
        { id: 'SV', supportedAuthChannels: ['SMS'] },
        { id: 'US', supportedAuthChannels: ['SMS', 'WHATSAPP', 'TELEGRAM'] },
        { id: 'GB', supportedAuthChannels: ['WHATSAPP'] },
      ],
    },
  },
  loading: false,
};
type MockCountriesQuery = {
  data?: {
    globals?: {
      supportedCountries: { id: string; supportedAuthChannels: string[] }[];
    } | null;
  };
  loading: boolean;
};
let mockCountriesQuery: MockCountriesQuery = defaultCountries;
const mockCaptchaRequestAuthCode = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  PhoneCodeChannelType: { Sms: 'SMS', Whatsapp: 'WHATSAPP', Telegram: 'TELEGRAM' },
  useCaptchaRequestAuthCodeMutation: () => [mockCaptchaRequestAuthCode],
  useSupportedCountriesQuery: () => mockCountriesQuery,
}));

let mockInstanceName = 'Main';
const mockRegisterCaptcha = jest.fn();
const mockResetError = jest.fn();
const mockResetValidationData = jest.fn();
type MockGeetest = {
  geetestError?: string;
  geetestValidationData?: {
    geetestChallenge: string;
    geetestValidate: string;
    geetestSecCode: string;
  };
  loadingRegisterCaptcha: boolean;
};
let mockGeetest: MockGeetest = { loadingRegisterCaptcha: false };

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: {
      blinkInstance: { id: 'Main', name: mockInstanceName, authUrl: 'https://auth.test' },
    },
    saveToken: jest.fn(),
  }),
  useGeetestCaptcha: () => ({
    ...mockGeetest,
    registerCaptcha: mockRegisterCaptcha,
    resetError: mockResetError,
    resetValidationData: mockResetValidationData,
  }),
}));

let mockAppCheckToken: string | undefined = 'app-check-token';
jest.mock('@app/screens/get-started-screen/use-device-token', () => ({
  __esModule: true,
  default: () => mockAppCheckToken,
}));

const mockLogRequestAuthCode = jest.fn();
jest.mock('@app/utils/analytics', () => ({
  logRequestAuthCode: (...args: unknown[]) => mockLogRequestAuthCode(...args),
}));

let mockIsIos = false;
jest.mock('@app/utils/helper', () => ({
  get isIos() {
    return mockIsIos;
  },
}));

const US_NUMBER = '6502530000';
const US_E164 = '+16502530000';

const renderReady = async () => {
  const hook = await renderHook(() => useRequestPhoneCodeLogin());
  await waitFor(() => {
    expect(hook.result.current.status).toBe(RequestPhoneCodeStatus.InputtingPhoneNumber);
  });
  return hook;
};

const axiosErrorWith = (data: unknown) =>
  new AxiosError('failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    data,
    status: 429,
    statusText: 'Too Many Requests',
    headers: {},
    config: { headers: new AxiosHeaders() },
  });

let postSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  mockDeviceLocation = { countryCode: undefined, loading: false };
  mockCountriesQuery = defaultCountries;
  mockInstanceName = 'Main';
  mockGeetest = { loadingRegisterCaptcha: false };
  mockAppCheckToken = 'app-check-token';
  mockIsIos = false;
  postSpy = jest.spyOn(axios, 'post').mockResolvedValue({ data: {} });
});

afterEach(() => {
  postSpy.mockRestore();
});

describe('PhoneCodeChannelToFriendlyName', () => {
  it('maps each channel to a display name', () => {
    expect(PhoneCodeChannelToFriendlyName).toEqual({
      SMS: 'SMS',
      WHATSAPP: 'WhatsApp',
      TELEGRAM: 'Telegram',
    });
  });
});

describe('useRequestPhoneCodeLogin — country detection settle', () => {
  it('stays loading while detection is in flight', async () => {
    mockDeviceLocation = { countryCode: undefined, loading: true };

    const { result } = await renderHook(() => useRequestPhoneCodeLogin());

    expect(result.current.status).toBe(RequestPhoneCodeStatus.LoadingCountryCode);
    expect(result.current.loadingSupportedCountries).toBe(true);
    expect(result.current.phoneInputInfo).toBeUndefined();
  });

  it('seeds the detected country and advances to input', async () => {
    mockDeviceLocation = { countryCode: 'US', loading: false };

    const { result } = await renderReady();

    expect(result.current.phoneInputInfo).toEqual({
      countryCode: 'US',
      countryCallingCode: '1',
      formattedPhoneNumber: '',
      rawPhoneNumber: '',
    });
    expect(result.current.loadingSupportedCountries).toBe(false);
  });

  it('detects as a custodial flow so an active Anon account does not block it', async () => {
    await renderHook(() => useRequestPhoneCodeLogin());

    expect(mockUseDeviceLocation).toHaveBeenCalledWith({ isCustodialFlow: true });
  });

  it('still advances to input when detection settles without a country', async () => {
    const { result } = await renderReady();

    expect(result.current.phoneInputInfo).toBeUndefined();
  });

  it('applies the detected country when the user typed before detection settled', async () => {
    mockDeviceLocation = { countryCode: undefined, loading: true };
    const { result, rerender } = await renderHook(() => useRequestPhoneCodeLogin());

    // Typing (or the Local prefill) moves the flow to input before the country is known.
    await act(() => result.current.setPhoneNumber(US_NUMBER));
    mockDeviceLocation = { countryCode: 'US', loading: false };
    await rerender({});

    expect(result.current.phoneInputInfo?.countryCode).toBe('US');
    expect(result.current.isSmsSupported).toBe(true);
    await act(() => result.current.userSubmitPhoneNumber(PhoneCodeChannelType.Sms));
    expect(result.current.error).not.toBe(ErrorType.UnsupportedCountryError);
  });

  it('keeps a country picked before detection settled', async () => {
    mockDeviceLocation = { countryCode: undefined, loading: true };
    const { result, rerender } = await renderHook(() => useRequestPhoneCodeLogin());

    await act(() => result.current.setCountryCode('SV'));
    mockDeviceLocation = { countryCode: 'US', loading: false };
    await rerender({});

    expect(result.current.phoneInputInfo?.countryCode).toBe('SV');
  });

  it('does not drag a later flow status back to input when detection re-settles', async () => {
    mockDeviceLocation = { countryCode: 'SV', loading: false };

    const { result, rerender } = await renderReady();

    await act(() => {
      result.current.setStatus(RequestPhoneCodeStatus.RequestingCode);
    });
    mockDeviceLocation = { countryCode: 'US', loading: false };
    rerender({});

    expect(result.current.status).toBe(RequestPhoneCodeStatus.RequestingCode);
    expect(result.current.phoneInputInfo?.countryCode).toBe('SV');
  });
});

describe('useRequestPhoneCodeLogin — supported countries and channels', () => {
  it('lists every supported country id', async () => {
    const { result } = await renderReady();

    expect(result.current.supportedCountries).toEqual(['SV', 'US', 'GB']);
  });

  it('reports the channels the selected country supports', async () => {
    mockDeviceLocation = { countryCode: 'US', loading: false };

    const { result } = await renderReady();

    expect(result.current.isSmsSupported).toBe(true);
    expect(result.current.isWhatsAppSupported).toBe(true);
    expect(result.current.isTelegramSupported).toBe(true);
  });

  it('never offers Telegram on iOS', async () => {
    mockIsIos = true;
    mockDeviceLocation = { countryCode: 'US', loading: false };

    const { result } = await renderReady();

    expect(result.current.isTelegramSupported).toBe(false);
  });

  it('offers no channel for a country outside the supported list', async () => {
    mockDeviceLocation = { countryCode: 'FR', loading: false };

    const { result } = await renderReady();

    expect(result.current.isSmsSupported).toBe(false);
    expect(result.current.isWhatsAppSupported).toBe(false);
    expect(result.current.isTelegramSupported).toBe(false);
  });

  it('returns an empty list while the query has no data', async () => {
    mockCountriesQuery = { data: undefined, loading: true };

    const { result } = await renderReady();

    expect(result.current.supportedCountries).toEqual([]);
    expect(result.current.loadingSupportedCountries).toBe(true);
  });

  it('returns an empty list when globals is null', async () => {
    mockCountriesQuery = { data: { globals: null }, loading: false };

    const { result } = await renderReady();

    expect(result.current.supportedCountries).toEqual([]);
  });

  it('exposes the captcha loading flag', async () => {
    mockGeetest = { loadingRegisterCaptcha: true };

    const { result } = await renderReady();

    expect(result.current.captchaLoading).toBe(true);
  });

  it('lets the caller pick a country', async () => {
    const { result } = await renderReady();

    await act(() => result.current.setCountryCode('SV'));

    expect(result.current.phoneInputInfo?.countryCallingCode).toBe('503');
  });
});

describe('useRequestPhoneCodeLogin — setPhoneNumber', () => {
  it('formats the number as the user types and keeps the raw value', async () => {
    mockDeviceLocation = { countryCode: 'US', loading: false };
    const { result } = await renderReady();

    await act(() => result.current.setPhoneNumber(US_NUMBER));

    expect(result.current.phoneInputInfo).toEqual({
      countryCode: 'US',
      countryCallingCode: '1',
      formattedPhoneNumber: '(650) 253-0000',
      rawPhoneNumber: US_NUMBER,
    });
  });

  it('switches the country to the one an international number belongs to', async () => {
    mockDeviceLocation = { countryCode: 'US', loading: false };
    const { result } = await renderReady();

    await act(() => result.current.setPhoneNumber('+447400123456'));

    expect(result.current.phoneInputInfo?.countryCode).toBe('GB');
  });

  it('keeps the country when the input cannot be parsed', async () => {
    mockDeviceLocation = { countryCode: 'US', loading: false };
    const { result } = await renderReady();

    await act(() => result.current.setPhoneNumber('abc'));

    expect(result.current.phoneInputInfo?.countryCode).toBe('US');
    expect(result.current.phoneInputInfo?.rawPhoneNumber).toBe('abc');
  });

  it('clears a previous error and returns to input', async () => {
    mockDeviceLocation = { countryCode: 'US', loading: false };
    const { result } = await renderReady();

    await act(() => result.current.userSubmitPhoneNumber(PhoneCodeChannelType.Sms));
    expect(result.current.error).toBe(ErrorType.InvalidPhoneNumberError);

    await act(() => result.current.setPhoneNumber('650'));

    expect(result.current.error).toBeUndefined();
    expect(result.current.status).toBe(RequestPhoneCodeStatus.InputtingPhoneNumber);
  });

  it('ignores input while a code is being requested', async () => {
    mockDeviceLocation = { countryCode: 'US', loading: false };
    const { result } = await renderReady();

    await act(() => result.current.setStatus(RequestPhoneCodeStatus.RequestingCode));
    await act(() => result.current.setPhoneNumber(US_NUMBER));

    expect(result.current.phoneInputInfo?.rawPhoneNumber).toBe('');
    expect(result.current.status).toBe(RequestPhoneCodeStatus.RequestingCode);
  });
});

describe('useRequestPhoneCodeLogin — userSubmitPhoneNumber validation', () => {
  it('does nothing while the country is still loading', async () => {
    mockDeviceLocation = { countryCode: undefined, loading: true };
    const { result } = await renderHook(() => useRequestPhoneCodeLogin());

    await act(() => result.current.userSubmitPhoneNumber(PhoneCodeChannelType.Whatsapp));

    expect(result.current.status).toBe(RequestPhoneCodeStatus.LoadingCountryCode);
    expect(result.current.phoneCodeChannel).toBe(PhoneCodeChannelType.Sms);
  });

  it('does nothing while a code is being requested', async () => {
    mockDeviceLocation = { countryCode: 'US', loading: false };
    const { result } = await renderReady();

    await act(() => result.current.setStatus(RequestPhoneCodeStatus.RequestingCode));
    await act(() => result.current.userSubmitPhoneNumber(PhoneCodeChannelType.Whatsapp));

    expect(result.current.status).toBe(RequestPhoneCodeStatus.RequestingCode);
    expect(result.current.phoneCodeChannel).toBe(PhoneCodeChannelType.Sms);
  });

  it('flags an invalid number', async () => {
    mockDeviceLocation = { countryCode: 'US', loading: false };
    const { result } = await renderReady();

    await act(() => result.current.setPhoneNumber('123'));
    await act(() => result.current.userSubmitPhoneNumber(PhoneCodeChannelType.Sms));

    expect(result.current.status).toBe(RequestPhoneCodeStatus.Error);
    expect(result.current.error).toBe(ErrorType.InvalidPhoneNumberError);
    expect(result.current.validatedPhoneNumber).toBeUndefined();
  });

  it('flags an input that cannot be parsed as invalid', async () => {
    const { result } = await renderReady();

    await act(() => result.current.setPhoneNumber('abc'));
    await act(() => result.current.userSubmitPhoneNumber(PhoneCodeChannelType.Sms));

    expect(result.current.error).toBe(ErrorType.InvalidPhoneNumberError);
  });

  it('rejects a valid number that belongs to no country', async () => {
    const { result } = await renderReady();

    await act(() => result.current.setPhoneNumber('+80012345678'));
    await act(() => result.current.userSubmitPhoneNumber(PhoneCodeChannelType.Sms));

    expect(result.current.status).toBe(RequestPhoneCodeStatus.Error);
    expect(result.current.error).toBe(ErrorType.UnsupportedCountryError);
  });

  it('rejects SMS where the country does not support it', async () => {
    const { result } = await renderReady();

    await act(() => result.current.setPhoneNumber('+447400123456'));
    await act(() => result.current.userSubmitPhoneNumber(PhoneCodeChannelType.Sms));

    expect(result.current.error).toBe(ErrorType.UnsupportedCountryError);
    expect(result.current.phoneCodeChannel).toBe(PhoneCodeChannelType.Sms);
  });

  it('rejects WhatsApp where the country does not support it', async () => {
    const { result } = await renderReady();

    await act(() => result.current.setPhoneNumber('+50370123456'));
    await act(() => result.current.userSubmitPhoneNumber(PhoneCodeChannelType.Whatsapp));

    expect(result.current.error).toBe(ErrorType.UnsupportedCountryError);
    expect(result.current.phoneCodeChannel).toBe(PhoneCodeChannelType.Whatsapp);
  });

  it('rejects Telegram where the country does not support it', async () => {
    const { result } = await renderReady();

    await act(() => result.current.setPhoneNumber('+50370123456'));
    await act(() => result.current.userSubmitPhoneNumber(PhoneCodeChannelType.Telegram));

    expect(result.current.error).toBe(ErrorType.UnsupportedCountryError);
  });

  it('accepts Telegram without requesting a code', async () => {
    mockDeviceLocation = { countryCode: 'US', loading: false };
    const { result } = await renderReady();

    await act(() => result.current.setPhoneNumber(US_NUMBER));
    await act(() => result.current.userSubmitPhoneNumber(PhoneCodeChannelType.Telegram));

    expect(result.current.status).toBe(RequestPhoneCodeStatus.SuccessRequestingCode);
    expect(result.current.validatedPhoneNumber).toBe(US_E164);
    expect(result.current.phoneCodeChannel).toBe(PhoneCodeChannelType.Telegram);
    expect(postSpy).not.toHaveBeenCalled();
    expect(mockCaptchaRequestAuthCode).not.toHaveBeenCalled();
  });

  it('keeps the previous channel when none is passed, and checks support against the missing one', async () => {
    mockDeviceLocation = { countryCode: 'US', loading: false };
    mockInstanceName = 'Local';
    const { result } = await renderReady();

    await act(() => result.current.setPhoneNumber(US_NUMBER));
    await act(() =>
      result.current.userSubmitPhoneNumber(undefined as unknown as PhoneCodeChannelType),
    );

    expect(result.current.phoneCodeChannel).toBe(PhoneCodeChannelType.Sms);
    expect(result.current.validatedPhoneNumber).toBe(US_E164);
    expect(result.current.status).toBe(RequestPhoneCodeStatus.SuccessRequestingCode);
  });
});

describe('useRequestPhoneCodeLogin — requesting the code', () => {
  const submitUsNumber = async (channel: PhoneCodeChannelType = PhoneCodeChannelType.Sms) => {
    mockDeviceLocation = { countryCode: 'US', loading: false };
    const hook = await renderReady();
    await act(() => hook.result.current.setPhoneNumber(US_NUMBER));
    await act(async () => hook.result.current.userSubmitPhoneNumber(channel));
    return hook;
  };

  it.each(['Local', 'Staging'])('skips the request on the %s instance', async (name) => {
    mockInstanceName = name;

    const { result } = await submitUsNumber();

    expect(result.current.status).toBe(RequestPhoneCodeStatus.SuccessRequestingCode);
    expect(postSpy).not.toHaveBeenCalled();
    expect(mockRegisterCaptcha).not.toHaveBeenCalled();
  });

  describe('with an App Check token', () => {
    it('posts the number and channel to the app-check endpoint', async () => {
      const { result } = await submitUsNumber(PhoneCodeChannelType.Whatsapp);

      await waitFor(() => {
        expect(result.current.status).toBe(RequestPhoneCodeStatus.SuccessRequestingCode);
      });
      expect(postSpy).toHaveBeenCalledWith(
        'https://auth.test/auth/phone/code-appcheck',
        { phone: US_E164, channel: PhoneCodeChannelType.Whatsapp },
        { headers: { Appcheck: 'app-check-token' } },
      );
      expect(mockRegisterCaptcha).not.toHaveBeenCalled();
    });

    it('reports too many attempts when the rate limiter rejects', async () => {
      postSpy.mockRejectedValue(
        axiosErrorWith({ error: 'UserCodeAttemptIdentifierRateLimiterExceededError' }),
      );

      const { result } = await submitUsNumber();

      await waitFor(() => {
        expect(result.current.error).toBe(ErrorType.TooManyAttemptsError);
      });
      expect(result.current.status).toBe(RequestPhoneCodeStatus.Error);
    });

    it('reports a request error for any other server error', async () => {
      postSpy.mockRejectedValue(axiosErrorWith({ error: 'Something else' }));

      const { result } = await submitUsNumber();

      await waitFor(() => {
        expect(result.current.error).toBe(ErrorType.RequestCodeError);
      });
      expect(result.current.status).toBe(RequestPhoneCodeStatus.Error);
    });

    it('reports a request error when the axios error has no response', async () => {
      postSpy.mockRejectedValue(new AxiosError('network down', 'ERR_NETWORK'));

      const { result } = await submitUsNumber();

      await waitFor(() => {
        expect(result.current.error).toBe(ErrorType.RequestCodeError);
      });
    });

    it('reports a request error for a non-axios failure', async () => {
      postSpy.mockRejectedValue(new Error('boom'));

      const { result } = await submitUsNumber();

      await waitFor(() => {
        expect(result.current.error).toBe(ErrorType.RequestCodeError);
      });
    });
  });

  describe('without an App Check token (captcha path)', () => {
    beforeEach(() => {
      mockAppCheckToken = undefined;
    });

    const validation = {
      geetestChallenge: 'challenge',
      geetestValidate: 'validate',
      geetestSecCode: 'sec',
    };

    it('opens the captcha when no validation is available yet', async () => {
      const { result } = await submitUsNumber();

      await waitFor(() => expect(mockRegisterCaptcha).toHaveBeenCalledTimes(1));
      expect(result.current.status).toBe(RequestPhoneCodeStatus.CompletingCaptchaOrAppcheck);
      expect(postSpy).not.toHaveBeenCalled();
    });

    it('reports a failed captcha and resets the captcha error', async () => {
      mockGeetest = { loadingRegisterCaptcha: false, geetestError: 'captcha failed' };

      const { result } = await submitUsNumber();

      await waitFor(() => {
        expect(result.current.error).toBe(ErrorType.FailedCaptchaError);
      });
      expect(result.current.status).toBe(RequestPhoneCodeStatus.Error);
      expect(mockResetError).toHaveBeenCalledTimes(1);
      expect(mockRegisterCaptcha).not.toHaveBeenCalled();
    });

    it('requests the code with the captcha result once validation arrives', async () => {
      mockCaptchaRequestAuthCode.mockResolvedValue({
        data: { captchaRequestAuthCode: { success: true, errors: [] } },
      });
      const { result, rerender } = await submitUsNumber(PhoneCodeChannelType.Whatsapp);
      await waitFor(() => expect(mockRegisterCaptcha).toHaveBeenCalled());

      mockGeetest = { loadingRegisterCaptcha: false, geetestValidationData: validation };
      await act(async () => rerender({}));

      await waitFor(() => {
        expect(result.current.status).toBe(RequestPhoneCodeStatus.SuccessRequestingCode);
      });
      expect(mockCaptchaRequestAuthCode).toHaveBeenCalledWith({
        variables: {
          input: {
            phone: US_E164,
            challengeCode: 'challenge',
            validationCode: 'validate',
            secCode: 'sec',
            channel: PhoneCodeChannelType.Whatsapp,
          },
        },
      });
      expect(mockResetValidationData).toHaveBeenCalledTimes(1);
      expect(mockLogRequestAuthCode).toHaveBeenCalledWith({
        instance: 'Main',
        channel: PhoneCodeChannelType.Whatsapp,
      });
    });

    it('passes through the requesting state while the mutation is in flight', async () => {
      mockGeetest = { loadingRegisterCaptcha: false, geetestValidationData: validation };
      mockCaptchaRequestAuthCode.mockReturnValue(new Promise(() => {}));

      const { result } = await submitUsNumber();

      await waitFor(() => {
        expect(result.current.status).toBe(RequestPhoneCodeStatus.RequestingCode);
      });
    });

    it('reports too many attempts when the server says so', async () => {
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
      mockGeetest = { loadingRegisterCaptcha: false, geetestValidationData: validation };
      mockCaptchaRequestAuthCode.mockResolvedValue({
        data: {
          captchaRequestAuthCode: {
            success: false,
            errors: [{ code: 'OTHER' }, { code: 'TOO_MANY_REQUEST' }],
          },
        },
      });

      const { result } = await submitUsNumber();

      await waitFor(() => {
        expect(result.current.error).toBe(ErrorType.TooManyAttemptsError);
      });
      expect(result.current.status).toBe(RequestPhoneCodeStatus.Error);
      expect(logSpy).toHaveBeenCalledWith('Too many attempts');
      logSpy.mockRestore();
    });

    it('reports a request error for other server errors', async () => {
      mockGeetest = { loadingRegisterCaptcha: false, geetestValidationData: validation };
      mockCaptchaRequestAuthCode.mockResolvedValue({
        data: { captchaRequestAuthCode: { success: false, errors: [{ code: 'OTHER' }] } },
      });

      const { result } = await submitUsNumber();

      await waitFor(() => {
        expect(result.current.error).toBe(ErrorType.RequestCodeError);
      });
      expect(result.current.status).toBe(RequestPhoneCodeStatus.Error);
    });

    it('reports a request error when the mutation returns no data', async () => {
      mockGeetest = { loadingRegisterCaptcha: false, geetestValidationData: validation };
      mockCaptchaRequestAuthCode.mockResolvedValue({ data: undefined });

      const { result } = await submitUsNumber();

      await waitFor(() => {
        expect(result.current.error).toBe(ErrorType.RequestCodeError);
      });
      expect(result.current.status).toBe(RequestPhoneCodeStatus.Error);
    });

    it('reports a request error when the mutation throws', async () => {
      mockGeetest = { loadingRegisterCaptcha: false, geetestValidationData: validation };
      mockCaptchaRequestAuthCode.mockRejectedValue(new Error('network'));

      const { result } = await submitUsNumber();

      await waitFor(() => {
        expect(result.current.error).toBe(ErrorType.RequestCodeError);
      });
      expect(result.current.status).toBe(RequestPhoneCodeStatus.Error);
    });

    it('opens the captcha instead of requesting when validation exists but no number was validated', async () => {
      mockGeetest = { loadingRegisterCaptcha: false, geetestValidationData: validation };
      const { result } = await renderReady();

      await act(() => result.current.setStatus(RequestPhoneCodeStatus.CompletingCaptchaOrAppcheck));

      await waitFor(() => expect(mockRegisterCaptcha).toHaveBeenCalledTimes(1));
      expect(mockCaptchaRequestAuthCode).not.toHaveBeenCalled();
    });
  });
});
