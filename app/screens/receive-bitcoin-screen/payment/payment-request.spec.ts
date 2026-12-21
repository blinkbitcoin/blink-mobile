import {
  type GeneratePaymentRequestMutations,
  Invoice,
  PaymentRequestState,
} from '@app/screens/receive-bitcoin-screen/payment/index.types';
import { createPaymentRequest } from '@app/screens/receive-bitcoin-screen/payment/payment-request';
import { createPaymentRequestCreationData } from '@app/screens/receive-bitcoin-screen/payment/payment-request-creation-data';
import { DisplayCurrency, toBtcMoneyAmount, toUsdMoneyAmount } from '@app/types/amounts';
import { bech32 } from 'bech32';
import { graphQLErrors } from '../../../../__tests__/helpers/apollo-errors';
import {
  btcWalletDescriptor,
  defaultParams,
  usdWalletDescriptor,
} from '../../../../__tests__/payment-request/helpers';

const usdAmountInvoice =
  'lnbc49100n1p3l2q6cpp5y8lc3dv7qnplxhc3z9j0sap4n0hu99g39tl3srx6zj0hrqy2snwsdqqcqzpuxqzfvsp5q6t5f3xeruu4k5sk5nlmxx2kzlw2pydmmjk9g4qqmsc9c6ffzldq9qyyssq9lesnumasvvlvwc7yckvuepklttlvwhjqw3539qqqttsyh5s5j246spy9gezng7ng3d40qsrn6dhsrgs7rccaftzulx5auqqd5lz0psqfskeg4';
const noAmountInvoice =
  'lnbc1p3l2qmfpp5t2ne20k97f3n24el9a792fte4q6n7jqr6x8qjjnklgktrdvpqq2sdqqcqzpuxqyz5vqsp5n23d3as4jxvpaemnsnvyynlpsg6pzsmxhn3tcwxealcyh6566nys9qyyssqce802uft9d44llekxqedzufkeaq7anldzpf64s4hmskwd9h5ppe4xrgq4dpq8rc3ph048066wgexjtgw4fs8032xwuazw9kdjcq8ujgpdk07ht';
const btcAmountInvoice =
  'lnbc23690n1p3l2qugpp5jeflfqjpxhe0hg3tzttc325j5l6czs9vq9zqx5edpt0yf7k6cypsdqqcqzpuxqyz5vqsp5lteanmnwddszwut839etrgjenfr3dv5tnvz2d2ww2mvggq7zn46q9qyyssqzcz0rvt7r30q7jul79xqqwpr4k2e8mgd23fkjm422sdgpndwql93d4wh3lap9yfwahue9n7ju80ynkqly0lrqqd2978dr8srkrlrjvcq2v5s6k';
const mockOnChainAddress = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx';

// Manually created mock objects
const mockLnInvoice = {
  __typename: 'LnInvoice',
  paymentRequest: btcAmountInvoice,
  // Add other necessary properties here
};

const mockLnUsdInvoice = {
  __typename: 'LnInvoice',
  paymentRequest: usdAmountInvoice,
  // Add other necessary properties here
};

const mockLnNoAmountInvoice = {
  __typename: 'LnInvoice',
  paymentRequest: noAmountInvoice,
  // Add other necessary properties here
};

const mockLnInvoiceCreate = jest.fn(() =>
  Promise.resolve({
    data: {
      __typename: 'Mutation', // Correct placement according to your schema
      lnInvoiceCreate: {
        __typename: 'LnInvoicePayload',
        invoice: mockLnInvoice,
        errors: [],
      },
    },
    errors: [],
  }),
);

const mockLnUsdInvoiceCreate = jest.fn(() =>
  Promise.resolve({
    data: {
      __typename: 'Mutation', // Correct placement according to your schema
      lnUsdInvoiceCreate: {
        __typename: 'LnInvoicePayload',
        invoice: mockLnUsdInvoice,
        errors: [],
      },
    },
    errors: [],
  }),
);

const mockLnNoAmountInvoiceCreate = jest.fn(() =>
  Promise.resolve({
    data: {
      __typename: 'Mutation', // Correct placement according to your schema
      lnNoAmountInvoiceCreate: {
        __typename: 'LnNoAmountInvoicePayload',
        invoice: mockLnNoAmountInvoice,
        errors: [],
      },
    },
    errors: [],
  }),
);

