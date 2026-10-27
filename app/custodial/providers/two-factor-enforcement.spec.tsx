import {
  TwoFactorEnforcementProvider,
  useTwoFactorEnforcement,
} from '@app/custodial/providers/two-factor-enforcement';
import { TwoFactorMethod, TwoFactorTier } from '@app/types/two-factor-enforcement';
import { AccountType } from '@app/types/wallet';
import { act, renderHook } from '@testing-library/react-native';
import type React from 'react';

const mockUseSettingsScreenQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useSettingsScreenQuery: (...args: unknown[]) => mockUseSettingsScreenQuery(...args),
}));

let mockIsAuthed = true;
jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockIsAuthed,
}));

let mockAccountType: AccountType = AccountType.Custodial;
jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: { type: mockAccountType } }),
}));

let mockEnforcementEnabled = true;
jest.mock('@app/config/feature-flags-context', () => ({
  useRemoteConfig: () => ({
    custodialTwoFactorEnforcementEnabled: mockEnforcementEnabled,
  }),
}));

let mockIsAtLeastLevelOne = true;
jest.mock('@app/graphql/level-context', () => ({
  useLevel: () => ({ isAtLeastLevelOne: mockIsAtLeastLevelOne }),
}));

const mockLogTwoFactorPromptShown = jest.fn();
const mockLogTwoFactorPromptDismissed = jest.fn();
jest.mock('@app/utils/analytics', () => ({
  logTwoFactorPromptShown: (...args: unknown[]) => mockLogTwoFactorPromptShown(...args),
  logTwoFactorPromptDismissed: (...args: unknown[]) => mockLogTwoFactorPromptDismissed(...args),
}));

const mockGetItem = jest.fn();
const mockSetItem = jest.fn();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: (...args: string[]) => mockGetItem(...args),
  setItem: (...args: string[]) => mockSetItem(...args),
}));

const mockReportError = jest.fn();
jest.mock('@app/utils/error-logging', () => ({
  reportError: (...args: unknown[]) => mockReportError(...args),
}));

const ACCOUNT_ID = 'custodial-account-1';
const PHONE = '+10000000000';
const EMAIL = 'someone@example.com';
const storageKeyFor = (accountId: string) => `twoFactorEnforcement:${accountId}`;

const walletsWith = (sats: number, usdCents: number) => [
  { id: 'btc-wallet', walletCurrency: 'BTC', balance: sats },
  { id: 'usd-wallet', walletCurrency: 'USD', balance: usdCents },
];

type MeEmail = { address: string | null; verified: boolean | null };

const verifiedEmail: MeEmail = { address: EMAIL, verified: true };
const unverifiedEmail: MeEmail = { address: EMAIL, verified: false };

type MeOverrides = {
  accountId?: string;
  phone?: string | null;
  email?: MeEmail | null;
  totpEnabled?: boolean;
  sats?: number;
  usdCents?: number;
};

const setAccount = ({
  accountId = ACCOUNT_ID,
  phone = null,
  email = null,
  totpEnabled = false,
  sats = 0,
  usdCents = 0,
}: MeOverrides = {}) => {
  mockUseSettingsScreenQuery.mockReturnValue({
    data: {
      me: {
        id: 'user-1',
        phone,
        email,
        totpEnabled,
        defaultAccount: { id: accountId, wallets: walletsWith(sats, usdCents) },
      },
    },
  });
};

const storeRecord = (record: { highestTier: TwoFactorTier; nudgeCardDismissed: boolean }) =>
  mockGetItem.mockResolvedValue(JSON.stringify(record));

const wrapper: React.FC<React.PropsWithChildren> = ({ children }) => (
  <TwoFactorEnforcementProvider>{children}</TwoFactorEnforcementProvider>
);

const renderEnforcement = async () => {
  const rendered = await renderHook(() => useTwoFactorEnforcement(), { wrapper });
  await act(async () => {});
  return rendered;
};

