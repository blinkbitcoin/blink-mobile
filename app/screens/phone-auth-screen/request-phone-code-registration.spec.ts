import { PhoneCodeChannelType } from '@app/graphql/generated';
import type { PhoneLoginChannel } from '@app/screens/phone-auth-screen/request-phone-code-login';
import {
  ErrorType,
  PhoneCodeChannelToFriendlyName,
  RequestPhoneCodeStatus,
  useRequestPhoneCodeRegistration,
} from '@app/screens/phone-auth-screen/request-phone-code-registration';
import { act, renderHook, waitFor } from '@testing-library/react-native';

type MockDeviceLocation = { countryCode: string | undefined; loading: boolean };
let mockDeviceLocation: MockDeviceLocation = { countryCode: undefined, loading: false };
const mockUseDeviceLocation = jest.fn<MockDeviceLocation, [unknown]>(() => mockDeviceLocation);
jest.mock('@app/hooks/use-device-location', () => ({
  __esModule: true,
  default: (options?: unknown) => mockUseDeviceLocation(options),
}));

type SupportedCountry = { id: string; supportedAuthChannels: string[] };
const defaultCountries: SupportedCountry[] = [
  { id: 'SV', supportedAuthChannels: ['SMS'] },
  { id: 'US', supportedAuthChannels: ['SMS', 'WHATSAPP'] },
  { id: 'GB', supportedAuthChannels: ['WHATSAPP'] },
];
let mockSupportedCountriesData:
  | { globals?: { supportedCountries: SupportedCountry[] } | null }
  | undefined;
const mockRegisterPhone = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  PhoneCodeChannelType: { Sms: 'SMS', Whatsapp: 'WHATSAPP', Telegram: 'TELEGRAM' },
  useUserPhoneRegistrationInitiateMutation: () => [mockRegisterPhone],
  useSupportedCountriesQuery: () => ({
    data: mockSupportedCountriesData,
    loading: false,
  }),
}));

let mockInstanceName = 'Main';
jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: {
      blinkInstance: { name: mockInstanceName, authUrl: 'https://auth.test' },
    },
    saveToken: jest.fn(),
  }),
}));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

const renderReady = async (country?: string) => {
  mockDeviceLocation = { countryCode: country, loading: false };
  const hook = await renderHook(() => useRequestPhoneCodeRegistration());
  await waitFor(() => {
    expect(hook.result.current.status).toBe(RequestPhoneCodeStatus.InputtingPhoneNumber);
  });
  return hook;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockDeviceLocation = { countryCode: undefined, loading: false };
  mockSupportedCountriesData = { globals: { supportedCountries: defaultCountries } };
  mockInstanceName = 'Main';
});

describe('PhoneCodeChannelToFriendlyName', () => {
  it('maps each channel to its display name', () => {
    expect(PhoneCodeChannelToFriendlyName).toEqual({ SMS: 'SMS', WHATSAPP: 'WhatsApp' });
  });
});

describe('useRequestPhoneCodeRegistration — country detection settle', () => {
  it('stays loading while detection is in flight', async () => {
    mockDeviceLocation = { countryCode: undefined, loading: true };

    const { result } = await renderHook(() => useRequestPhoneCodeRegistration());

    expect(result.current.status).toBe(RequestPhoneCodeStatus.LoadingCountryCode);
  });

  it('seeds the detected country and advances to input', async () => {
    mockDeviceLocation = { countryCode: 'US', loading: false };

    const { result } = await renderHook(() => useRequestPhoneCodeRegistration());

    await waitFor(() => {
      expect(result.current.status).toBe(RequestPhoneCodeStatus.InputtingPhoneNumber);
    });
    expect(result.current.phoneInputInfo?.countryCode).toBe('US');
  });

  it('detects as a custodial flow so an active Anon account does not block it', async () => {
    await renderHook(() => useRequestPhoneCodeRegistration());

    expect(mockUseDeviceLocation).toHaveBeenCalledWith({ isCustodialFlow: true });
  });

  it('still advances to input when detection settles without a country', async () => {
    mockDeviceLocation = { countryCode: undefined, loading: false };

    const { result } = await renderHook(() => useRequestPhoneCodeRegistration());

    await waitFor(() => {
      expect(result.current.status).toBe(RequestPhoneCodeStatus.InputtingPhoneNumber);
    });
    expect(result.current.phoneInputInfo).toBeUndefined();
  });

  it('does not drag a later flow status back to input when detection re-settles', async () => {
    mockDeviceLocation = { countryCode: 'SV', loading: false };

    const { result, rerender } = await renderHook(() => useRequestPhoneCodeRegistration());

    await waitFor(() => {
      expect(result.current.status).toBe(RequestPhoneCodeStatus.InputtingPhoneNumber);
    });

    await act(() => {
      result.current.setStatus(RequestPhoneCodeStatus.RequestingCode);
    });
    mockDeviceLocation = { countryCode: 'US', loading: false };
    rerender({});

    expect(result.current.status).toBe(RequestPhoneCodeStatus.RequestingCode);
    expect(result.current.phoneInputInfo?.countryCode).toBe('SV');
  });
});

