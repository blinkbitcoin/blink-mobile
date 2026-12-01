// sort-imports-ignore

import type { WalletCurrency } from '@app/graphql/generated';
import type {
  CreateIntraledgerPaymentDetailsParams,
  PaymentDetail,
} from '@app/screens/send-bitcoin-screen/payment-details';

const mockCreateIntraledgerPaymentDetail = jest.fn<
  PaymentDetail<WalletCurrency>,
  [CreateIntraledgerPaymentDetailsParams<WalletCurrency>]
>();

jest.mock('@app/screens/send-bitcoin-screen/payment-details', () => {
  return {
    get createIntraledgerPaymentDetails() {
      return mockCreateIntraledgerPaymentDetail;
    },
  };
});

import {
  createIntraLedgerDestination,
  resolveIntraledgerDestination,
} from '@app/screens/send-bitcoin-screen/payment-destination';
import { InvalidDestinationReason } from '@app/screens/send-bitcoin-screen/payment-destination/index.types';
import { ZeroBtcMoneyAmount } from '@app/types/amounts';
import { defaultPaymentDetailParams } from '../../../../__tests__/payment-destination/helpers';

describe('resolve intraledger', () => {
  const defaultIntraledgerParams = {
    parsedIntraledgerDestination: {
      paymentType: 'intraledger',
      handle: 'testhandle',
      valid: true,
    } as const,
    accountDefaultWalletQuery: jest.fn(),
    myWalletIds: ['testwalletid'],
  };

  it('returns invalid destination if wallet is not found', async () => {
    defaultIntraledgerParams.accountDefaultWalletQuery.mockResolvedValue({ data: {} });
    const destination = await resolveIntraledgerDestination(defaultIntraledgerParams);

    expect(destination).toEqual({
      valid: false,
      invalidReason: InvalidDestinationReason.UsernameDoesNotExist,
      invalidPaymentDestination: defaultIntraledgerParams.parsedIntraledgerDestination,
    });
  });

  it('returns invalid destination if user is owned by self', async () => {
    defaultIntraledgerParams.accountDefaultWalletQuery.mockResolvedValue({
      data: { accountDefaultWallet: { id: 'testwalletid' } },
    });
    const destination = await resolveIntraledgerDestination(defaultIntraledgerParams);
    expect(destination).toEqual({
      valid: false,
      invalidReason: InvalidDestinationReason.SelfPayment,
      invalidPaymentDestination: defaultIntraledgerParams.parsedIntraledgerDestination,
    });
  });

  it('returns a valid destination if username exists', async () => {
    defaultIntraledgerParams.accountDefaultWalletQuery.mockResolvedValue({
      data: { accountDefaultWallet: { id: 'successwalletid' } },
    });
    const destination = await resolveIntraledgerDestination(defaultIntraledgerParams);
    expect(destination).toEqual(
      expect.objectContaining({
        valid: true,
        validDestination: {
          ...defaultIntraledgerParams.parsedIntraledgerDestination,
          walletId: 'successwalletid',
          valid: true,
        },
      }),
    );
  });
});

describe('create intraledger destination', () => {
  const createIntraLedgerDestinationParams = {
    parsedIntraledgerDestination: {
      paymentType: 'intraledger',
      handle: 'testhandle',
      valid: true,
    },
    walletId: 'testwalletid',
  } as const;

  it('correctly creates payment detail', () => {
    const intraLedgerDestination = createIntraLedgerDestination(createIntraLedgerDestinationParams);
    intraLedgerDestination.createPaymentDetail(defaultPaymentDetailParams);

    expect(mockCreateIntraledgerPaymentDetail).toHaveBeenCalledWith({
      handle: createIntraLedgerDestinationParams.parsedIntraledgerDestination.handle,
      recipientWalletId: createIntraLedgerDestinationParams.walletId,
      sendingWalletDescriptor: defaultPaymentDetailParams.sendingWalletDescriptor,
      convertMoneyAmount: defaultPaymentDetailParams.convertMoneyAmount,
      unitOfAccountAmount: ZeroBtcMoneyAmount,
    });
  });
});

