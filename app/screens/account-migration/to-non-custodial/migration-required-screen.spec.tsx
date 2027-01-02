import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import {
  type MigrationMode,
  MigrationRequiredScreen,
} from '@app/screens/account-migration/to-non-custodial/migration-required-screen';
import { type WindDown, WindDownReason, WindDownStatus } from '@app/types/wind-down';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';
import { walletOverviewQueryResult } from '../../../../__tests__/screens/account-migration/helpers';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

loadLocale('en');
const LL = i18nObject('en');

const KEEP_RECEIVING_ROUTE = 'accountMigrationKeepReceiving';
const DOLLAR_BALANCE_ALERT_ROUTE = 'accountMigrationDollarBalanceAlert';
const CONTACT_EMAIL = 'support@blink.sv';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockUseWalletOverviewScreenQuery = jest.fn();
const mockUseAddressScreenQuery = jest.fn();
const mockUseGetUsernamesQuery = jest.fn();

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack }),
}));

jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useWalletOverviewScreenQuery: () => mockUseWalletOverviewScreenQuery(),
  useAddressScreenQuery: () => mockUseAddressScreenQuery(),
  useGetUsernamesQuery: () => mockUseGetUsernamesQuery(),
}));

jest.mock('@app/config/feature-flags-context', () => ({
  ...jest.requireActual('@app/config/feature-flags-context'),
  useRemoteConfig: () => ({ supportEmailAddress: 'support@blink.sv' }),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  ...jest.requireActual('@app/graphql/is-authed-context'),
  useIsAuthed: () => true,
}));

let mockWindDown: WindDown | null = null;

jest.mock('@app/screens/account-migration/hooks/use-custodial-wind-down', () => ({
  ...jest.requireActual('@app/screens/account-migration/hooks/use-custodial-wind-down'),
  useCustodialWindDown: () => mockWindDown,
}));

const windDownFor = (reason: WindDownReason): WindDown => ({
  status: WindDownStatus.PreCutoff,
  reason,
  receiveDisabledAt: 0,
  finalDeadline: 0,
  gateArmsAt: 0,
  timezone: 'Europe/Paris',
});

const REGION_OR_REGULATORY = /region|regulatory/i;

const mockGoToNextStep = jest.fn();
let mockNextStepLoading = false;

jest.mock('@app/screens/account-migration/hooks', () => ({
  ...jest.requireActual('@app/screens/account-migration/hooks'),
  useMigrationNextStep: () => ({
    goToNextStep: mockGoToNextStep,
    replaceToCheckpoint: jest.fn(),
    loading: mockNextStepLoading,
  }),
}));

let mockConvertReady = true;
const mockConvert = (moneyAmount: { amount: number; currency: string }) => moneyAmount;

jest.mock('@app/hooks/use-display-currency', () => ({
  useDisplayCurrency: () => ({
    formatMoneyAmount: ({ moneyAmount }: { moneyAmount: { amount: number; currency: string } }) =>
      `${moneyAmount.currency} ${moneyAmount.amount}`,
    formatDisplayAndWalletAmount: ({
      walletAmount,
    }: {
      walletAmount: { amount: number; currency: string };
    }) => `${walletAmount.currency} ${walletAmount.amount} (display)`,
  }),
}));

jest.mock('@app/hooks/use-price-conversion', () => ({
  usePriceConversion: () => ({
    convertMoneyAmount: mockConvertReady ? mockConvert : undefined,
  }),
}));

const renderScreen = async (mode: MigrationMode, onClose?: () => void) =>
  render(
    <ContextForScreen>
      <MigrationRequiredScreen mode={mode} onClose={onClose} />
    </ContextForScreen>,
  );

