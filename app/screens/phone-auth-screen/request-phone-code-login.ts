import { gql } from '@apollo/client';
import { getDevScenario } from '@app/config/dev-scenario';
import {
  PhoneCodeChannelType,
  useCaptchaRequestAuthCodeMutation,
  useSupportedCountriesQuery,
} from '@app/graphql/generated';
import { useAppConfig, useGeetestCaptcha } from '@app/hooks';
import useDeviceLocation from '@app/hooks/use-device-location';
import { logRequestAuthCode } from '@app/utils/analytics';
import axios, { isAxiosError } from 'axios';
import {
  AsYouType,
  type CountryCode,
  getCountryCallingCode,
  parsePhoneNumberFromString,
} from 'libphonenumber-js/mobile';
import { useEffect, useMemo, useState } from 'react';

import useAppCheckToken from '../get-started-screen/use-device-token';

export const RequestPhoneCodeStatus = {
  LoadingCountryCode: 'LoadingCountryCode',
  InputtingPhoneNumber: 'InputtingPhoneNumber',
  CompletingCaptchaOrAppcheck: 'CompletingCaptchaOrAppcheck',
  RequestingCode: 'RequestingCode',
  SuccessRequestingCode: 'SuccessRequestingCode',
  Error: 'Error',
} as const;

export const ErrorType = {
  InvalidPhoneNumberError: 'InvalidPhoneNumberError',
  FailedCaptchaError: 'FailedCaptchaError',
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
  captchaLoading: boolean;
  setCountryCode: (countryCode: CountryCode) => void;
  setPhoneNumber: (number: string) => void;
  supportedCountries: CountryCode[];
  loadingSupportedCountries: boolean;
};

/** How a login code reaches a phone: the channels of the backend's list that this app offers. */
export type PhoneLoginChannel =
  typeof PhoneCodeChannelType.Sms | typeof PhoneCodeChannelType.Whatsapp;

export const PhoneCodeChannelToFriendlyName: Record<PhoneLoginChannel, string> = {
  [PhoneCodeChannelType.Sms]: 'SMS',
  [PhoneCodeChannelType.Whatsapp]: 'WhatsApp',
};

gql`
  mutation captchaRequestAuthCode($input: CaptchaRequestAuthCodeInput!) {
    captchaRequestAuthCode(input: $input) {
      errors {
        message
        code
      }
      success
    }
  }

  query supportedCountries {
    globals {
      supportedCountries {
        id
        supportedAuthChannels
      }
    }
  }
`;

