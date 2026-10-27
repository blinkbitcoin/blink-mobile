import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { TwoFactorSetupScreen } from '@app/screens/two-factor-enforcement';
import {
  TwoFactorMethod,
  TwoFactorPrompt,
  type TwoFactorPromptOrigin,
  TwoFactorReminderReason,
  TwoFactorTier,
} from '@app/types/two-factor-enforcement';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../__tests__/screens/helper';

loadLocale('en');
const LL = i18nObject('en');

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
let mockIsFocused = true;
let mockRouteParams: TwoFactorPromptOrigin | undefined;

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
  }),
  useIsFocused: () => mockIsFocused,
  useRoute: () => ({ params: mockRouteParams }),
}));

const mockUseHardwareBackGuard = jest.fn();
jest.mock('@app/screens/account-migration/hooks/use-hardware-back-guard', () => ({
  useHardwareBackGuard: (onBack?: () => void) => mockUseHardwareBackGuard(onBack),
}));

/** The handler the screen last gave the hardware back. */
const pressHardwareBack = () => {
  const onBack = mockUseHardwareBackGuard.mock.calls.at(-1)?.[0];
  onBack();
};

const mockRegisterDismissal = jest.fn();
const mockEnforcement = {
  unmetTier: TwoFactorTier.Suggested as TwoFactorTier,
  hasAuthenticator: false,
  isCustodyExitOffered: true,
  markPromptShown: jest.fn(),
  dismissNudgeCard: jest.fn(),
  registerDismissal: mockRegisterDismissal,
};
jest.mock('@app/custodial/providers/two-factor-enforcement', () => ({
  useTwoFactorEnforcement: () => mockEnforcement,
}));

const mockLogTwoFactorSetupStarted = jest.fn();
jest.mock('@app/utils/analytics', () => ({
  logTwoFactorSetupStarted: (...args: unknown[]) => mockLogTwoFactorSetupStarted(...args),
}));

const BANNER_ORIGIN: TwoFactorPromptOrigin = { prompt: TwoFactorPrompt.SettingsBanner };
const BULLETIN_ORIGIN: TwoFactorPromptOrigin = {
  prompt: TwoFactorPrompt.ReminderBulletin,
  reason: TwoFactorReminderReason.NewAllTimeHigh,
};

const renderScreen = async () => {
  const rendered = await render(
    <ContextForScreen>
      <TwoFactorSetupScreen />
    </ContextForScreen>,
  );
  await flushEffects();
  return rendered;
};

const rerenderScreen = async (rendered: Awaited<ReturnType<typeof render>>) => {
  await rendered.rerender(
    <ContextForScreen>
      <TwoFactorSetupScreen />
    </ContextForScreen>,
  );
  await flushEffects();
};

/** Test Renderer exposes host elements only, so each real button renders inside a probe
 *  that records the props it was last given. */
type ButtonProps = { title?: string; loading?: boolean; disabled?: boolean };
const mockPrimaryButtonProps = jest.fn();
jest.mock('@app/components/atomic/blink-primary-button', () => {
  const actual = jest.requireActual('@app/components/atomic/blink-primary-button');
  const { createElement } = jest.requireActual('react');
  return {
    ...actual,
    BlinkPrimaryButton: (props: Record<string, unknown>) => {
      mockPrimaryButtonProps(props);
      return createElement(actual.BlinkPrimaryButton, props);
    },
  };
});
const mockSecondaryButtonProps = jest.fn();
jest.mock('@app/components/atomic/blink-secondary-button', () => {
  const actual = jest.requireActual('@app/components/atomic/blink-secondary-button');
  const { createElement } = jest.requireActual('react');
  return {
    ...actual,
    BlinkSecondaryButton: (props: Record<string, unknown>) => {
      mockSecondaryButtonProps(props);
      return createElement(actual.BlinkSecondaryButton, props);
    },
  };
});
const primaryButton = (): { props: ButtonProps } => ({
  props: mockPrimaryButtonProps.mock.lastCall?.[0],
});
const secondaryButton = (): { props: ButtonProps } => ({
  props: mockSecondaryButtonProps.mock.lastCall?.[0],
});

