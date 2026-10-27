import { WalletCurrency } from '@app/graphql/generated';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { TwoFactorProtectionRequiredScreen } from '@app/screens/two-factor-enforcement';
import { TwoFactorMethod, TwoFactorTier } from '@app/types/two-factor-enforcement';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../__tests__/screens/helper';

loadLocale('en');
const LL = i18nObject('en');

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

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

const mockUseHardwareBackGuard = jest.fn();
jest.mock('@app/screens/account-migration/hooks/use-hardware-back-guard', () => ({
  useHardwareBackGuard: (onBack?: () => void) => mockUseHardwareBackGuard(onBack),
}));

const mockRegisterDismissal = jest.fn();
const mockEnforcement = {
  unmetTier: TwoFactorTier.Recommended as TwoFactorTier,
  remainingDismissals: 0,
  enforcedCurrency: WalletCurrency.Btc as WalletCurrency,
  missingMethod: TwoFactorMethod.Email as TwoFactorMethod,
  unverifiedEmail: null as string | null,
  registerDismissal: mockRegisterDismissal,
};
jest.mock('@app/custodial/providers/two-factor-enforcement', () => ({
  useTwoFactorEnforcement: () => mockEnforcement,
}));

const mockUseEmailReverification = jest.fn((_options?: { returnTo?: string }) => ({
  promptReverification: jest.fn(),
  spinner: false,
}));
jest.mock('@app/hooks/use-email-reverification', () => ({
  useEmailReverification: (options?: { returnTo?: string }) => mockUseEmailReverification(options),
}));

const mockLogTwoFactorPromptShown = jest.fn();
const mockLogTwoFactorPromptDismissed = jest.fn();
const mockLogTwoFactorSetupStarted = jest.fn();
const mockLogTwoFactorNonCustodialChosen = jest.fn();
jest.mock('@app/utils/analytics', () => ({
  logTwoFactorPromptShown: (...args: unknown[]) => mockLogTwoFactorPromptShown(...args),
  logTwoFactorPromptDismissed: (...args: unknown[]) => mockLogTwoFactorPromptDismissed(...args),
  logTwoFactorSetupStarted: (...args: unknown[]) => mockLogTwoFactorSetupStarted(...args),
  logTwoFactorNonCustodialChosen: (...args: unknown[]) =>
    mockLogTwoFactorNonCustodialChosen(...args),
}));

const renderScreen = async () => {
  const rendered = await render(
    <ContextForScreen>
      <TwoFactorProtectionRequiredScreen />
    </ContextForScreen>,
  );
  await flushEffects();
  return rendered;
};

const rerenderScreen = async (rendered: Awaited<ReturnType<typeof render>>) => {
  await rendered.rerender(
    <ContextForScreen>
      <TwoFactorProtectionRequiredScreen />
    </ContextForScreen>,
  );
  await flushEffects();
};

const atEnforcedTier = (remaining: number) => {
  mockEnforcement.unmetTier = TwoFactorTier.Enforced;
  mockEnforcement.remainingDismissals = remaining;
};

describe('TwoFactorProtectionRequiredScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
    mockEnforcement.unmetTier = TwoFactorTier.Recommended;
    mockEnforcement.remainingDismissals = 0;
    mockEnforcement.enforcedCurrency = WalletCurrency.Btc;
    mockEnforcement.missingMethod = TwoFactorMethod.Email;
    mockEnforcement.unverifiedEmail = null;
  });

  describe('at the recommended tier', () => {
    it('stands the setup in, with no close control and no other way out', async () => {
      await renderScreen();

      expect(screen.getByTestId('icon-lock-closed')).toBeTruthy();
      expect(screen.getByText(LL.TwoFactorEnforcement.setupTitle())).toBeTruthy();
      expect(screen.getByText(LL.TwoFactorEnforcement.setupDescription())).toBeTruthy();
      expect(screen.queryByTestId('two-factor-protection-close')).toBeNull();
      expect(screen.queryByTestId('two-factor-protection-move')).toBeNull();
      expect(screen.queryByText(LL.AccountMigration.moveToNonCustodial())).toBeNull();
      expect(mockUseHardwareBackGuard).toHaveBeenLastCalledWith(undefined);
    });

    it('offers the authenticator first and the missing factor second', async () => {
      await renderScreen();

      expect(primaryButton().props.title).toBe(LL.TwoFactorEnforcement.setAuthenticator());
      expect(secondaryButton().props.title).toBe(LL.TwoFactorEnforcement.addEmail());
    });

    it("starts the missing factor's flow under the recommended tier, returning to the home", async () => {
      await renderScreen();

      await fireEvent.press(screen.getByText(LL.TwoFactorEnforcement.addEmail()));

      expect(mockNavigate).toHaveBeenCalledWith('emailRegistrationInitiate', {
        returnTo: 'Primary',
      });
      expect(mockUseEmailReverification).toHaveBeenLastCalledWith({
        returnTo: 'Primary',
      });
      expect(mockLogTwoFactorSetupStarted).toHaveBeenCalledWith({
        tier: TwoFactorTier.Recommended,
        method: TwoFactorMethod.Email,
      });
    });

    it('logs the prompt as shown once for the mount, not again on a re-render', async () => {
      const rendered = await renderScreen();

      await rerenderScreen(rendered);

      expect(mockLogTwoFactorPromptShown).toHaveBeenCalledTimes(1);
      expect(mockLogTwoFactorPromptShown).toHaveBeenCalledWith({
        tier: TwoFactorTier.Recommended,
        prompt: 'protection_required_screen',
      });
    });
  });

  describe('at the enforced tier', () => {
    it('names the sats threshold with a warning hero and offers an X while dismissals remain', async () => {
      atEnforcedTier(3);
      await renderScreen();

      expect(screen.getByTestId('icon-warning')).toBeTruthy();
      expect(screen.queryByTestId('icon-dollar')).toBeNull();
      expect(
        screen.getByText(LL.TwoFactorEnforcement.highBalanceTitle({ amount: '5,000,000 SAT' })),
      ).toBeTruthy();
      expect(screen.getByText(LL.TwoFactorEnforcement.protectionRequiredBody())).toBeTruthy();
      expect(screen.getByTestId('two-factor-protection-close')).toBeTruthy();
      expect(mockUseHardwareBackGuard).toHaveBeenLastCalledWith(expect.any(Function));
    });

    it('names the dollar threshold with a dollar hero, sign first and without cents, when only the dollar wallet crossed', async () => {
      atEnforcedTier(3);
      mockEnforcement.enforcedCurrency = WalletCurrency.Usd;
      await renderScreen();

      expect(screen.getByTestId('icon-dollar')).toBeTruthy();
      expect(screen.queryByTestId('icon-warning')).toBeNull();
      expect(
        screen.getByText(LL.TwoFactorEnforcement.highBalanceTitle({ amount: '$5,000' })),
      ).toBeTruthy();
    });

    /** The dismissal is what takes the session start and lets the home in. */
    it('charges the X to the enforced tier and logs it', async () => {
      atEnforcedTier(1);
      await renderScreen();

      await fireEvent.press(screen.getByTestId('two-factor-protection-close'));

      expect(mockLogTwoFactorPromptDismissed).toHaveBeenCalledWith({
        tier: TwoFactorTier.Enforced,
        prompt: 'protection_required_screen',
      });
      expect(mockRegisterDismissal).toHaveBeenCalledWith(TwoFactorTier.Enforced);
    });

    it('treats the hardware back as the X while dismissals remain', async () => {
      atEnforcedTier(2);
      await renderScreen();

      const onBack = mockUseHardwareBackGuard.mock.calls.at(-1)?.[0];
      onBack();

      expect(mockRegisterDismissal).toHaveBeenCalledWith(TwoFactorTier.Enforced);
    });

    it('blocks once the dismissals are spent', async () => {
      atEnforcedTier(0);
      await renderScreen();

      expect(screen.queryByTestId('two-factor-protection-close')).toBeNull();
      expect(mockUseHardwareBackGuard).toHaveBeenLastCalledWith(undefined);
    });

    it('opens the authenticator setup and logs it, with no dismissal to take the session start', async () => {
      atEnforcedTier(0);
      await renderScreen();

      await fireEvent.press(screen.getByTestId('two-factor-protection-authenticator'));

      expect(mockLogTwoFactorSetupStarted).toHaveBeenCalledWith({
        tier: TwoFactorTier.Enforced,
        method: TwoFactorMethod.Authenticator,
      });
      expect(mockNavigate).toHaveBeenCalledWith('totpRegistrationInitiate', {
        returnTo: 'Primary',
      });
      expect(mockRegisterDismissal).not.toHaveBeenCalled();
    });

    it('opens the standard migration from Move to non-custodial and logs the choice', async () => {
      atEnforcedTier(0);
      await renderScreen();

      await fireEvent.press(screen.getByTestId('two-factor-protection-move'));

      expect(mockLogTwoFactorNonCustodialChosen).toHaveBeenCalledWith({
        tier: TwoFactorTier.Enforced,
      });
      expect(mockNavigate).toHaveBeenCalledWith('accountMigrationEntry');
      expect(mockRegisterDismissal).not.toHaveBeenCalled();
    });
  });
});
