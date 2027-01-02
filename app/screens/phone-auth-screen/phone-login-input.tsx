import { BlinkErrorBox } from '@app/components/atomic/blink-error-box';
import { BlinkInfo } from '@app/components/atomic/blink-info';
import { ContactSupportButton } from '@app/components/contact-support-button/contact-support-button';
import { CountryCodePicker } from '@app/components/phone-input/country-code-picker';
import { PhoneCodeChannelType } from '@app/graphql/generated';
import { useAppConfig } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import { radius } from '@app/rne-theme/radius';
import type { InputRef } from '@app/types/themed-input.types';
import { testProps } from '@app/utils/testProps';
import { type RouteProp, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Input, makeStyles, Text, useTheme } from '@rn-vui/themed';
import type { CountryCode as PhoneNumberCountryCode } from 'libphonenumber-js/mobile';
import type * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import type { CountryCode } from 'react-native-country-picker-modal';

import { Screen } from '../../components/screen';
import type { PhoneValidationStackParamList } from '../../navigation/stack-param-lists';
import { PhoneChannelButton } from './phone-channel-buttons';
import { PhoneLoginInitiateType } from './phone-login-initiate-type';
import {
  ErrorType,
  RequestPhoneCodeStatus,
  useRequestPhoneCodeLogin,
} from './request-phone-code-login';

const DEFAULT_COUNTRY_CODE = 'SV';
const PLACEHOLDER_PHONE_NUMBER = '123-456-7890';