export const useRequestPhoneCodeLogin = (): UseRequestPhoneCodeReturn => {
  const [status, setStatus] = useState<RequestPhoneCodeStatus>(
    RequestPhoneCodeStatus.LoadingCountryCode,
  );
  const [countryCode, setCountryCode] = useState<CountryCode | undefined>();
  const [rawPhoneNumber, setRawPhoneNumber] = useState<string>('');
  const [validatedPhoneNumber, setValidatedPhoneNumber] = useState<string | undefined>();
  const [phoneCodeChannel, setPhoneCodeChannel] = useState<PhoneLoginChannel>(
    PhoneCodeChannelType.Sms,
  );

  const {
    appConfig: {
      blinkInstance: { authUrl },
    },
  } = useAppConfig();

  const { appConfig } = useAppConfig();

  const [error, setError] = useState<ErrorType | undefined>();
  const [captchaRequestAuthCode] = useCaptchaRequestAuthCodeMutation();

  const { data, loading: loadingSupportedCountries } = useSupportedCountriesQuery();
  const { countryCode: detectedCountryCode, loading: loadingDetectedCountryCode } =
    useDeviceLocation({ isCustodialFlow: true });

  const appCheckToken = useAppCheckToken({});

  const {
    geetestError,
    geetestValidationData,
    loadingRegisterCaptcha,
    registerCaptcha,
    resetError,
    resetValidationData,
  } = useGeetestCaptcha();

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
   *  when the user has not chosen one: typing before it settles (or the Local prefill)
   *  must not lose it, a country picked meanwhile must not be overwritten, and a later
   *  re-settle must not change it mid-flow. Adjusted during render. */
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

  // when phone number is submitted and either captcha is requested, or appcheck is used
  useEffect(() => {
    if (status !== RequestPhoneCodeStatus.CompletingCaptchaOrAppcheck) {
      return;
    }

    const captchaPath = async () => {
      if (geetestError) {
        setStatus(RequestPhoneCodeStatus.Error);
        setError(ErrorType.FailedCaptchaError);
        resetError();
        return;
      }

      if (geetestValidationData && validatedPhoneNumber) {
        setStatus(RequestPhoneCodeStatus.RequestingCode);
        const input = {
          phone: validatedPhoneNumber,
          challengeCode: geetestValidationData.geetestChallenge,
          validationCode: geetestValidationData.geetestValidate,
          secCode: geetestValidationData.geetestSecCode,
          channel: phoneCodeChannel,
        } as const;
        resetValidationData();
        logRequestAuthCode({
          instance: appConfig.blinkInstance.id,
          channel: phoneCodeChannel,
        });

        try {
          const { data } = await captchaRequestAuthCode({ variables: { input } });

          if (data?.captchaRequestAuthCode.success) {
            setStatus(RequestPhoneCodeStatus.SuccessRequestingCode);
            return;
          }

          setStatus(RequestPhoneCodeStatus.Error);
          const errors = data?.captchaRequestAuthCode.errors;

          if (errors?.some((error) => error.code === 'TOO_MANY_REQUEST')) {
            // biome-ignore lint/suspicious/noConsole: deliberate diagnostic for rate-limited requests, pinned by the spec
            console.log('Too many attempts');
            setError(ErrorType.TooManyAttemptsError);
          } else {
            setError(ErrorType.RequestCodeError);
          }
        } catch {
          setStatus(RequestPhoneCodeStatus.Error);
          setError(ErrorType.RequestCodeError);
        }
      } else {
        // we first register captcha, which will set geetestValidationData
        registerCaptcha();
      }
    };

    const appCheckPath = async () => {
      try {
        await axios.post(
          `${authUrl}/auth/phone/code-appcheck`,
          {
            phone: validatedPhoneNumber,
            channel: phoneCodeChannel,
          },
          {
            headers: {
              Appcheck: appCheckToken,
            },
          },
        );

        setStatus(RequestPhoneCodeStatus.SuccessRequestingCode);
      } catch (err) {
        setStatus(RequestPhoneCodeStatus.Error);
        if (
          isAxiosError(err) &&
          err.response?.data.error === 'UserCodeAttemptIdentifierRateLimiterExceededError'
        ) {
          setError(ErrorType.TooManyAttemptsError);
        } else {
          setError(ErrorType.RequestCodeError);
        }
      }
    };

    if (__DEV__ && getDevScenario() === 'onboarding:phone-too-many-requests') {
      // oxlint-disable-next-line react/set-state-in-effect -- dev scenario short-circuits the request state machine on Local
      setStatus(RequestPhoneCodeStatus.Error);
      setError(ErrorType.TooManyAttemptsError);
      return;
    }

    if (__DEV__ && getDevScenario() === 'onboarding:phone-request-error') {
      // oxlint-disable-next-line react/set-state-in-effect -- dev scenario short-circuits the request state machine on Local
      setStatus(RequestPhoneCodeStatus.Error);
      setError(ErrorType.RequestCodeError);
      return;
    }

    const skipRequestPhoneCode =
      appConfig.blinkInstance.name === 'Local' || appConfig.blinkInstance.name === 'Staging';

    if (skipRequestPhoneCode) {
      // oxlint-disable-next-line react/set-state-in-effect -- this effect drives the request state machine off the captcha SDK's results and the publicly settable status (setStatus(CompletingCaptchaOrAppcheck) must still resolve here); moving it into the submit handler would change that contract
      setStatus(RequestPhoneCodeStatus.SuccessRequestingCode);
    } else if (appCheckToken) {
      appCheckPath();
    } else {
      captchaPath();
    }
  }, [
    status,
    geetestValidationData,
    validatedPhoneNumber,
    appConfig,
    captchaRequestAuthCode,
    geetestError,
    phoneCodeChannel,
    resetError,
    resetValidationData,
    registerCaptcha,
    appCheckToken,
    authUrl,
  ]);

  const setPhoneNumber = (number: string) => {
    if (status === RequestPhoneCodeStatus.RequestingCode) {
      return;
    }

    const parsedPhoneNumber = parsePhoneNumberFromString(number, countryCode);
    if (parsedPhoneNumber?.country) {
      setCountryCode(parsedPhoneNumber.country);
    }

    setRawPhoneNumber(number);
    setError(undefined);
    setStatus(RequestPhoneCodeStatus.InputtingPhoneNumber);
  };

  const userSubmitPhoneNumber = (phoneCodeChannel: PhoneLoginChannel) => {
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

      setStatus(RequestPhoneCodeStatus.CompletingCaptchaOrAppcheck);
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
    captchaLoading: loadingRegisterCaptcha,
    setCountryCode,
    setPhoneNumber,
    supportedCountries: allSupportedCountries,
    loadingSupportedCountries: loadingSupportedCountries || loadingDetectedCountryCode,
  };
};
