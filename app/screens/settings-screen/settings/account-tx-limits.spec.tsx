import { SettingsRow } from '@app/screens/settings-screen/row';
import { TxLimits } from '@app/screens/settings-screen/settings/account-tx-limits';
import { AccountType } from '@app/types/wallet';
import { render } from '@testing-library/react-native';

const mockNavigate = jest.fn();
const mockActiveAccount = jest.fn();

jest.mock('@app/screens/settings-screen/row', () => ({
  SettingsRow: jest.fn(() => null),
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('@app/hooks/use-account-registry', () => ({
  useAccountRegistry: () => ({ activeAccount: mockActiveAccount() }),
}));

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: { common: { transactionLimits: () => 'Transaction limits' } },
  }),
}));

const rowMock = SettingsRow as unknown as jest.Mock;
const readRowProps = () => rowMock.mock.calls[0][0];

describe('TxLimits', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockActiveAccount.mockReturnValue({ type: AccountType.Custodial });
  });

  it('renders the transaction limits row for a custodial account', async () => {
    await render(<TxLimits />);

    expect(readRowProps()).toEqual(
      expect.objectContaining({ title: 'Transaction limits', leftBlinkIcon: 'limits' }),
    );
  });

  it('renders the row when there is no active account', async () => {
    mockActiveAccount.mockReturnValue(undefined);

    await render(<TxLimits />);

    expect(rowMock).toHaveBeenCalledTimes(1);
  });

  it('renders nothing for a self-custodial account', async () => {
    mockActiveAccount.mockReturnValue({ type: AccountType.SelfCustodial });

    await render(<TxLimits />);

    expect(rowMock).not.toHaveBeenCalled();
  });

  it('navigates to the transaction limits screen when pressed', async () => {
    await render(<TxLimits />);

    readRowProps().action();

    expect(mockNavigate).toHaveBeenCalledWith('transactionLimitsScreen');
  });
});
