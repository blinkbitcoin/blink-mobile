import { gql } from '@apollo/client';
import {
  PhoneCodeChannelType,
  useSupportedCountriesQuery,
  useUserPhoneRegistrationInitiateMutation,
} from '@app/graphql/generated';
import { useAppConfig } from '@app/hooks';
import useDeviceLocation from '@app/hooks/use-device-location';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  AsYouType,
  type CountryCode,
  getCountryCallingCode,
  parsePhoneNumberFromString,
} from 'libphonenumber-js/mobile';
import { useMemo, useState } from 'react';

import type { PhoneLoginChannel } from './request-phone-code-login';

export const RequestPhoneCodeStatus = {
  LoadingCountryCode: 'LoadingCountryCode',
  InputtingPhoneNumber: 'InputtingPhoneNumber',
  RequestingCode: 'RequestingCode',
  SuccessRequestingCode: 'SuccessRequestingCode',
  Error: 'Error',
} as const;

export const ErrorType = {
  InvalidPhoneNumberError: 'InvalidPhoneNumberError',
  TooManyAttemptsError: 'TooManyAttemptsError',
  RequestCodeError: 'RequestCodeError',
  UnsupportedCountryError: 'UnsupportedCountryError',
} as const;

type ErrorType = (typeof ErrorType)[keyof typeof ErrorType];

export type RequestPhoneCodeStatus =
  (typeof RequestPhoneCodeStatus)[keyof typeof RequestPhoneCodeStatus];

type PhoneInputInfo = {
  countryCode: CountryCode;
  countryCallingCode: string;
  formattedPhoneNumber: string;
  rawPhoneNumber: string;
};

export type UseRequestPhoneCodeReturn = {
  userSubmitPhoneNumber: (phoneCodeChannel: PhoneLoginChannel) => void;
  setStatus: (status: RequestPhoneCodeStatus) => void;
  status: RequestPhoneCodeStatus;
  phoneInputInfo?: PhoneInputInfo;
  validatedPhoneNumber?: string;
  isWhatsAppSupported: boolean;
  isSmsSupported: boolean;
  phoneCodeChannel: PhoneLoginChannel;
  error?: ErrorType;
  setCountryCode: (countryCode: CountryCode) => void;
  setPhoneNumber: (number: string) => void;
  supportedCountries: CountryCode[];
};

export const PhoneCodeChannelToFriendlyName = {
  [PhoneCodeChannelType.Sms]: 'SMS',
  [PhoneCodeChannelType.Whatsapp]: 'WhatsApp',
};

gql`
  mutation userPhoneRegistrationInitiate($input: UserPhoneRegistrationInitiateInput!) {
    userPhoneRegistrationInitiate(input: $input) {
      errors {
        message
      }
      success
    }
  }
`;