describe('TwoFactorEnforcementProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockEnforcementEnabled = true;
    mockIsAuthed = true;
    mockIsAtLeastLevelOne = true;
    mockAccountType = AccountType.Custodial;
    mockGetItem.mockResolvedValue(null);
    mockSetItem.mockResolvedValue(undefined);
    setAccount({ sats: 50_000 });
  });

  describe('gating', () => {
    it('is inert without a provider', async () => {
      const { result } = await renderHook(() => useTwoFactorEnforcement());

      expect(result.current.tier).toBe(TwoFactorTier.None);
      expect(result.current.shouldShowNudgeCard).toBe(false);
      expect(result.current.shouldShowSettingsBanner).toBe(false);
      await act(() => result.current.dismissNudgeCard());
      await act(() => result.current.markPromptShown('home_card'));
      expect(mockSetItem).not.toHaveBeenCalled();
      expect(mockLogTwoFactorPromptShown).not.toHaveBeenCalled();
      expect(mockLogTwoFactorPromptDismissed).not.toHaveBeenCalled();
    });

    it('shows nothing while the flag is off', async () => {
      mockEnforcementEnabled = false;

      const { result } = await renderEnforcement();

      expect(mockUseSettingsScreenQuery).toHaveBeenCalledWith(
        expect.objectContaining({ skip: true }),
      );
      expect(result.current.shouldShowNudgeCard).toBe(false);
      expect(result.current.shouldShowSettingsBanner).toBe(false);
    });

    /** A trial account adds no factor: the settings offer it no login methods, and it
     *  upgrades through the phone login instead. */
    it('shows nothing for a trial account, and does not read it', async () => {
      mockIsAtLeastLevelOne = false;

      const { result } = await renderEnforcement();

      expect(mockUseSettingsScreenQuery).toHaveBeenCalledWith(
        expect.objectContaining({ skip: true }),
      );
      expect(mockGetItem).not.toHaveBeenCalled();
      expect(result.current.tier).toBe(TwoFactorTier.None);
      expect(result.current.shouldShowNudgeCard).toBe(false);
      expect(result.current.shouldShowSettingsBanner).toBe(false);
    });

    it("shows nothing until the account's record has loaded", async () => {
      mockGetItem.mockReturnValue(new Promise(() => {}));

      const { result } = await renderHook(() => useTwoFactorEnforcement(), { wrapper });

      expect(result.current.shouldShowNudgeCard).toBe(false);
      expect(result.current.shouldShowSettingsBanner).toBe(false);
    });

    it('keeps the account unloaded and writes nothing when its record cannot be read', async () => {
      mockGetItem.mockRejectedValue(new Error('storage unavailable'));
      setAccount({ sats: 50_000 });

      const { result } = await renderEnforcement();

      expect(mockReportError).toHaveBeenCalledWith(
        'Two-factor enforcement read',
        expect.any(Error),
      );
      expect(result.current.shouldShowNudgeCard).toBe(false);
      expect(result.current.shouldShowSettingsBanner).toBe(false);
      expect(mockSetItem).not.toHaveBeenCalled();

      await act(() => result.current.dismissNudgeCard());

      expect(mockSetItem).not.toHaveBeenCalled();
    });

    /** Content the store hands over but that no longer parses is unusable: storage reads
     *  it as absent, so the account starts afresh and the record written then replaces
     *  it, instead of the key staying unreadable for good. */
    it('reads content it cannot parse as no record, which the next write replaces', async () => {
      mockGetItem.mockResolvedValue('{not json');
      setAccount({ sats: 50_000 });

      const { result } = await renderEnforcement();

      expect(mockReportError).not.toHaveBeenCalled();
      expect(result.current.shouldShowNudgeCard).toBe(true);
      expect(mockSetItem).toHaveBeenCalled();
    });

    it('ignores a self-custodial account even when the query still answers', async () => {
      mockAccountType = AccountType.SelfCustodial;

      const { result } = await renderEnforcement();

      expect(mockUseSettingsScreenQuery).toHaveBeenCalledWith(
        expect.objectContaining({ skip: true }),
      );
      expect(result.current.tier).toBe(TwoFactorTier.None);
      expect(result.current.shouldShowNudgeCard).toBe(false);
      expect(result.current.shouldShowSettingsBanner).toBe(false);
      expect(mockGetItem).not.toHaveBeenCalled();
    });

    it('ignores a logged-out session even when the query still answers', async () => {
      mockIsAuthed = false;

      const { result } = await renderEnforcement();

      expect(mockUseSettingsScreenQuery).toHaveBeenCalledWith(
        expect.objectContaining({ skip: true }),
      );
      expect(result.current.shouldShowNudgeCard).toBe(false);
      expect(mockGetItem).not.toHaveBeenCalled();
    });

    it('shows nothing without an account', async () => {
      mockUseSettingsScreenQuery.mockReturnValue({ data: undefined });

      const { result } = await renderEnforcement();

      expect(result.current.tier).toBe(TwoFactorTier.None);
      expect(result.current.shouldShowNudgeCard).toBe(false);
      expect(mockGetItem).not.toHaveBeenCalled();
    });
  });

  describe('tiers', () => {
    it('stays quiet below the suggested threshold', async () => {
      setAccount({ sats: 49_999, usdCents: 4_999 });

      const { result } = await renderEnforcement();

      expect(result.current.tier).toBe(TwoFactorTier.None);
      expect(result.current.shouldShowNudgeCard).toBe(false);
      expect(result.current.shouldShowSettingsBanner).toBe(false);
    });

    it('shows the card and the banner at the suggested tier without two factors', async () => {
      const { result } = await renderEnforcement();

      expect(result.current.tier).toBe(TwoFactorTier.Suggested);
      expect(result.current.shouldShowNudgeCard).toBe(true);
      expect(result.current.shouldShowSettingsBanner).toBe(true);
    });

    it('reaches the tier from the dollar wallet alone', async () => {
      setAccount({ usdCents: 5_000 });

      const { result } = await renderEnforcement();

      expect(result.current.tier).toBe(TwoFactorTier.Suggested);
    });

    it('keeps the banner at the recommended tier', async () => {
      setAccount({ sats: 500_000 });

      const { result } = await renderEnforcement();

      expect(result.current.tier).toBe(TwoFactorTier.Recommended);
      expect(result.current.shouldShowSettingsBanner).toBe(true);
    });

    /** The banner stays until the account holds two factors, whatever the tier: the
     *  setup it opens leads with the authenticator, which the highest tier asks for. */
    it('keeps the card and the banner at the enforced tier', async () => {
      setAccount({ sats: 5_000_000 });

      const { result } = await renderEnforcement();

      expect(result.current.tier).toBe(TwoFactorTier.Enforced);
      expect(result.current.shouldShowNudgeCard).toBe(true);
      expect(result.current.shouldShowSettingsBanner).toBe(true);
    });

    it('keeps the banner at the enforced tier once the card is dismissed', async () => {
      setAccount({ sats: 5_000_000 });
      storeRecord({ highestTier: TwoFactorTier.Enforced, nudgeCardDismissed: true });

      const { result } = await renderEnforcement();

      expect(result.current.shouldShowNudgeCard).toBe(false);
      expect(result.current.shouldShowSettingsBanner).toBe(true);
    });

    it('keeps the highest tier the account ever reached', async () => {
      setAccount({ sats: 0 });
      storeRecord({ highestTier: TwoFactorTier.Recommended, nudgeCardDismissed: false });

      const { result } = await renderEnforcement();

      expect(result.current.tier).toBe(TwoFactorTier.Recommended);
      expect(result.current.shouldShowNudgeCard).toBe(true);
      expect(mockSetItem).not.toHaveBeenCalled();
    });

    it('stores the tier the moment the balance crosses a higher threshold', async () => {
      setAccount({ sats: 500_000 });
      storeRecord({ highestTier: TwoFactorTier.Suggested, nudgeCardDismissed: true });

      const { result } = await renderEnforcement();

      expect(result.current.tier).toBe(TwoFactorTier.Recommended);
      expect(mockSetItem).toHaveBeenCalledWith(
        storageKeyFor(ACCOUNT_ID),
        JSON.stringify({
          highestTier: TwoFactorTier.Recommended,
          nudgeCardDismissed: true,
        }),
      );
    });

    it('does not rewrite a tier the record already holds', async () => {
      storeRecord({ highestTier: TwoFactorTier.Suggested, nudgeCardDismissed: false });

      await renderEnforcement();

      expect(mockSetItem).not.toHaveBeenCalled();
    });
  });

  describe('factors', () => {
    it('never prompts an account with a phone and a verified email', async () => {
      setAccount({ sats: 500_000, phone: PHONE, email: verifiedEmail });

      const { result } = await renderEnforcement();

      expect(result.current.hasTwoFactor).toBe(true);
      expect(result.current.shouldShowNudgeCard).toBe(false);
      expect(result.current.shouldShowSettingsBanner).toBe(false);
    });

    it('counts the authenticator as a second factor', async () => {
      setAccount({ sats: 500_000, phone: PHONE, totpEnabled: true });

      const { result } = await renderEnforcement();

      expect(result.current.hasTwoFactor).toBe(true);
      expect(result.current.shouldShowNudgeCard).toBe(false);
    });

    it('does not count an unverified email and hands its address to the setup', async () => {
      setAccount({ sats: 50_000, phone: PHONE, email: unverifiedEmail });

      const { result } = await renderEnforcement();

      expect(result.current.hasTwoFactor).toBe(false);
      expect(result.current.shouldShowNudgeCard).toBe(true);
      expect(result.current.missingMethod).toBe(TwoFactorMethod.Email);
      expect(result.current.unverifiedEmail).toBe(EMAIL);
    });

    it('treats an address whose verification is unknown as unverified', async () => {
      setAccount({
        sats: 50_000,
        phone: PHONE,
        email: { address: EMAIL, verified: null },
      });

      const { result } = await renderEnforcement();

      expect(result.current.hasTwoFactor).toBe(false);
      expect(result.current.unverifiedEmail).toBe(EMAIL);
    });

    it('hands no address to the setup when the unverified email has none', async () => {
      setAccount({ sats: 50_000, email: { address: null, verified: false } });

      const { result } = await renderEnforcement();

      expect(result.current.missingMethod).toBe(TwoFactorMethod.Email);
      expect(result.current.unverifiedEmail).toBeNull();
    });

    it('offers a phone once the email is verified, with no address to re-verify', async () => {
      setAccount({ email: verifiedEmail });

      const { result } = await renderEnforcement();

      expect(result.current.missingMethod).toBe(TwoFactorMethod.Phone);
      expect(result.current.unverifiedEmail).toBeNull();
    });

    it('offers an email to an account with only a phone', async () => {
      setAccount({ phone: PHONE });

      const { result } = await renderEnforcement();

      expect(result.current.missingMethod).toBe(TwoFactorMethod.Email);
      expect(result.current.unverifiedEmail).toBeNull();
    });
  });

  describe('dismissal', () => {
    it('hides the card but not the banner once dismissed', async () => {
      storeRecord({ highestTier: TwoFactorTier.Suggested, nudgeCardDismissed: true });

      const { result } = await renderEnforcement();

      expect(result.current.shouldShowNudgeCard).toBe(false);
      expect(result.current.shouldShowSettingsBanner).toBe(true);
    });

    it('persists the dismissal for the account, and logs it for the tier', async () => {
      const { result } = await renderEnforcement();

      await act(() => result.current.dismissNudgeCard());

      expect(result.current.shouldShowNudgeCard).toBe(false);
      expect(mockSetItem).toHaveBeenCalledWith(
        storageKeyFor(ACCOUNT_ID),
        JSON.stringify({
          highestTier: TwoFactorTier.Suggested,
          nudgeCardDismissed: true,
        }),
      );
      expect(mockLogTwoFactorPromptDismissed).toHaveBeenCalledTimes(1);
      expect(mockLogTwoFactorPromptDismissed).toHaveBeenCalledWith({
        tier: TwoFactorTier.Suggested,
        prompt: 'home_card',
      });
    });

    it('keeps a dismissal that lands in the same pass as a tier raise', async () => {
      storeRecord({ highestTier: TwoFactorTier.Suggested, nudgeCardDismissed: false });
      const { result, rerender } = await renderEnforcement();

      setAccount({ sats: 500_000 });
      await act(async () => {
        await rerender({});
        result.current.dismissNudgeCard();
      });

      expect(result.current.shouldShowNudgeCard).toBe(false);
      expect(result.current.tier).toBe(TwoFactorTier.Recommended);
      expect(mockSetItem).toHaveBeenLastCalledWith(
        storageKeyFor(ACCOUNT_ID),
        JSON.stringify({
          highestTier: TwoFactorTier.Recommended,
          nudgeCardDismissed: true,
        }),
      );
    });

    it('ignores a dismissal without an account to store it for, and logs none', async () => {
      mockUseSettingsScreenQuery.mockReturnValue({ data: undefined });
      const { result } = await renderEnforcement();

      await act(() => result.current.dismissNudgeCard());

      expect(mockSetItem).not.toHaveBeenCalled();
      expect(mockLogTwoFactorPromptDismissed).not.toHaveBeenCalled();
    });

    it("ignores a dismissal while the account's record is still loading, and logs none", async () => {
      mockGetItem.mockReturnValue(new Promise(() => {}));
      const { result } = await renderHook(() => useTwoFactorEnforcement(), { wrapper });

      await act(() => result.current.dismissNudgeCard());

      expect(mockSetItem).not.toHaveBeenCalled();
      expect(mockLogTwoFactorPromptDismissed).not.toHaveBeenCalled();
    });

    it('reports a dismissal the storage could not keep', async () => {
      const failure = new Error('disk full');
      mockSetItem.mockRejectedValue(failure);
      const { result } = await renderEnforcement();

      await act(async () => result.current.dismissNudgeCard());

      expect(mockReportError).toHaveBeenCalledWith('Two-factor enforcement write', failure);
    });
  });

  describe('account switch', () => {
    it("never applies the previous account's record to the next one", async () => {
      storeRecord({ highestTier: TwoFactorTier.Suggested, nudgeCardDismissed: true });
      const { result, rerender } = await renderEnforcement();
      expect(result.current.shouldShowNudgeCard).toBe(false);

      let resolveNextRead: (value: string | null) => void = () => {};
      mockGetItem.mockReturnValue(
        new Promise<string | null>((resolve) => {
          resolveNextRead = resolve;
        }),
      );
      setAccount({ accountId: 'custodial-account-2', sats: 50_000 });
      await rerender({});

      expect(result.current.shouldShowNudgeCard).toBe(false);

      await act(async () => resolveNextRead(null));

      expect(result.current.shouldShowNudgeCard).toBe(true);
      expect(mockGetItem).toHaveBeenLastCalledWith(storageKeyFor('custodial-account-2'));
    });

    /** The tier reaches the context and the events, not only the prompts. */
    it("reports no tier from the previous account's record while the next one loads", async () => {
      setAccount({ sats: 0 });
      storeRecord({ highestTier: TwoFactorTier.Recommended, nudgeCardDismissed: false });
      const { result, rerender } = await renderEnforcement();
      expect(result.current.tier).toBe(TwoFactorTier.Recommended);

      mockGetItem.mockReturnValue(new Promise(() => {}));
      setAccount({ accountId: 'custodial-account-2', sats: 0 });
      await rerender({});

      expect(result.current.tier).toBe(TwoFactorTier.None);
    });
  });

  describe('impressions', () => {
    it('logs a prompt as shown once per session, however often its surface mounts', async () => {
      const { result } = await renderEnforcement();

      await act(() => result.current.markPromptShown('home_card'));
      await act(() => result.current.markPromptShown('home_card'));

      expect(mockLogTwoFactorPromptShown).toHaveBeenCalledTimes(1);
      expect(mockLogTwoFactorPromptShown).toHaveBeenCalledWith({
        tier: TwoFactorTier.Suggested,
        prompt: 'home_card',
      });
    });

    it('logs each surface on its own', async () => {
      const { result } = await renderEnforcement();

      await act(() => result.current.markPromptShown('home_card'));
      await act(() => result.current.markPromptShown('settings_banner'));

      expect(mockLogTwoFactorPromptShown).toHaveBeenCalledTimes(2);
      expect(mockLogTwoFactorPromptShown).toHaveBeenLastCalledWith({
        tier: TwoFactorTier.Suggested,
        prompt: 'settings_banner',
      });
    });

    it('logs a prompt again once it is shown at a higher tier', async () => {
      const { result, rerender } = await renderEnforcement();
      await act(() => result.current.markPromptShown('settings_banner'));

      setAccount({ sats: 500_000 });
      await rerender({});
      await act(() => result.current.markPromptShown('settings_banner'));

      expect(mockLogTwoFactorPromptShown).toHaveBeenCalledTimes(2);
      expect(mockLogTwoFactorPromptShown).toHaveBeenLastCalledWith({
        tier: TwoFactorTier.Recommended,
        prompt: 'settings_banner',
      });
    });

    it('logs a prompt again for the next account', async () => {
      const { result, rerender } = await renderEnforcement();
      await act(() => result.current.markPromptShown('home_card'));

      setAccount({ accountId: 'custodial-account-2', sats: 50_000 });
      await act(async () => rerender({}));
      await act(() => result.current.markPromptShown('home_card'));

      expect(mockLogTwoFactorPromptShown).toHaveBeenCalledTimes(2);
    });

    /** A gate that closes and opens again within the session, as the flag can, is not
     *  a new session for the same account. */
    it('does not log a prompt again when the same account merely comes back', async () => {
      const { result, rerender } = await renderEnforcement();
      await act(() => result.current.markPromptShown('home_card'));

      mockEnforcementEnabled = false;
      await act(async () => rerender({}));
      mockEnforcementEnabled = true;
      await act(async () => rerender({}));
      await act(() => result.current.markPromptShown('home_card'));

      expect(mockLogTwoFactorPromptShown).toHaveBeenCalledTimes(1);
    });

    it('logs nothing without an account to show a prompt to', async () => {
      mockUseSettingsScreenQuery.mockReturnValue({ data: undefined });
      const { result } = await renderEnforcement();

      await act(() => result.current.markPromptShown('home_card'));

      expect(mockLogTwoFactorPromptShown).not.toHaveBeenCalled();
    });
  });
});