describe('MigrationRequiredScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    loadLocale('en');
    mockConvertReady = true;
    mockNextStepLoading = false;
    mockWindDown = null;
    mockUseWalletOverviewScreenQuery.mockReturnValue(
      walletOverviewQueryResult({ btcBalance: 1000, usdBalance: 2500 }),
    );
    mockUseAddressScreenQuery.mockReturnValue({ data: undefined });
    mockUseGetUsernamesQuery.mockReturnValue({ data: { me: { phone: '+14155550100' } } });
    jest.spyOn(Linking, 'openURL').mockImplementation(() => Promise.resolve());
  });

  describe('voluntary mode', () => {
    it('renders the upgrade hero, voluntary copy and a close button', async () => {
      await renderScreen('voluntary');
      await flushEffects();

      expect(screen.getByTestId('icon-upgrade')).toBeTruthy();
      expect(screen.getByText(LL.AccountMigration.migrationRequiredTitle())).toBeTruthy();
      expect(screen.getByText(LL.AccountMigration.migrationRequiredBody())).toBeTruthy();
      expect(screen.getByTestId('migration-close')).toBeTruthy();
    });

    it('does not show balances', async () => {
      await renderScreen('voluntary');
      await flushEffects();

      expect(screen.queryByText(LL.AccountMigration.bitcoinBalance())).toBeNull();
      expect(screen.queryByText(LL.AccountMigration.dollarBalance())).toBeNull();
    });
  });

  describe('forced pre-deadline mode', () => {
    it('renders the upgrade hero, regulatory copy and a close button', async () => {
      await renderScreen('forcedPreDeadline');
      await flushEffects();

      expect(screen.getByTestId('icon-upgrade')).toBeTruthy();
      expect(screen.getByText(LL.AccountMigration.migrationRequiredForcedBody())).toBeTruthy();
      expect(screen.getByTestId('migration-close')).toBeTruthy();
    });

    it('gives a Level 0 account the trial intro, with no region or regulatory wording', async () => {
      mockWindDown = windDownFor(WindDownReason.LevelZero);
      await renderScreen('forcedPreDeadline');
      await flushEffects();

      expect(
        screen.getByText(
          'Blink is closing trial accounts. Move your balance to a non-custodial account. It only takes a few taps.',
        ),
      ).toBeTruthy();
      expect(screen.queryByText(REGION_OR_REGULATORY)).toBeNull();
    });

    it('keeps the regulatory copy when the server reports REGION', async () => {
      mockWindDown = windDownFor(WindDownReason.Region);
      await renderScreen('forcedPreDeadline');
      await flushEffects();

      expect(screen.getByText(LL.AccountMigration.migrationRequiredForcedBody())).toBeTruthy();
    });
  });

  describe('gate mode', () => {
    it('keeps the region gate copy for a region wind-down', async () => {
      mockWindDown = windDownFor(WindDownReason.Region);
      await renderScreen('gate');
      await flushEffects();

      expect(screen.getByText(/we cannot provide custodial accounts in your region/)).toBeTruthy();
    });

    it('gives a Level 0 account the trial gate copy, with no region or regulatory wording', async () => {
      mockWindDown = windDownFor(WindDownReason.LevelZero);
      await renderScreen('gate');
      await flushEffects();

      expect(
        screen.getByText(
          /^Trial accounts are now closed\. Your balance is safe\. Move it to a non-custodial account by following the next steps, free and with no time limit, or contact us at/,
        ),
      ).toBeTruthy();
      expect(screen.getByText(CONTACT_EMAIL)).toBeTruthy();
      expect(screen.queryByText(REGION_OR_REGULATORY)).toBeNull();
    });

    it('renders the warning hero, gate title, balances and no close button', async () => {
      await renderScreen('gate');
      await flushEffects();

      expect(screen.getByTestId('icon-warning')).toBeTruthy();
      expect(screen.getByText(LL.AccountMigration.migrationGateTitle())).toBeTruthy();
      expect(screen.getByText('BTC 1000 (display)')).toBeTruthy();
      expect(screen.getByText('USD 2500')).toBeTruthy();
      expect(screen.queryByTestId('migration-close')).toBeNull();
    });

    it('opens the support email when the address link is pressed', async () => {
      await renderScreen('gate');
      await flushEffects();

      await fireEvent.press(screen.getByText(CONTACT_EMAIL));

      await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith(`mailto:${CONTACT_EMAIL}`));
    });

    it('hides the balance rows when wallet data is unavailable', async () => {
      mockUseWalletOverviewScreenQuery.mockReturnValue({ data: undefined });
      await renderScreen('gate');
      await flushEffects();

      expect(screen.queryByText('BTC 0 (display)')).toBeNull();
      expect(screen.queryByText('USD 0')).toBeNull();
    });

    it('hides the balance rows while the wallet query loads', async () => {
      mockUseWalletOverviewScreenQuery.mockReturnValue({ data: undefined, loading: true });
      await renderScreen('gate');
      await flushEffects();

      expect(screen.queryByText('Bitcoin balance')).toBeNull();
      expect(screen.queryByText('Dollar balance')).toBeNull();
    });

    it('shows the plain bitcoin balance when price conversion is unavailable', async () => {
      mockConvertReady = false;
      await renderScreen('gate');
      await flushEffects();

      expect(screen.getByText('BTC 1000')).toBeTruthy();
    });
  });

  describe('closing', () => {
    it('calls onClose when provided (forced blocker)', async () => {
      const onClose = jest.fn();
      await renderScreen('forcedPreDeadline', onClose);
      await flushEffects();

      await fireEvent.press(screen.getByTestId('migration-close'));

      expect(onClose).toHaveBeenCalledTimes(1);
      expect(mockGoBack).not.toHaveBeenCalled();
    });

    it('navigates back when no onClose is provided (voluntary route)', async () => {
      await renderScreen('voluntary');
      await flushEffects();

      await fireEvent.press(screen.getByTestId('migration-close'));

      expect(mockGoBack).toHaveBeenCalledTimes(1);
    });
  });

  describe('continue', () => {
    it("hands off to the flow's next step when there is no lightning address", async () => {
      await renderScreen('voluntary');
      await flushEffects();

      await fireEvent.press(screen.getByText(LL.common.continue()));

      expect(mockGoToNextStep).toHaveBeenCalledTimes(1);
      expect(mockNavigate).not.toHaveBeenCalledWith(KEEP_RECEIVING_ROUTE);
    });

    it('routes through the keep-receiving screen when the user has a lightning address', async () => {
      mockUseAddressScreenQuery.mockReturnValue({
        data: { me: { username: 'satoshin21' } },
      });
      await renderScreen('voluntary');
      await flushEffects();

      await fireEvent.press(screen.getByText(LL.common.continue()));

      expect(mockNavigate).toHaveBeenCalledWith(KEEP_RECEIVING_ROUTE);
      expect(mockGoToNextStep).not.toHaveBeenCalled();
    });

    it('routes through keep-receiving when the address query errored (cannot rule one out)', async () => {
      mockUseAddressScreenQuery.mockReturnValue({
        data: undefined,
        loading: false,
        error: new Error('offline'),
      });
      await renderScreen('voluntary');
      await flushEffects();

      await fireEvent.press(screen.getByText(LL.common.continue()));

      expect(mockNavigate).toHaveBeenCalledWith(KEEP_RECEIVING_ROUTE);
      expect(mockGoToNextStep).not.toHaveBeenCalled();
    });

    it('shows the Dollar balance notice first for a Salvadoran phone number', async () => {
      mockUseGetUsernamesQuery.mockReturnValue({
        data: { me: { phone: '+50378662557' } },
      });
      mockUseAddressScreenQuery.mockReturnValue({
        data: { me: { username: 'satoshin21' } },
      });
      await renderScreen('voluntary');
      await flushEffects();

      await fireEvent.press(screen.getByText(LL.common.continue()));

      expect(mockNavigate).toHaveBeenCalledWith(DOLLAR_BALANCE_ALERT_ROUTE);
      expect(mockNavigate).not.toHaveBeenCalledWith(KEEP_RECEIVING_ROUTE);
      expect(mockGoToNextStep).not.toHaveBeenCalled();
    });

    it('shows the Dollar balance notice when the phone lookup errored (cannot rule +503 out)', async () => {
      mockUseGetUsernamesQuery.mockReturnValue({
        data: undefined,
        loading: false,
        error: new Error('offline'),
      });
      await renderScreen('voluntary');
      await flushEffects();

      await fireEvent.press(screen.getByText(LL.common.continue()));

      expect(mockNavigate).toHaveBeenCalledWith(DOLLAR_BALANCE_ALERT_ROUTE);
      expect(mockGoToNextStep).not.toHaveBeenCalled();
    });

    it('skips the Dollar balance notice for an account with no phone number', async () => {
      mockUseGetUsernamesQuery.mockReturnValue({ data: { me: { phone: null } } });
      await renderScreen('voluntary');
      await flushEffects();

      await fireEvent.press(screen.getByText(LL.common.continue()));

      expect(mockNavigate).not.toHaveBeenCalledWith(DOLLAR_BALANCE_ALERT_ROUTE);
      expect(mockGoToNextStep).toHaveBeenCalledTimes(1);
    });

    it("holds the CTA until the phone query settles, so a fast tap can't skip the notice", async () => {
      mockUseGetUsernamesQuery.mockReturnValue({ data: undefined, loading: true });
      await renderScreen('voluntary');
      await flushEffects();

      expect(screen.getByTestId('migration-required-cta').props.accessibilityState?.busy).toBe(
        true,
      );
    });

    it('marks the CTA as loading while the next-step checks load', async () => {
      mockNextStepLoading = true;
      await renderScreen('voluntary');
      await flushEffects();

      expect(screen.getByTestId('migration-required-cta').props.accessibilityState?.busy).toBe(
        true,
      );
    });

    it("holds the CTA until the lightning-address query settles, so a fast tap can't misroute", async () => {
      mockUseAddressScreenQuery.mockReturnValue({ data: undefined, loading: true });
      await renderScreen('voluntary');
      await flushEffects();

      expect(screen.getByTestId('migration-required-cta').props.accessibilityState?.busy).toBe(
        true,
      );
    });
  });
});