describe('resolve intraledger edge cases', () => {
  const validDestination = {
    paymentType: 'intraledger',
    handle: 'alice',
    valid: true,
  } as const;

  it('rejects a destination the parser marked as being on the wrong domain without a lookup', async () => {
    const accountDefaultWalletQuery = jest.fn();
    const invalidDestination = {
      paymentType: 'intraledger',
      handle: 'alice',
      valid: false,
      invalidReason: 'WrongDomain',
    } as const;

    const destination = await resolveIntraledgerDestination({
      parsedIntraledgerDestination: invalidDestination,
      accountDefaultWalletQuery,
      myWalletIds: [],
    });

    expect(destination).toEqual({
      valid: false,
      invalidReason: InvalidDestinationReason.WrongDomain,
      invalidPaymentDestination: invalidDestination,
    });
    expect(accountDefaultWalletQuery).not.toHaveBeenCalled();
  });

  it("asks for the username's default wallet without a currency when there is no flag", async () => {
    const accountDefaultWalletQuery = jest
      .fn()
      .mockResolvedValue({ data: { accountDefaultWallet: { id: 'alice-btc' } } });

    await resolveIntraledgerDestination({
      parsedIntraledgerDestination: validDestination,
      accountDefaultWalletQuery,
      myWalletIds: [],
    });

    expect(accountDefaultWalletQuery).toHaveBeenCalledWith({
      variables: { username: 'alice' },
    });
  });

  it.each(['usd', 'USD', 'Usd'])(
    "asks for the username's USD wallet when the flag is %s",
    async (flag) => {
      const accountDefaultWalletQuery = jest
        .fn()
        .mockResolvedValue({ data: { accountDefaultWallet: { id: 'alice-usd' } } });

      const destination = await resolveIntraledgerDestination({
        parsedIntraledgerDestination: validDestination,
        accountDefaultWalletQuery,
        myWalletIds: [],
        flag,
      });

      expect(accountDefaultWalletQuery).toHaveBeenCalledWith({
        variables: { username: 'alice', walletCurrency: 'USD' },
      });
      expect(destination).toEqual(
        expect.objectContaining({
          valid: true,
          destinationDirection: 'Send',
          validDestination: { ...validDestination, walletId: 'alice-usd', valid: true },
        }),
      );
    },
  );

  it('ignores a flag other than USD and asks for the default wallet', async () => {
    const accountDefaultWalletQuery = jest
      .fn()
      .mockResolvedValue({ data: { accountDefaultWallet: { id: 'alice-btc' } } });

    await resolveIntraledgerDestination({
      parsedIntraledgerDestination: validDestination,
      accountDefaultWalletQuery,
      myWalletIds: [],
      flag: 'btc',
    });

    expect(accountDefaultWalletQuery).toHaveBeenCalledWith({
      variables: { username: 'alice' },
    });
  });

  it('reports the username as missing when the USD lookup returns no data', async () => {
    const accountDefaultWalletQuery = jest.fn().mockResolvedValue({ data: undefined });

    const destination = await resolveIntraledgerDestination({
      parsedIntraledgerDestination: validDestination,
      accountDefaultWalletQuery,
      myWalletIds: [],
      flag: 'usd',
    });

    expect(destination).toEqual({
      valid: false,
      invalidReason: InvalidDestinationReason.UsernameDoesNotExist,
      invalidPaymentDestination: validDestination,
    });
  });

  it('reports the username as missing when the default lookup returns no data', async () => {
    const accountDefaultWalletQuery = jest.fn().mockResolvedValue({ data: undefined });

    const destination = await resolveIntraledgerDestination({
      parsedIntraledgerDestination: validDestination,
      accountDefaultWalletQuery,
      myWalletIds: [],
    });

    expect(destination).toEqual(
      expect.objectContaining({
        valid: false,
        invalidReason: InvalidDestinationReason.UsernameDoesNotExist,
      }),
    );
  });

  it('lets a lookup failure propagate to the caller', async () => {
    const accountDefaultWalletQuery = jest.fn().mockRejectedValue(new Error('offline'));

    await expect(
      resolveIntraledgerDestination({
        parsedIntraledgerDestination: validDestination,
        accountDefaultWalletQuery,
        myWalletIds: [],
      }),
    ).rejects.toThrow('offline');
  });

  it('hands back whatever the payment detail factory builds', () => {
    const builtDetail = {
      destination: 'alice',
    } as unknown as PaymentDetail<WalletCurrency>;
    mockCreateIntraledgerPaymentDetail.mockReturnValueOnce(builtDetail);

    const destination = createIntraLedgerDestination({
      parsedIntraledgerDestination: validDestination,
      walletId: 'alice-btc',
    });

    expect(destination.destinationDirection).toBe('Send');
    expect(destination.createPaymentDetail(defaultPaymentDetailParams)).toBe(builtDetail);
  });
});