export const useRequestPhoneCodeRegistration = (): UseRequestPhoneCodeReturn => {
  const [status, setStatus] = useState<RequestPhoneCodeStatus>(
    RequestPhoneCodeStatus.LoadingCountryCode,
  );

  const [countryCode, setCountryCode] = useState<CountryCode | undefined>();
  const [rawPhoneNumber, setRawPhoneNumber] = useState<string>('');
  const [validatedPhoneNumber, setValidatedPhoneNumber] = useState<string | undefined>();
  const [phoneCodeChannel, setPhoneCodeChannel] = useState<PhoneLoginChannel>(
    PhoneCodeChannelType.Sms,
  );
  const { appConfig } = useAppConfig();
  const skipRequestPhoneCode = appConfig.blinkInstance.name === 'Local';

  const [registerPhone] = useUserPhoneRegistrationInitiateMutation();

  const [error, setError] = useState<ErrorType | undefined>();

  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList, 'phoneRegistrationInitiate'>>();

  const { data } = useSupportedCountriesQuery();
  const { countryCode: detectedCountryCode, loading: loadingDetectedCountryCode } =
    useDeviceLocation({ isCustodialFlow: true });

  const { isWhatsAppSupported, isSmsSupported, allSupportedCountries } = useMemo(() => {
    const currentCountry = data?.globals?.supportedCountries.find(
      (country) => country.id === countryCode,
    );

    const allSupportedCountries = (data?.globals?.supportedCountries.map((country) => country.id) ||
      []) as CountryCode[];

    const isWhatsAppSupported =
      currentCountry?.supportedAuthChannels.includes(PhoneCodeChannelType.Whatsapp) || false;
    const isSmsSupported =
      currentCountry?.supportedAuthChannels.includes(PhoneCodeChannelType.Sms) || false;

    return {
      isWhatsAppSupported,
      isSmsSupported,
      allSupportedCountries,
    };
  }, [data?.globals, countryCode]);

  /** The detected country is applied once, the first time detection settles, and only
   *  when the user has not chosen one: typing before it settles must not lose it, a
   *  country picked meanwhile must not be overwritten, and a later re-settle must not
   *  change it mid-flow. Adjusted during render. */
  const [detectionApplied, setDetectionApplied] = useState(false);
  if (!detectionApplied && !loadingDetectedCountryCode) {
    setDetectionApplied(true);
    if (detectedCountryCode && !countryCode) setCountryCode(detectedCountryCode);
  }

  /** One-shot advance once detection settles, so a late re-settle cannot yank an
   *  in-progress captcha or request back to the input step. Adjusted during
   *  render: the status guard makes it fire once per LoadingCountryCode phase. */
  if (status === RequestPhoneCodeStatus.LoadingCountryCode && !loadingDetectedCountryCode) {
    setStatus(RequestPhoneCodeStatus.InputtingPhoneNumber);
  }

  const setPhoneNumber = (number: string) => {
    if (status === RequestPhoneCodeStatus.RequestingCode) {
      return;
    }
    // handle paste
    if (number.length - rawPhoneNumber.length > 1) {
      const parsedPhoneNumber = parsePhoneNumberFromString(number, countryCode);

      if (parsedPhoneNumber?.isValid()) {
        parsedPhoneNumber.country && setCountryCode(parsedPhoneNumber.country);
      }
    }

    setRawPhoneNumber(number);
    setError(undefined);
    setStatus(RequestPhoneCodeStatus.InputtingPhoneNumber);
  };

  const userSubmitPhoneNumber = async (phoneCodeChannel: PhoneLoginChannel) => {
    if (
      status === RequestPhoneCodeStatus.LoadingCountryCode ||
      status === RequestPhoneCodeStatus.RequestingCode
    ) {
      return;
    }

    const parsedPhoneNumber = parsePhoneNumberFromString(rawPhoneNumber, countryCode);
    phoneCodeChannel && setPhoneCodeChannel(phoneCodeChannel);
    if (parsedPhoneNumber?.isValid()) {
      if (
        !parsedPhoneNumber.country ||
        (phoneCodeChannel === PhoneCodeChannelType.Sms && !isSmsSupported) ||
        (phoneCodeChannel === PhoneCodeChannelType.Whatsapp && !isWhatsAppSupported)
      ) {
        setStatus(RequestPhoneCodeStatus.Error);
        setError(ErrorType.UnsupportedCountryError);
        return;
      }

      setValidatedPhoneNumber(parsedPhoneNumber.number);

      if (skipRequestPhoneCode) {
        navigation.navigate('phoneRegistrationValidate', {
          phone: parsedPhoneNumber.number,
          channel: phoneCodeChannel,
        });
        return;
      }

      setStatus(RequestPhoneCodeStatus.RequestingCode);

      try {
        const res = await registerPhone({
          variables: {
            input: { phone: parsedPhoneNumber.number, channel: phoneCodeChannel },
          },
        });

        if (res.data?.userPhoneRegistrationInitiate?.errors?.length) {
          setStatus(RequestPhoneCodeStatus.Error);
          // TODO: show error message
          setError(ErrorType.RequestCodeError);
        } else {
          setStatus(RequestPhoneCodeStatus.SuccessRequestingCode);
          navigation.navigate('phoneRegistrationValidate', {
            phone: parsedPhoneNumber.number,
            channel: phoneCodeChannel,
          });
        }
      } catch (error) {
        // biome-ignore lint/suspicious/noConsole: intentional error reporting for a failed registration request
        console.error(error);
        setStatus(RequestPhoneCodeStatus.Error);
        setError(ErrorType.RequestCodeError);
      }
    } else {
      setStatus(RequestPhoneCodeStatus.Error);
      setError(ErrorType.InvalidPhoneNumberError);
    }
  };

  let phoneInputInfo: PhoneInputInfo | undefined;
  if (countryCode) {
    phoneInputInfo = {
      countryCode,
      formattedPhoneNumber: new AsYouType(countryCode).input(rawPhoneNumber),
      countryCallingCode: getCountryCallingCode(countryCode),
      rawPhoneNumber,
    };
  }

  return {
    status,
    setStatus,
    phoneInputInfo,
    validatedPhoneNumber,
    error,
    userSubmitPhoneNumber,
    phoneCodeChannel,
    isWhatsAppSupported,
    isSmsSupported,
    setCountryCode,
    setPhoneNumber,
    supportedCountries: allSupportedCountries,
  };
};