describe('useRequestPhoneCodeRegistration — detection racing the user', () => {
  it('applies the detected country when the user typed before detection settled', async () => {
    mockDeviceLocation = { countryCode: undefined, loading: true };
    const { result, rerender } = await renderHook(() => useRequestPhoneCodeRegistration());

    await act(() => result.current.setPhoneNumber('6502530000'));
    mockDeviceLocation = { countryCode: 'US', loading: false };
    await rerender({});

    expect(result.current.phoneInputInfo?.countryCode).toBe('US');
  });

  it('keeps a country picked before detection settled', async () => {
    mockDeviceLocation = { countryCode: undefined, loading: true };
    const { result, rerender } = await renderHook(() => useRequestPhoneCodeRegistration());

    await act(() => result.current.setCountryCode('SV'));
    mockDeviceLocation = { countryCode: 'US', loading: false };
    await rerender({});

    expect(result.current.phoneInputInfo?.countryCode).toBe('SV');
  });
});

describe('useRequestPhoneCodeRegistration — supported countries', () => {
  it('lists every supported country id and the channels of the selected one', async () => {
    const { result } = await renderReady('US');

    expect(result.current.supportedCountries).toEqual(['SV', 'US', 'GB']);
    expect(result.current.isSmsSupported).toBe(true);
    expect(result.current.isWhatsAppSupported).toBe(true);
    expect(result.current.phoneCodeChannel).toBe(PhoneCodeChannelType.Sms);
  });

  it('reports only SMS for a country without WhatsApp', async () => {
    const { result } = await renderReady('SV');

    expect(result.current.isSmsSupported).toBe(true);
    expect(result.current.isWhatsAppSupported).toBe(false);
  });

  it('reports no channels for a country that is not supported', async () => {
    const { result } = await renderReady('DE');

    expect(result.current.isSmsSupported).toBe(false);
    expect(result.current.isWhatsAppSupported).toBe(false);
  });

  it('falls back to an empty list while the query has no data', async () => {
    mockSupportedCountriesData = undefined;

    const { result } = await renderReady('US');

    expect(result.current.supportedCountries).toEqual([]);
    expect(result.current.isSmsSupported).toBe(false);
    expect(result.current.isWhatsAppSupported).toBe(false);
  });

  it('follows a manually chosen country', async () => {
    const { result } = await renderReady('SV');

    await act(() => {
      result.current.setCountryCode('US');
    });

    expect(result.current.phoneInputInfo?.countryCode).toBe('US');
    expect(result.current.phoneInputInfo?.countryCallingCode).toBe('1');
    expect(result.current.isWhatsAppSupported).toBe(true);
  });
});

describe('useRequestPhoneCodeRegistration — setPhoneNumber', () => {
  it('stores the raw number and formats it for the selected country', async () => {
    const { result } = await renderReady('US');

    await act(() => {
      result.current.setPhoneNumber('6502530000');
    });

    expect(result.current.phoneInputInfo).toEqual({
      countryCode: 'US',
      countryCallingCode: '1',
      formattedPhoneNumber: '(650) 253-0000',
      rawPhoneNumber: '6502530000',
    });
  });

  it('switches country when a valid international number is pasted', async () => {
    const { result } = await renderReady('US');

    await act(() => {
      result.current.setPhoneNumber('+50370123456');
    });

    expect(result.current.phoneInputInfo?.countryCode).toBe('SV');
    expect(result.current.phoneInputInfo?.rawPhoneNumber).toBe('+50370123456');
  });

  it('keeps the country when the pasted number is not valid', async () => {
    const { result } = await renderReady('US');

    await act(() => {
      result.current.setPhoneNumber('123');
    });

    expect(result.current.phoneInputInfo?.countryCode).toBe('US');
    expect(result.current.phoneInputInfo?.rawPhoneNumber).toBe('123');
  });

  it('keeps the country when the pasted text cannot be parsed at all', async () => {
    const { result } = await renderReady('US');

    await act(() => {
      result.current.setPhoneNumber('ab');
    });

    expect(result.current.phoneInputInfo?.countryCode).toBe('US');
    expect(result.current.phoneInputInfo?.rawPhoneNumber).toBe('ab');
  });

  it('keeps the country when a valid pasted number belongs to no country', async () => {
    const { result } = await renderReady('US');

    await act(() => {
      result.current.setPhoneNumber('+870773111632');
    });

    expect(result.current.phoneInputInfo?.countryCode).toBe('US');
  });

  it('does not reparse when typing one digit at a time', async () => {
    const { result } = await renderReady('US');

    await act(() => {
      result.current.setPhoneNumber('+');
    });
    await act(() => {
      result.current.setPhoneNumber('+5');
    });

    expect(result.current.phoneInputInfo?.countryCode).toBe('US');
    expect(result.current.phoneInputInfo?.rawPhoneNumber).toBe('+5');
  });

  it('clears a previous error and returns to input', async () => {
    const { result } = await renderReady('US');

    await act(() => {
      result.current.setPhoneNumber('123');
    });
    await act(async () => {
      await result.current.userSubmitPhoneNumber(PhoneCodeChannelType.Sms);
    });
    expect(result.current.status).toBe(RequestPhoneCodeStatus.Error);

    await act(() => {
      result.current.setPhoneNumber('1234');
    });

    expect(result.current.status).toBe(RequestPhoneCodeStatus.InputtingPhoneNumber);
    expect(result.current.error).toBeUndefined();
  });

  it('ignores edits while a code is being requested', async () => {
    const { result } = await renderReady('US');

    await act(() => {
      result.current.setPhoneNumber('650');
      result.current.setStatus(RequestPhoneCodeStatus.RequestingCode);
    });
    await act(() => {
      result.current.setPhoneNumber('650253');
    });

    expect(result.current.phoneInputInfo?.rawPhoneNumber).toBe('650');
    expect(result.current.status).toBe(RequestPhoneCodeStatus.RequestingCode);
  });
});