const mockOnChainAddressCurrent = jest.fn(() =>
  Promise.resolve({
    data: {
      __typename: 'Mutation', // Correct placement according to your schema
      onChainAddressCurrent: {
        __typename: 'OnChainAddressPayload',
        address: mockOnChainAddress,
        errors: [],
      },
    },
    errors: [],
  }),
);

const mutations: GeneratePaymentRequestMutations = {
  // eslint-disable-next-line
  // @ts-expect-error type mismatch, but we don't care because it's a mock
  lnInvoiceCreate: mockLnInvoiceCreate,
  // eslint-disable-next-line
  // @ts-expect-error type mismatch, but we don't care because it's a mock
  lnUsdInvoiceCreate: mockLnUsdInvoiceCreate,
  // eslint-disable-next-line
  // @ts-expect-error type mismatch, but we don't care because it's a mock
  lnNoAmountInvoiceCreate: mockLnNoAmountInvoiceCreate,
  // eslint-disable-next-line
  // @ts-expect-error type mismatch, but we don't care because it's a mock
  onChainAddressCurrent: mockOnChainAddressCurrent,
};

describe('payment request', () => {
  it('ln with btc receiving wallet', async () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      receivingWalletDescriptor: btcWalletDescriptor,
    });

    const pr = createPaymentRequest({ creationData: prcd, mutations });

    expect(pr.info).toBeUndefined();
    expect(pr.state).toBe(PaymentRequestState.Idle);

    const prNew = await pr.generateRequest();
    expect(prNew.info).not.toBeUndefined();
    expect(mockLnNoAmountInvoiceCreate).toHaveBeenCalled();
    expect(prNew.state).toBe(PaymentRequestState.Created);
    expect(prNew.info?.data?.invoiceType).toBe(Invoice.Lightning);
    expect(prNew.info?.data?.getFullUriFn({})).toBe(noAmountInvoice);
  });

  it('ln with usd receiving wallet', async () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      receivingWalletDescriptor: usdWalletDescriptor,
    });

    const pr = createPaymentRequest({ creationData: prcd, mutations });

    expect(pr.info).toBeUndefined();
    expect(pr.state).toBe(PaymentRequestState.Idle);

    const prNew = await pr.generateRequest();
    expect(prNew.info).not.toBeUndefined();
    expect(mockLnNoAmountInvoiceCreate).toHaveBeenCalled();
    expect(prNew.state).toBe(PaymentRequestState.Created);
    expect(prNew.info?.data?.invoiceType).toBe(Invoice.Lightning);
    expect(prNew.info?.data?.getFullUriFn({})).toBe(noAmountInvoice);
  });

  it('ln with btc receiving wallet - set amount', async () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      receivingWalletDescriptor: btcWalletDescriptor,
      unitOfAccountAmount: toUsdMoneyAmount(1),
    });

    const pr = createPaymentRequest({ creationData: prcd, mutations });

    expect(pr.info).toBeUndefined();
    expect(pr.state).toBe(PaymentRequestState.Idle);

    const prNew = await pr.generateRequest();
    expect(prNew.info).not.toBeUndefined();
    expect(mockLnInvoiceCreate).toHaveBeenCalled();
    expect(prNew.state).toBe(PaymentRequestState.Created);
    expect(prNew.info?.data?.invoiceType).toBe(Invoice.Lightning);
    expect(prNew.info?.data?.getFullUriFn({})).toBe(btcAmountInvoice);
  });

  it('ln with usd receiving wallet - set amount', async () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      receivingWalletDescriptor: usdWalletDescriptor,
      unitOfAccountAmount: toUsdMoneyAmount(1),
    });

    const pr = createPaymentRequest({ creationData: prcd, mutations });

    expect(pr.info).toBeUndefined();
    expect(pr.state).toBe(PaymentRequestState.Idle);

    const prNew = await pr.generateRequest();
    expect(prNew.info).not.toBeUndefined();
    expect(mockLnUsdInvoiceCreate).toHaveBeenCalled();
    expect(prNew.state).toBe(PaymentRequestState.Created);
    expect(prNew.info?.data?.invoiceType).toBe(Invoice.Lightning);
    expect(prNew.info?.data?.getFullUriFn({})).toBe(usdAmountInvoice);
  });

  it('paycode/lnurl', async () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      type: Invoice.PayCode,
      username: 'username',
      posUrl: 'posUrl',
    });

    const pr = createPaymentRequest({ creationData: prcd, mutations });
    expect(pr.info).toBeUndefined();
    expect(pr.state).toBe(PaymentRequestState.Idle);

    const prNew = await pr.generateRequest();
    expect(prNew.info).not.toBeUndefined();
    expect(prNew.state).toBe(PaymentRequestState.Created);
    expect(prNew.info?.data?.invoiceType).toBe(Invoice.PayCode);
    expect(prNew.info?.data?.getFullUriFn({})).toBe(
      'LNURL1WPHHX4TJDSHJUAM9D3KZ66MWDAMKUTMVDE6HYMRS9A6HXETJDESK6EG3S7SZA',
    );
  });

  it('onchain', async () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      type: Invoice.OnChain,
    });

    const pr = createPaymentRequest({ creationData: prcd, mutations });

    expect(pr.info).toBeUndefined();
    expect(pr.state).toBe(PaymentRequestState.Idle);

    const prNew = await pr.generateRequest();
    expect(prNew.info).not.toBeUndefined();
    expect(mockOnChainAddressCurrent).toHaveBeenCalled();
    expect(prNew.state).toBe(PaymentRequestState.Created);
    expect(prNew.info?.data?.invoiceType).toBe(Invoice.OnChain);
    expect(prNew.info?.data?.getFullUriFn({}).startsWith(`bitcoin:${mockOnChainAddress}`)).toBe(
      true,
    );
  });
});