const useStyles = makeStyles(({ colors }) => ({
  screenStyle: {
    padding: 20,
    flexGrow: 1,
  },

  inputContainer: {
    marginBottom: 20,
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: 48,
  },
  textContainer: {
    marginBottom: 20,
  },
  viewWrapper: { flex: 1 },

  activityIndicator: { marginTop: 12 },

  keyboardContainer: {
    paddingHorizontal: 10,
  },

  codeTextStyle: {},
  /** No `flex` here on purpose: the phone field beside it already takes the row's free
   *  space, so growing this button too would split the row in half and leave the number
   *  too narrow to read. A flag and a calling code come to a little under `minWidth` at
   *  the default text size, so in practice the floor is the width, and what it buys is a
   *  button that does not twitch between a "+1" and a "+503". */
  countryPickerButtonStyle: {
    minWidth: 110,
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radius.default,
    paddingHorizontal: 10,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  bottom: {
    flex: 1,
    justifyContent: 'flex-end',
    marginBottom: 14,
  },
  inputComponentContainerStyle: {
    flex: 1,
    marginLeft: 20,
    paddingLeft: 0,
    paddingRight: 0,
  },
  inputContainerStyle: {
    flex: 1,
    borderWidth: 0,
    borderBottomWidth: 0,
    paddingHorizontal: 10,
    backgroundColor: colors.surfaceInteractive,
    borderRadius: radius.default,
  },
  /** Applied to the country picker too: it always looks like the number field. */
  fieldFocused: {
    backgroundColor: colors.surfaceFocused,
  },
  errorContainer: {
    marginBottom: 20,
  },
  infoContainer: {
    marginBottom: 20,
  },
  contactSupportButton: {
    marginTop: 10,
  },
  loadingView: { flex: 1, justifyContent: 'center', alignItems: 'center' },
}));

const DisableCountriesForAccountCreation = [''];
type PhoneLoginInitiateScreenProps = {
  route: RouteProp<PhoneValidationStackParamList, 'phoneLoginInitiate'>;
};
export const PhoneLoginInitiateScreen: React.FC<PhoneLoginInitiateScreenProps> = ({ route }) => {
  const { appConfig } = useAppConfig();

  const styles = useStyles();

  const phoneInputRef = useRef<InputRef>(null);
  // The field autofocuses on mount, so start focused: no resting fill flashes first.
  const [isFieldFocused, setIsFieldFocused] = useState(true);

  const navigation =
    useNavigation<NativeStackNavigationProp<PhoneValidationStackParamList, 'phoneLoginInitiate'>>();

  const {
    theme: { colors },
  } = useTheme();

  const {
    userSubmitPhoneNumber,
    captchaLoading,
    status,
    setPhoneNumber,
    isTelegramSupported,
    isSmsSupported,
    isWhatsAppSupported,
    phoneInputInfo,
    phoneCodeChannel,
    error,
    validatedPhoneNumber,
    setStatus,
    setCountryCode,
    supportedCountries,
    loadingSupportedCountries,
  } = useRequestPhoneCodeLogin();

  const { LL } = useI18nContext();

  const screenType = route.params.type;
  const phoneChannel = route.params.channel;
  const onboarding = route.params.onboarding;

  const isDisabledCountryAndCreateAccount =
    screenType === PhoneLoginInitiateType.CreateAccount &&
    phoneInputInfo?.countryCode &&
    DisableCountriesForAccountCreation.includes(phoneInputInfo.countryCode);

  const handleCountrySelect = (country: { cca2: string }) => {
    setCountryCode(country.cca2 as PhoneNumberCountryCode);
    setTimeout(() => {
      phoneInputRef.current?.focus();
    }, 100);
  };

  const handleCountryPickerClose = () => {
    setTimeout(() => {
      phoneInputRef.current?.focus();
    }, 300);
  };

  useEffect(() => {
    if (status !== RequestPhoneCodeStatus.SuccessRequestingCode) return;

    setStatus(RequestPhoneCodeStatus.InputtingPhoneNumber);

    if (phoneCodeChannel === PhoneCodeChannelType.Telegram) {
      navigation.navigate('telegramLoginValidate', {
        phone: validatedPhoneNumber || '',
        type: screenType,
        onboarding,
      });
      return;
    }

    navigation.navigate('phoneLoginValidate', {
      type: screenType,
      phone: validatedPhoneNumber || '',
      channel: phoneCodeChannel,
      onboarding,
    });
  }, [
    status,
    phoneCodeChannel,
    validatedPhoneNumber,
    navigation,
    setStatus,
    screenType,
    onboarding,
  ]);

  useEffect(() => {
    if (appConfig?.blinkInstance.id !== 'Local') {
      return;
    }

    // The backend's test number is Salvadoran: choose its country with it, or a detected
    // country would make it invalid.
    setTimeout(() => {
      setCountryCode('SV');
      setPhoneNumber('66667777');
    }, 0);
    // we intentionally do not want to add setPhoneNumber so that we can use other phone if needed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appConfig]);

  if (status === RequestPhoneCodeStatus.LoadingCountryCode || loadingSupportedCountries) {
    return (
      <Screen>
        <View style={styles.loadingView}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      </Screen>
    );
  }

  let errorMessage: string | undefined;
  if (error) {
    switch (error) {
      case ErrorType.FailedCaptchaError:
        errorMessage = LL.PhoneLoginInitiateScreen.errorRequestingCaptcha();
        break;
      case ErrorType.RequestCodeError:
        errorMessage = LL.PhoneLoginInitiateScreen.errorRequestingCode();
        break;
      case ErrorType.TooManyAttemptsError:
        errorMessage = LL.errors.tooManyRequestsPhoneCode();
        break;
      case ErrorType.InvalidPhoneNumberError:
        errorMessage = LL.PhoneLoginInitiateScreen.errorInvalidPhoneNumber();
        break;
      case ErrorType.UnsupportedCountryError:
        errorMessage = LL.PhoneLoginInitiateScreen.errorUnsupportedCountry();
        break;
    }
  }
  if (!isSmsSupported && !isWhatsAppSupported && !isTelegramSupported) {
    errorMessage = LL.PhoneLoginInitiateScreen.errorUnsupportedCountry();
  }
  if (isDisabledCountryAndCreateAccount) {
    errorMessage = LL.PhoneLoginInitiateScreen.errorUnsupportedCountry();
  }

  let info: string | undefined;
  if (phoneInputInfo?.countryCode && phoneInputInfo.countryCode === 'AR') {
    info = LL.PhoneLoginInitiateScreen.infoArgentina();
  }

  return (
    <Screen
      preset="scroll"
      style={styles.screenStyle}
      keyboardOffset="navigationHeader"
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.viewWrapper}>
        <View style={styles.textContainer}>
          <Text type={'h2'}>{LL.PhoneLoginInitiateScreen.header()}</Text>
        </View>

        <View style={styles.inputContainer}>
          <CountryCodePicker
            countryCode={(phoneInputInfo?.countryCode || DEFAULT_COUNTRY_CODE) as CountryCode}
            countryCodes={supportedCountries as CountryCode[]}
            onSelect={handleCountrySelect}
            onClose={handleCountryPickerClose}
            buttonStyle={[styles.countryPickerButtonStyle, isFieldFocused && styles.fieldFocused]}
          />
          <Input
            {...testProps('telephoneNumber')}
            accessibilityLabel={LL.common.phoneNumber()}
            ref={phoneInputRef}
            placeholder={PLACEHOLDER_PHONE_NUMBER}
            containerStyle={styles.inputComponentContainerStyle}
            inputContainerStyle={[
              styles.inputContainerStyle,
              isFieldFocused && styles.fieldFocused,
            ]}
            renderErrorMessage={false}
            textContentType="telephoneNumber"
            keyboardType="phone-pad"
            value={phoneInputInfo?.rawPhoneNumber}
            onChangeText={setPhoneNumber}
            onFocus={() => setIsFieldFocused(true)}
            onBlur={() => setIsFieldFocused(false)}
            autoFocus={true}
          />
        </View>
        {info && (
          <View style={styles.infoContainer}>
            <BlinkInfo>{info}</BlinkInfo>
          </View>
        )}
        {errorMessage && (
          <View style={styles.errorContainer}>
            <BlinkErrorBox errorMessage={errorMessage} />
            <ContactSupportButton containerStyle={styles.contactSupportButton} />
          </View>
        )}
        <PhoneChannelButton
          phoneCodeChannel={phoneChannel}
          captchaLoading={captchaLoading}
          isDisabled={isDisabledCountryAndCreateAccount}
          submit={userSubmitPhoneNumber}
          customStyle={styles.bottom}
        />
      </View>
    </Screen>
  );
};