describe('useRequestPhoneCodeRegistration — userSubmitPhoneNumber', () => {
  const typeNumber = async (country: string, number: string) => {
    const hook = await renderReady(country);
    await act(() => {
      hook.result.current.setPhoneNumber(number);
    });
    return hook;
  };

  const submit = async (
    result: { current: ReturnType<typeof useRequestPhoneCodeRegistration> },
    channel: PhoneLoginChannel,
  ) => {
    await act(async () => {
      await result.current.userSubmitPhoneNumber(channel);
    });
  };

  it('does nothing while the country is still loading', async () => {
    mockDeviceLocation = { countryCode: undefined, loading: true };
    const { result } = await renderHook(() => useRequestPhoneCodeRegistration());

    await submit(result, PhoneCodeChannelType.Whatsapp);

    expect(result.current.status).toBe(RequestPhoneCodeStatus.LoadingCountryCode);
    expect(result.current.phoneCodeChannel).toBe(PhoneCodeChannelType.Sms);
    expect(mockRegisterPhone).not.toHaveBeenCalled();
  });

  it('does nothing while a code is already being requested', async () => {
    const { result } = await typeNumber('US', '6502530000');
    await act(() => {
      result.current.setStatus(RequestPhoneCodeStatus.RequestingCode);
    });

    await submit(result, PhoneCodeChannelType.Sms);

    expect(result.current.status).toBe(RequestPhoneCodeStatus.RequestingCode);
    expect(mockRegisterPhone).not.toHaveBeenCalled();
  });

  it('flags an invalid phone number', async () => {
    const { result } = await typeNumber('US', '123');

    await submit(result, PhoneCodeChannelType.Sms);

    expect(result.current.status).toBe(RequestPhoneCodeStatus.Error);
    expect(result.current.error).toBe(ErrorType.InvalidPhoneNumberError);
    expect(result.current.validatedPhoneNumber).toBeUndefined();
    expect(mockRegisterPhone).not.toHaveBeenCalled();
  });

  it('flags a valid number that belongs to no country as unsupported', async () => {
    const { result } = await typeNumber('US', '+870773111632');

    await submit(result, PhoneCodeChannelType.Sms);

    expect(result.current.status).toBe(RequestPhoneCodeStatus.Error);
    expect(result.current.error).toBe(ErrorType.UnsupportedCountryError);
    expect(mockRegisterPhone).not.toHaveBeenCalled();
  });

  it('flags SMS as unsupported for a WhatsApp-only country', async () => {
    const { result } = await typeNumber('GB', '+447400123456');

    await submit(result, PhoneCodeChannelType.Sms);

    expect(result.current.status).toBe(RequestPhoneCodeStatus.Error);
    expect(result.current.error).toBe(ErrorType.UnsupportedCountryError);
  });

  it('flags WhatsApp as unsupported for an SMS-only country', async () => {
    const { result } = await typeNumber('SV', '70123456');

    await submit(result, PhoneCodeChannelType.Whatsapp);

    expect(result.current.status).toBe(RequestPhoneCodeStatus.Error);
    expect(result.current.error).toBe(ErrorType.UnsupportedCountryError);
    expect(result.current.phoneCodeChannel).toBe(PhoneCodeChannelType.Whatsapp);
  });

  it('skips the request on a Local instance and goes straight to validation', async () => {
    mockInstanceName = 'Local';
    const { result } = await typeNumber('US', '6502530000');

    await submit(result, PhoneCodeChannelType.Whatsapp);

    expect(mockRegisterPhone).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith('phoneRegistrationValidate', {
      phone: '+16502530000',
      channel: PhoneCodeChannelType.Whatsapp,
    });
    expect(result.current.validatedPhoneNumber).toBe('+16502530000');
    expect(result.current.status).toBe(RequestPhoneCodeStatus.InputtingPhoneNumber);
  });

  it('requests a code and navigates to validation on success', async () => {
    mockRegisterPhone.mockResolvedValue({
      data: { userPhoneRegistrationInitiate: { errors: [], success: true } },
    });
    const { result } = await typeNumber('US', '6502530000');

    await submit(result, PhoneCodeChannelType.Whatsapp);

    expect(mockRegisterPhone).toHaveBeenCalledWith({
      variables: { input: { phone: '+16502530000', channel: 'WHATSAPP' } },
    });
    expect(result.current.status).toBe(RequestPhoneCodeStatus.SuccessRequestingCode);
    expect(result.current.validatedPhoneNumber).toBe('+16502530000');
    expect(result.current.phoneCodeChannel).toBe(PhoneCodeChannelType.Whatsapp);
    expect(mockNavigate).toHaveBeenCalledWith('phoneRegistrationValidate', {
      phone: '+16502530000',
      channel: PhoneCodeChannelType.Whatsapp,
    });
  });

  it('shows the requesting status while the mutation is in flight', async () => {
    let resolveRequest: (value: unknown) => void = () => {};
    mockRegisterPhone.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );
    const { result } = await typeNumber('SV', '70123456');

    let pending: Promise<void> | undefined;
    await act(() => {
      pending = result.current.userSubmitPhoneNumber(
        PhoneCodeChannelType.Sms,
      ) as unknown as Promise<void>;
    });

    expect(result.current.status).toBe(RequestPhoneCodeStatus.RequestingCode);

    await act(async () => {
      resolveRequest({ data: { userPhoneRegistrationInitiate: { success: true } } });
      await pending;
    });

    expect(result.current.status).toBe(RequestPhoneCodeStatus.SuccessRequestingCode);
  });

  it.each([
    ['no data', { data: undefined }],
    ['a null payload', { data: { userPhoneRegistrationInitiate: null } }],
    ['no errors field', { data: { userPhoneRegistrationInitiate: { success: true } } }],
  ])('treats a response with %s as success', async (_label, response) => {
    mockRegisterPhone.mockResolvedValue(response);
    const { result } = await typeNumber('US', '6502530000');

    await submit(result, PhoneCodeChannelType.Sms);

    expect(result.current.status).toBe(RequestPhoneCodeStatus.SuccessRequestingCode);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
  });

  it('reports a request error when the response carries errors', async () => {
    mockRegisterPhone.mockResolvedValue({
      data: {
        userPhoneRegistrationInitiate: {
          errors: [{ message: 'Phone already in use' }],
          success: false,
        },
      },
    });
    const { result } = await typeNumber('US', '6502530000');

    await submit(result, PhoneCodeChannelType.Sms);

    expect(result.current.status).toBe(RequestPhoneCodeStatus.Error);
    expect(result.current.error).toBe(ErrorType.RequestCodeError);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('logs and reports a request error when the mutation throws', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const failure = new Error('network down');
    mockRegisterPhone.mockRejectedValue(failure);
    const { result } = await typeNumber('US', '6502530000');

    await submit(result, PhoneCodeChannelType.Sms);

    expect(consoleSpy).toHaveBeenCalledWith(failure);
    expect(result.current.status).toBe(RequestPhoneCodeStatus.Error);
    expect(result.current.error).toBe(ErrorType.RequestCodeError);
    expect(mockNavigate).not.toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('keeps the previous channel when submitted without one', async () => {
    mockRegisterPhone.mockResolvedValue({
      data: { userPhoneRegistrationInitiate: { errors: [] } },
    });
    const { result } = await typeNumber('US', '6502530000');

    await submit(result, undefined as unknown as PhoneLoginChannel);

    expect(result.current.phoneCodeChannel).toBe(PhoneCodeChannelType.Sms);
    // Looks off: with no channel the WhatsApp/SMS support checks are skipped and
    // the mutation is sent with an undefined channel
    expect(mockRegisterPhone).toHaveBeenCalledWith({
      variables: { input: { phone: '+16502530000', channel: undefined } },
    });
  });
});