describe('TwoFactorSetupScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
    mockIsFocused = true;
    mockRouteParams = BULLETIN_ORIGIN;
    mockEnforcement.isCustodyExitOffered = true;
    mockEnforcement.unmetTier = TwoFactorTier.Suggested;
    mockEnforcement.hasAuthenticator = false;
  });

  it('renders the lock hero with the setup copy', async () => {
    await renderScreen();

    expect(screen.getByTestId('icon-lock-closed')).toBeTruthy();
    expect(screen.getByText(LL.TwoFactorEnforcement.setupTitle())).toBeTruthy();
    expect(screen.getByText(LL.TwoFactorEnforcement.setupDescription())).toBeTruthy();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  /** An email or a phone added to the one the account logs in with protects nothing:
   *  the setup offers the authenticator, or leaving custody, and nothing else. */
  it('offers the authenticator first and leaving custody second, and nothing else', async () => {
    await renderScreen();

    expect(primaryButton().props.title).toBe(LL.TwoFactorEnforcement.setAuthenticator());
    expect(secondaryButton().props.title).toBe(LL.AccountMigration.moveToNonCustodial());
  });

  /** With the self-custodial stack switched off there is nothing to move toward. */
  it('offers the authenticator alone while leaving custody is not on offer', async () => {
    mockEnforcement.isCustodyExitOffered = false;
    await renderScreen();

    expect(primaryButton().props.title).toBe(LL.TwoFactorEnforcement.setAuthenticator());
    expect(screen.queryByText(LL.AccountMigration.moveToNonCustodial())).toBeNull();
  });

  it('tells the authenticator flow to return here, under the tier it was opened for', async () => {
    mockEnforcement.unmetTier = TwoFactorTier.Recommended;
    await renderScreen();

    await fireEvent.press(screen.getByText(LL.TwoFactorEnforcement.setAuthenticator()));

    expect(mockNavigate).toHaveBeenCalledWith('totpRegistrationInitiate', {
      returnTo: 'twoFactorSetup',
      prompt: TwoFactorPrompt.ReminderBulletin,
    });
    expect(mockLogTwoFactorSetupStarted).toHaveBeenCalledWith({
      tier: TwoFactorTier.Recommended,
      method: TwoFactorMethod.Authenticator,
    });
  });

  /** Leaving custody goes through the screen that explains what it means; that screen
   *  reports the choice, so nothing is reported here. The setup stays under it, which
   *  that screen is told, so backing out of it lands back here with no dismissal. */
  it('opens the screen that explains leaving custody over the setup, reporting nothing itself', async () => {
    await renderScreen();

    await fireEvent.press(screen.getByText(LL.AccountMigration.moveToNonCustodial()));

    expect(mockNavigate).toHaveBeenCalledWith('twoFactorNonCustodial', {
      isOpenedFromSetupScreen: true,
    });
    expect(mockLogTwoFactorSetupStarted).not.toHaveBeenCalled();
    expect(mockRegisterDismissal).not.toHaveBeenCalled();
  });

  it('keeps reporting the tier it was opened for once the balance moves', async () => {
    mockEnforcement.unmetTier = TwoFactorTier.Recommended;
    const rendered = await renderScreen();

    mockEnforcement.unmetTier = TwoFactorTier.Enforced;
    await rerenderScreen(rendered);
    pressHardwareBack();

    expect(mockRegisterDismissal).toHaveBeenCalledWith(TwoFactorTier.Recommended, BULLETIN_ORIGIN);
  });

  /** Drawn in the screen, on the same margin as every other two-factor screen, rather
   *  than by the native header. */
  it('draws a close control that charges the exit to the tier it opened for', async () => {
    mockEnforcement.unmetTier = TwoFactorTier.Recommended;
    await renderScreen();

    await fireEvent.press(screen.getByTestId('two-factor-setup-close'));

    expect(mockRegisterDismissal).toHaveBeenCalledWith(TwoFactorTier.Recommended, BULLETIN_ORIGIN);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('treats the hardware back as the close control', async () => {
    mockEnforcement.unmetTier = TwoFactorTier.Recommended;
    await renderScreen();

    pressHardwareBack();

    expect(mockRegisterDismissal).toHaveBeenCalledWith(TwoFactorTier.Recommended, BULLETIN_ORIGIN);
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  /** Leaving the setup unfinished is the dismissal of the prompt that opened it, which
   *  the enforcement reports once it counts it, and which it ignores for the Settings
   *  banner, a prompt with no dismissal. */
  it('hands an exit to the enforcement with the prompt that opened it', async () => {
    mockEnforcement.unmetTier = TwoFactorTier.Recommended;
    mockRouteParams = BANNER_ORIGIN;
    await renderScreen();

    pressHardwareBack();

    expect(mockRegisterDismissal).toHaveBeenCalledWith(TwoFactorTier.Recommended, BANNER_ORIGIN);
  });

  it('tells the authenticator flow which prompt led to it', async () => {
    mockRouteParams = BANNER_ORIGIN;
    await renderScreen();

    await fireEvent.press(screen.getByText(LL.TwoFactorEnforcement.setAuthenticator()));

    expect(mockNavigate).toHaveBeenCalledWith('totpRegistrationInitiate', {
      returnTo: 'twoFactorSetup',
      prompt: TwoFactorPrompt.SettingsBanner,
    });
  });

  /** The authenticator flow's return to this route replaces its params. */
  it('keeps the prompt that opened it once its params are replaced', async () => {
    mockEnforcement.unmetTier = TwoFactorTier.Recommended;
    mockRouteParams = BULLETIN_ORIGIN;
    const rendered = await renderScreen();

    mockRouteParams = undefined;
    await rerenderScreen(rendered);
    pressHardwareBack();

    expect(mockRegisterDismissal).toHaveBeenCalledWith(TwoFactorTier.Recommended, BULLETIN_ORIGIN);
  });

  it('steps aside once the account holds an authenticator', async () => {
    const rendered = await renderScreen();

    mockEnforcement.hasAuthenticator = true;
    await rerenderScreen(rendered);

    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockRegisterDismissal).not.toHaveBeenCalled();
  });

  it('stays put while another screen is on top, even with an authenticator', async () => {
    mockIsFocused = false;
    mockEnforcement.hasAuthenticator = true;

    await renderScreen();

    expect(mockGoBack).not.toHaveBeenCalled();
  });
});
