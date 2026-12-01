import { useSettingsScreenQuery } from '@app/graphql/generated';
import { usePayLinks } from '@app/screens/settings-screen/settings/use-pay-links';
import { AccountType } from '@app/types/wallet';
import { renderHook } from '@testing-library/react-native';

const mockUseIsAuthed = jest.fn();
const mockUseAccountRegistry = jest.fn();
const mockUseSelfCustodialLightningAddress = jest.fn();

jest.mock('@app/graphql/generated', () => ({
  useSettingsScreenQuery: jest.fn(),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => mockUseIsAuthed(),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => mockUseAccountRegistry(),
}));

jest.mock('@app/screens/settings-screen/settings/use-self-custodial-lightning-address', () => ({
  useSelfCustodialLightningAddress: () => mockUseSelfCustodialLightningAddress(),
}));

const queryMock = useSettingsScreenQuery as jest.Mock;

const renderPayLinks = async () => renderHook(() => usePayLinks());

describe('usePayLinks', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseIsAuthed.mockReturnValue(true);
    mockUseAccountRegistry.mockReturnValue({
      activeAccount: { type: AccountType.Custodial },
    });
    mockUseSelfCustodialLightningAddress.mockReturnValue('satoshi@breez.tips');
    queryMock.mockReturnValue({ data: { me: { username: 'alice' } }, loading: false });
  });

  describe('custodial account', () => {
    it('uses the account username', async () => {
      const { result } = await renderPayLinks();

      expect(result.current).toEqual({ username: 'alice', loading: false });
      expect(queryMock).toHaveBeenCalledWith({ skip: false });
    });

    it('skips the query when not authed', async () => {
      mockUseIsAuthed.mockReturnValue(false);
      queryMock.mockReturnValue({ data: undefined, loading: false });

      const { result } = await renderPayLinks();

      expect(queryMock).toHaveBeenCalledWith({ skip: true });
      expect(result.current).toEqual({ username: null, loading: false });
    });

    it('reports the query loading state', async () => {
      queryMock.mockReturnValue({ data: undefined, loading: true });

      const { result } = await renderPayLinks();

      expect(result.current).toEqual({ username: null, loading: true });
    });

    it('returns a null username when the account has none', async () => {
      queryMock.mockReturnValue({ data: { me: { username: null } }, loading: false });

      const { result } = await renderPayLinks();

      expect(result.current.username).toBeNull();
    });

    it('returns a null username when there is no me', async () => {
      queryMock.mockReturnValue({ data: { me: null }, loading: false });

      const { result } = await renderPayLinks();

      expect(result.current.username).toBeNull();
    });

    it('treats a missing active account as custodial', async () => {
      mockUseAccountRegistry.mockReturnValue({ activeAccount: undefined });

      const { result } = await renderPayLinks();

      expect(result.current).toEqual({ username: 'alice', loading: false });
    });
  });

  describe('self-custodial account', () => {
    beforeEach(() => {
      mockUseAccountRegistry.mockReturnValue({
        activeAccount: { type: AccountType.SelfCustodial },
      });
    });

    it('uses the username portion of the lightning address', async () => {
      const { result } = await renderPayLinks();

      expect(result.current).toEqual({ username: 'satoshi', loading: false });
    });

    it('returns null until a lightning address is registered', async () => {
      mockUseSelfCustodialLightningAddress.mockReturnValue(null);

      const { result } = await renderPayLinks();

      expect(result.current.username).toBeNull();
    });

    it('never reports loading even while the custodial query loads', async () => {
      queryMock.mockReturnValue({ data: undefined, loading: true });

      const { result } = await renderPayLinks();

      expect(result.current).toEqual({ username: 'satoshi', loading: false });
    });
  });
});
