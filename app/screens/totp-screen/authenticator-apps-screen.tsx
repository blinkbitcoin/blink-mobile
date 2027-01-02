import GoogleAuthenticatorIcon from '@app/assets/icons/authenticator-apps/google-authenticator.svg';
import ProtonAuthenticatorIcon from '@app/assets/icons/authenticator-apps/proton-authenticator.svg';
import TwoFasAuthIcon from '@app/assets/icons/authenticator-apps/twofas-auth.svg';
import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { IconHero } from '@app/components/icon-hero';
import { StepLayout } from '@app/components/step-layout';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { TranslationFunctions } from '@app/i18n/i18n-types';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { fonts } from '@app/rne-theme/fonts';
import { radius } from '@app/rne-theme/radius';
import { AuthenticatorApp } from '@app/types/two-factor-enforcement';
import {
  logAuthenticatorAppSelected,
  logAuthenticatorEducationCompleted,
} from '@app/utils/analytics';
import { reportError } from '@app/utils/error-logging';
import { testProps } from '@app/utils/testProps';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useCallback, useRef } from 'react';
import { Linking, Platform, TouchableOpacity, View } from 'react-native';
import type { SvgProps } from 'react-native-svg';

type AuthenticatorAppListing = {
  app: AuthenticatorApp;
  /** A brand name, the same in every language. */
  name: string;
  Icon: React.FC<SvgProps>;
  description: (LL: TranslationFunctions) => string;
  appStoreUrl: string;
  playStoreUrl: string;
};

/** Free, trusted apps, in the order the onboarding recommends them. */
const AUTHENTICATOR_APPS: readonly AuthenticatorAppListing[] = [
  {
    app: AuthenticatorApp.GoogleAuthenticator,
    name: 'Google Authenticator',
    Icon: GoogleAuthenticatorIcon,
    description: (LL) => LL.AuthenticatorOnboarding.googleAuthenticatorDescription(),
    appStoreUrl: 'https://apps.apple.com/app/id388497605',
    playStoreUrl:
      'https://play.google.com/store/apps/details?id=com.google.android.apps.authenticator2',
  },
  {
    app: AuthenticatorApp.ProtonAuthenticator,
    name: 'Proton Authenticator',
    Icon: ProtonAuthenticatorIcon,
    description: (LL) => LL.AuthenticatorOnboarding.protonAuthenticatorDescription(),
    appStoreUrl: 'https://apps.apple.com/app/id6741758667',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=proton.android.authenticator',
  },
  {
    app: AuthenticatorApp.TwoFasAuth,
    name: '2FAS Auth',
    Icon: TwoFasAuthIcon,
    description: (LL) => LL.AuthenticatorOnboarding.twoFasAuthDescription(),
    appStoreUrl: 'https://apps.apple.com/app/id1217793794',
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.twofasapp',
  },
];

const SETUP_KEY_ROUTE = 'totpRegistrationInitiate' satisfies keyof RootStackParamList;

/** Read at the tap rather than once, so the store follows the platform it runs on. */
const storeUrlOf = (listing: AuthenticatorAppListing): string =>
  Platform.OS === 'ios' ? listing.appStoreUrl : listing.playStoreUrl;

/**
 * The onboarding's second screen: three apps to get, each opening its store listing,
 * for a user without one. Coming back from the store lands here again, and I have an
 * app moves on to the setup key with an app at hand: back to the one already open
 * beneath, when the setup key screen opened the onboarding, so its key stays the same.
 */
export const AuthenticatorAppsScreen: React.FC = () => {
  const { LL } = useI18nContext();
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList, 'totpRegistrationApps'>>();

  const handleGet = useCallback((listing: AuthenticatorAppListing) => {
    logAuthenticatorAppSelected({ app: listing.app });
    Linking.openURL(storeUrlOf(listing)).catch((err) =>
      reportError('Authenticator app store link', err, { expected: true }),
    );
  }, []);

  /** The screen stays under the setup key, so a tap after a back is the same
   *  registration's, already reported. */
  const isEducationReportedRef = useRef(false);
  const handleHaveAnApp = useCallback(() => {
    if (!isEducationReportedRef.current) {
      isEducationReportedRef.current = true;
      logAuthenticatorEducationCompleted();
    }
    const isSetupKeyBelow = navigation
      .getState()
      .routes.some((route) => route.name === SETUP_KEY_ROUTE);
    if (isSetupKeyBelow) {
      /** Back to the key it opened from, which no longer offers the onboarding just
       *  done. */
      navigation.popTo(SETUP_KEY_ROUTE, { offersOnboarding: false });
      return;
    }
    navigation.navigate(SETUP_KEY_ROUTE);
  }, [navigation]);

  return (
    <StepLayout
      footer={
        <BlinkPrimaryButton
          title={LL.AuthenticatorOnboarding.haveAnApp()}
          onPress={handleHaveAnApp}
          {...testProps('authenticator-apps-have-an-app')}
        />
      }
    >
      <IconHero
        icon="apps"
        iconColor={colors.success}
        title={LL.AuthenticatorOnboarding.appsTitle()}
        subtitle={
          <Text type="p3" style={styles.description}>
            {LL.AuthenticatorOnboarding.appsDescription()}
          </Text>
        }
      />
      <View style={styles.list}>
        {AUTHENTICATOR_APPS.map((listing) => (
          <TouchableOpacity
            key={listing.app}
            style={styles.appRow}
            onPress={() => handleGet(listing)}
            activeOpacity={0.7}
            accessibilityRole="button"
            {...testProps(`authenticator-app-${listing.app}`)}
          >
            <View style={styles.appIcon}>
              <listing.Icon />
            </View>
            <View style={styles.appText}>
              <Text style={styles.appName}>{listing.name}</Text>
              <Text style={styles.appDescription}>{listing.description(LL)}</Text>
            </View>
            <View style={styles.getBadge}>
              <Text style={styles.getLabel}>{LL.AuthenticatorOnboarding.get()}</Text>
            </View>
          </TouchableOpacity>
        ))}
        <Text type="p4" style={styles.storeNote}>
          {LL.AuthenticatorOnboarding.storeNote()}
        </Text>
      </View>
    </StepLayout>
  );
};

const APP_ICON_SIZE = 28;

const useStyles = makeStyles(({ colors }) => ({
  description: {
    color: colors.textSecondary,
    textAlign: 'center',
  },
  list: {
    marginTop: 30,
    marginHorizontal: 20,
    gap: 10,
  },
  appRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingLeft: 14,
    paddingRight: 10,
    borderRadius: radius.default,
    backgroundColor: colors.surfaceInteractive,
  },
  appIcon: {
    width: APP_ICON_SIZE,
    height: APP_ICON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 10,
    borderWidth: 0.21,
    borderColor: colors.textDisabled,
    // oxlint-disable-next-line color-tokens/no-static -- third-party app logos sit on white in both modes
    backgroundColor: colors.staticWhite,
  },
  appText: {
    flex: 1,
  },
  appName: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textOnBackground,
  },
  appDescription: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.textMuted,
  },
  getBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: colors.neutral,
  },
  getLabel: {
    fontSize: 10,
    lineHeight: 13,
    fontFamily: fonts.bold,
    color: colors.accent,
  },
  storeNote: {
    color: colors.textMuted,
  },
}));