type MutationResult = { data?: unknown; error?: unknown };

const buildMutations = (results: {
  lnInvoiceCreate?: MutationResult;
  lnUsdInvoiceCreate?: MutationResult;
  lnNoAmountInvoiceCreate?: MutationResult;
  onChainAddressCurrent?: MutationResult;
}) => {
  const fns = {
    lnInvoiceCreate: jest.fn().mockResolvedValue(results.lnInvoiceCreate ?? {}),
    lnUsdInvoiceCreate: jest.fn().mockResolvedValue(results.lnUsdInvoiceCreate ?? {}),
    lnNoAmountInvoiceCreate: jest.fn().mockResolvedValue(results.lnNoAmountInvoiceCreate ?? {}),
    onChainAddressCurrent: jest.fn().mockResolvedValue(results.onChainAddressCurrent ?? {}),
  };
  return { fns, mutations: fns as unknown as GeneratePaymentRequestMutations };
};

const lightningPayload = (paymentRequest: string, errors: unknown[] = []) => ({
  invoice: { __typename: 'LnInvoice', paymentHash: 'hash-1', paymentRequest },
  errors,
});

describe('payment request lifecycle details', () => {
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  describe('setState', () => {
    it('starts Idle and keeps the given state and info', () => {
      const prcd = createPaymentRequestCreationData(defaultParams);
      const info = { data: undefined, applicationErrors: undefined, gqlErrors: undefined };

      const pr = createPaymentRequest({
        creationData: prcd,
        mutations,
        state: PaymentRequestState.Created,
        info,
      });

      expect(pr.state).toBe(PaymentRequestState.Created);
      expect(pr.info).toBe(info);
      expect(pr.creationData).toBe(prcd);
    });

    it('drops the info when moving to Loading', () => {
      const prcd = createPaymentRequestCreationData(defaultParams);
      const info = { data: undefined, applicationErrors: undefined, gqlErrors: undefined };
      const pr = createPaymentRequest({ creationData: prcd, mutations, info });

      const loading = pr.setState(PaymentRequestState.Loading);

      expect(loading.state).toBe(PaymentRequestState.Loading);
      expect(loading.info).toBeUndefined();
    });

    it('keeps the info when moving to any other state', () => {
      const prcd = createPaymentRequestCreationData(defaultParams);
      const info = { data: undefined, applicationErrors: undefined, gqlErrors: undefined };
      const pr = createPaymentRequest({ creationData: prcd, mutations, info });

      const paid = pr.setState(PaymentRequestState.Paid);

      expect(paid.state).toBe(PaymentRequestState.Paid);
      expect(paid.info).toBe(info);
    });
  });

  describe('onchain', () => {
    it("asks for the receiving wallet's address and builds a uri with amount and memo", async () => {
      const { fns, mutations: m } = buildMutations({
        onChainAddressCurrent: {
          data: { onChainAddressCurrent: { address: 'bc1qaddr', errors: [] } },
        },
      });
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        type: Invoice.OnChain,
        memo: 'rent',
        unitOfAccountAmount: toBtcMoneyAmount(1000),
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(fns.onChainAddressCurrent).toHaveBeenCalledWith({
        variables: { input: { walletId: btcWalletDescriptor.id } },
      });
      expect(pr.state).toBe(PaymentRequestState.Created);
      expect(pr.info?.data).toEqual(
        expect.objectContaining({
          invoiceType: Invoice.OnChain,
          address: 'bc1qaddr',
          amount: toBtcMoneyAmount(1000),
          memo: 'rent',
        }),
      );
      expect(pr.info?.data?.getFullUriFn({})).toBe('bitcoin:bc1qaddr?amount=0.00001&message=rent');
      expect(pr.info?.data?.getFullUriFn({ prefix: false })).toBe(
        'bc1qaddr?amount=0.00001&message=rent',
      );
      expect(pr.info?.data?.getCopyableInvoiceFn()).toBe('bc1qaddr');
      expect(pr.info?.applicationErrors).toEqual([]);
      expect(pr.info?.gqlErrors).toBeUndefined();
    });

    it('uses the default memo when none is set', async () => {
      const { mutations: m } = buildMutations({
        onChainAddressCurrent: {
          data: { onChainAddressCurrent: { address: 'bc1qaddr', errors: [] } },
        },
      });
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        type: Invoice.OnChain,
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(pr.info?.data).toEqual(
        expect.objectContaining({ memo: 'Pay to Blink Wallet User', amount: undefined }),
      );
      expect(pr.info?.data?.getFullUriFn({})).toBe(
        'bitcoin:bc1qaddr?message=Pay%20to%20Blink%20Wallet%20User',
      );
    });

    it('throws when the settlement amount is not in BTC', async () => {
      const { mutations: m } = buildMutations({
        onChainAddressCurrent: {
          data: { onChainAddressCurrent: { address: 'bc1qaddr', errors: [] } },
        },
      });
      const prcd = {
        ...createPaymentRequestCreationData({ ...defaultParams, type: Invoice.OnChain }),
        settlementAmount: toUsdMoneyAmount(100),
      };

      await expect(
        createPaymentRequest({ creationData: prcd, mutations: m }).generateRequest(),
      ).rejects.toThrow('Onchain invoices only support BTC');
    });

    it('errors with no invoice data when no address comes back', async () => {
      const { mutations: m } = buildMutations({
        onChainAddressCurrent: {
          data: {
            onChainAddressCurrent: { address: null, errors: [{ message: 'no address' }] },
          },
        },
      });
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        type: Invoice.OnChain,
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(pr.state).toBe(PaymentRequestState.Error);
      expect(pr.info?.data).toBeUndefined();
      expect(pr.info?.applicationErrors).toEqual([{ message: 'no address' }]);
    });

    it('errors with the GraphQL errors when the mutation fails', async () => {
      const error = graphQLErrors('server down');
      const { mutations: m } = buildMutations({ onChainAddressCurrent: { error } });
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        type: Invoice.OnChain,
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(pr.state).toBe(PaymentRequestState.Error);
      expect(pr.info?.data).toBeUndefined();
      expect(pr.info?.applicationErrors).toBeUndefined();
      expect(pr.info?.gqlErrors).toEqual([{ message: 'server down' }]);
    });

    it('errors when the payload has no onchain field', async () => {
      const { mutations: m } = buildMutations({
        onChainAddressCurrent: { data: {}, error: new Error('network') },
      });
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        type: Invoice.OnChain,
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(pr.state).toBe(PaymentRequestState.Error);
      expect(pr.info?.data).toBeUndefined();
      // only GraphQL errors are surfaced, other errors are dropped
      expect(pr.info?.gqlErrors).toBeUndefined();
    });
  });

  describe('lightning without amount', () => {
    it('sends the memo and expiration and exposes the expiry date', async () => {
      const { fns, mutations: m } = buildMutations({
        lnNoAmountInvoiceCreate: {
          data: { lnNoAmountInvoiceCreate: lightningPayload(noAmountInvoice) },
        },
      });
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        memo: 'tip',
        expirationTime: 60,
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(fns.lnNoAmountInvoiceCreate).toHaveBeenCalledWith({
        variables: {
          input: { walletId: btcWalletDescriptor.id, memo: 'tip', expiresIn: '60' },
        },
      });
      expect(pr.state).toBe(PaymentRequestState.Created);
      expect(pr.info?.data).toEqual(
        expect.objectContaining({
          invoiceType: Invoice.Lightning,
          paymentHash: 'hash-1',
          paymentRequest: noAmountInvoice,
          expiresAt: new Date('2023-02-22T17:46:17.000Z'),
        }),
      );
      expect(pr.info?.data?.getCopyableInvoiceFn()).toBe(noAmountInvoice);
      expect(pr.info?.data?.getFullUriFn({ uppercase: true })).toBe(noAmountInvoice.toUpperCase());
    });

    it('treats a zero amount as no amount', async () => {
      const { fns, mutations: m } = buildMutations({
        lnNoAmountInvoiceCreate: {
          data: { lnNoAmountInvoiceCreate: lightningPayload(noAmountInvoice) },
        },
      });
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        unitOfAccountAmount: toBtcMoneyAmount(0),
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(fns.lnNoAmountInvoiceCreate).toHaveBeenCalledWith({
        variables: {
          input: {
            walletId: btcWalletDescriptor.id,
            memo: 'Pay to Blink Wallet User',
            expiresIn: undefined,
          },
        },
      });
      expect(fns.lnInvoiceCreate).not.toHaveBeenCalled();
      expect(pr.state).toBe(PaymentRequestState.Created);
    });

    it('has no expiry and an empty uri when the payment request cannot be decoded', async () => {
      const { mutations: m } = buildMutations({
        lnNoAmountInvoiceCreate: {
          data: { lnNoAmountInvoiceCreate: lightningPayload('') },
        },
      });
      const prcd = createPaymentRequestCreationData(defaultParams);

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(pr.state).toBe(PaymentRequestState.Created);
      expect(pr.info?.data).toEqual(expect.objectContaining({ expiresAt: undefined }));
      expect(pr.info?.data?.getFullUriFn({})).toBe('');
      expect(consoleError).toHaveBeenCalled();
    });

    it('errors when no data comes back', async () => {
      const error = graphQLErrors('boom');
      const { mutations: m } = buildMutations({ lnNoAmountInvoiceCreate: { error } });
      const prcd = createPaymentRequestCreationData(defaultParams);

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(pr.state).toBe(PaymentRequestState.Error);
      expect(pr.info?.data).toBeUndefined();
      expect(pr.info?.applicationErrors).toBeUndefined();
      expect(pr.info?.gqlErrors).toEqual([{ message: 'boom' }]);
    });

    it('errors on application errors even when an invoice comes back', async () => {
      const { mutations: m } = buildMutations({
        lnNoAmountInvoiceCreate: {
          data: {
            lnNoAmountInvoiceCreate: lightningPayload(noAmountInvoice, [{ message: 'limit' }]),
          },
        },
      });
      const prcd = createPaymentRequestCreationData(defaultParams);

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(pr.state).toBe(PaymentRequestState.Error);
      expect(pr.info?.applicationErrors).toEqual([{ message: 'limit' }]);
    });

    it('errors when the payload has no invoice', async () => {
      const { mutations: m } = buildMutations({
        lnNoAmountInvoiceCreate: {
          data: { lnNoAmountInvoiceCreate: { invoice: null, errors: [] } },
        },
      });
      const prcd = createPaymentRequestCreationData(defaultParams);

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(pr.state).toBe(PaymentRequestState.Error);
      expect(pr.info?.data).toBeUndefined();
    });
  });

  describe('lightning with a BTC amount', () => {
    it('sends the amount, memo and expiration and exposes the expiry date', async () => {
      const { fns, mutations: m } = buildMutations({
        lnInvoiceCreate: {
          data: { lnInvoiceCreate: lightningPayload(btcAmountInvoice) },
        },
      });
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        unitOfAccountAmount: toBtcMoneyAmount(2369),
        memo: 'beer',
        expirationTime: 1440,
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(fns.lnInvoiceCreate).toHaveBeenCalledWith({
        variables: {
          input: {
            walletId: btcWalletDescriptor.id,
            amount: 2369,
            memo: 'beer',
            expiresIn: '1440',
          },
        },
      });
      expect(pr.state).toBe(PaymentRequestState.Created);
      expect(pr.info?.data).toEqual(
        expect.objectContaining({
          invoiceType: Invoice.Lightning,
          paymentRequest: btcAmountInvoice,
          expiresAt: new Date('2023-02-22T17:46:48.000Z'),
        }),
      );
      expect(pr.info?.data?.getCopyableInvoiceFn()).toBe(btcAmountInvoice);
    });

    it('has no expiry and an empty uri when the payment request cannot be decoded', async () => {
      const { mutations: m } = buildMutations({
        lnInvoiceCreate: { data: { lnInvoiceCreate: lightningPayload('') } },
      });
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        unitOfAccountAmount: toBtcMoneyAmount(10),
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(pr.info?.data).toEqual(expect.objectContaining({ expiresAt: undefined }));
      expect(pr.info?.data?.getFullUriFn({})).toBe('');
    });

    it('errors when no data comes back', async () => {
      const error = graphQLErrors('btc boom');
      const { mutations: m } = buildMutations({ lnInvoiceCreate: { error } });
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        unitOfAccountAmount: toBtcMoneyAmount(10),
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(pr.state).toBe(PaymentRequestState.Error);
      expect(pr.info?.data).toBeUndefined();
      expect(pr.info?.applicationErrors).toBeUndefined();
      expect(pr.info?.gqlErrors).toEqual([{ message: 'btc boom' }]);
    });

    it('errors when the payload has no invoice and drops non GraphQL errors', async () => {
      const { mutations: m } = buildMutations({
        lnInvoiceCreate: {
          data: { lnInvoiceCreate: { invoice: null, errors: [] } },
          error: new Error('other'),
        },
      });
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        unitOfAccountAmount: toBtcMoneyAmount(10),
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(pr.state).toBe(PaymentRequestState.Error);
      expect(pr.info?.data).toBeUndefined();
      expect(pr.info?.gqlErrors).toBeUndefined();
    });
  });

  describe('lightning with a USD amount', () => {
    it('sends the amount, memo and expiration to the USD wallet', async () => {
      const { fns, mutations: m } = buildMutations({
        lnUsdInvoiceCreate: {
          data: { lnUsdInvoiceCreate: lightningPayload(usdAmountInvoice) },
        },
      });
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        receivingWalletDescriptor: usdWalletDescriptor,
        unitOfAccountAmount: toUsdMoneyAmount(150),
        memo: 'lunch',
        expirationTime: 5,
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(fns.lnUsdInvoiceCreate).toHaveBeenCalledWith({
        variables: {
          input: {
            walletId: usdWalletDescriptor.id,
            amount: 150,
            memo: 'lunch',
            expiresIn: '5',
          },
        },
      });
      expect(pr.state).toBe(PaymentRequestState.Created);
      expect(pr.info?.data).toEqual(
        expect.objectContaining({
          invoiceType: Invoice.Lightning,
          paymentRequest: usdAmountInvoice,
          expiresAt: expect.any(Date),
        }),
      );
      expect(pr.info?.data?.getCopyableInvoiceFn()).toBe(usdAmountInvoice);
    });

    it('has no expiry and an empty uri when the payment request cannot be decoded', async () => {
      const { mutations: m } = buildMutations({
        lnUsdInvoiceCreate: { data: { lnUsdInvoiceCreate: lightningPayload('') } },
      });
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        receivingWalletDescriptor: usdWalletDescriptor,
        unitOfAccountAmount: toUsdMoneyAmount(150),
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(pr.info?.data).toEqual(expect.objectContaining({ expiresAt: undefined }));
      expect(pr.info?.data?.getFullUriFn({})).toBe('');
    });

    it('errors when no data comes back', async () => {
      const error = graphQLErrors('usd boom');
      const { mutations: m } = buildMutations({ lnUsdInvoiceCreate: { error } });
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        receivingWalletDescriptor: usdWalletDescriptor,
        unitOfAccountAmount: toUsdMoneyAmount(150),
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(pr.state).toBe(PaymentRequestState.Error);
      expect(pr.info?.data).toBeUndefined();
      expect(pr.info?.applicationErrors).toBeUndefined();
      expect(pr.info?.gqlErrors).toEqual([{ message: 'usd boom' }]);
    });

    it('errors when the payload has no invoice and drops non GraphQL errors', async () => {
      const { mutations: m } = buildMutations({
        lnUsdInvoiceCreate: {
          data: { lnUsdInvoiceCreate: { invoice: null, errors: [] } },
          error: new Error('other'),
        },
      });
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        receivingWalletDescriptor: usdWalletDescriptor,
        unitOfAccountAmount: toUsdMoneyAmount(150),
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(pr.state).toBe(PaymentRequestState.Error);
      expect(pr.info?.data).toBeUndefined();
      expect(pr.info?.gqlErrors).toBeUndefined();
    });
  });

  describe('paycode', () => {
    it('encodes the amount and currency into the lnurl and copies the lightning address', async () => {
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        type: Invoice.PayCode,
        username: 'alice',
        posUrl: 'https://pay.example',
        lnAddressHostname: 'example.com',
        unitOfAccountAmount: toUsdMoneyAmount(500),
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations,
      }).generateRequest();

      expect(pr.state).toBe(PaymentRequestState.Created);
      expect(pr.info?.data).toEqual(
        expect.objectContaining({ invoiceType: Invoice.PayCode, username: 'alice' }),
      );
      expect(pr.info?.applicationErrors).toBeUndefined();
      expect(pr.info?.gqlErrors).toBeUndefined();

      const lnurl = pr.info?.data?.getFullUriFn({}) ?? '';
      expect(lnurl).toMatch(/^LNURL1[0-9A-Z]+$/);
      expect(lnurl).toBe(lnurl.toUpperCase());
      const decoded = Buffer.from(
        bech32.fromWords(bech32.decode(lnurl.toLowerCase(), 1500).words),
      ).toString('utf8');
      expect(decoded).toBe('https://pay.example/.well-known/lnurlp/alice?amount=500&currency=USD');
      expect(pr.info?.data?.getCopyableInvoiceFn()).toBe('alice@example.com');
    });

    it('leaves the amount out of the lnurl when it is zero', async () => {
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        type: Invoice.PayCode,
        username: 'bob',
        posUrl: 'https://pay.example',
        unitOfAccountAmount: toBtcMoneyAmount(0),
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations,
      }).generateRequest();

      const lnurl = pr.info?.data?.getFullUriFn({}) ?? '';
      const decoded = Buffer.from(
        bech32.fromWords(bech32.decode(lnurl.toLowerCase(), 1500).words),
      ).toString('utf8');
      expect(decoded).toBe('https://pay.example/.well-known/lnurlp/bob');
    });

    it('is Created with no info when the user has no username', async () => {
      const { fns, mutations: m } = buildMutations({});
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        type: Invoice.PayCode,
        username: undefined,
      });

      const pr = await createPaymentRequest({
        creationData: prcd,
        mutations: m,
      }).generateRequest();

      expect(pr.state).toBe(PaymentRequestState.Created);
      expect(pr.info).toBeUndefined();
      expect(Object.values(fns).every((fn) => fn.mock.calls.length === 0)).toBe(true);
    });
  });

  it('throws for a request it does not know how to create', async () => {
    const consoleLog = jest.spyOn(console, 'log').mockImplementation(() => {});
    const prcd = {
      ...createPaymentRequestCreationData(defaultParams),
      settlementAmount: { amount: 1, currency: DisplayCurrency, currencyCode: 'EUR' },
    };

    await expect(
      createPaymentRequest({
        creationData: prcd as never,
        mutations,
      }).generateRequest(),
    ).rejects.toThrow('Unknown Payment Request Type Encountered - Please Report');
    expect(consoleLog).toHaveBeenCalledTimes(1);

    consoleLog.mockRestore();
  });
});
