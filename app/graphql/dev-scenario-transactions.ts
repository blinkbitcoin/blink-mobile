/* istanbul ignore file -- __DEV__ E2E scenario fixtures */
import { WalletCurrency } from '@app/graphql/generated';
import {
  type NormalizedTransaction,
  PaymentType,
  TransactionDirection,
  TransactionStatus,
} from '@app/types/transaction';
import { AccountType } from '@app/types/wallet';

/**
 * Deterministic GraphQL `Transaction` nodes for the `__DEV__`-only `transactions:fixture-list`
 * dev scenario, covering settled Today/Yesterday, pending incoming, Lightning sent (with
 * preImage + paymentRequest), OnChain received (with txHash), queued OnChain, and IntraLedger
 * without a counterparty username.
 */
const nowSec = () => Math.floor(Date.now() / 1000);

const BASE_PRICE = {
  __typename: 'PriceOfOneSettlementMinorUnitInDisplayMinorUnit',
  base: 50000,
  offset: 6,
  currencyUnit: 'USDCENT',
  formattedAmount: '0.05',
} as const;

export const buildFixtureTransactionList = () => {
  const now = nowSec();
  const yesterday = now - 86_400;

  const pendingIncoming = {
    __typename: 'Transaction',
    id: 'fixture-tx-pending-1',
    status: 'PENDING',
    direction: 'RECEIVE',
    memo: 'Pending deposit',
    createdAt: now - 60,
    settlementAmount: 2000,
    settlementFee: 0,
    settlementDisplayFee: '0.00',
    settlementCurrency: 'BTC',
    settlementDisplayAmount: '1.00',
    settlementDisplayCurrency: 'USD',
    settlementPrice: BASE_PRICE,
    initiationVia: {
      __typename: 'InitiationViaOnChain',
      address: 'bcrt1qfixturepending000000000000000000000000',
    },
    settlementVia: {
      __typename: 'SettlementViaOnChain',
      transactionHash: 'aaaa1111bbbb2222cccc3333dddd4444eeee5555ffff6666aaaa1111bbbb2222',
      arrivalInMempoolEstimatedAt: now + 600,
    },
  };

  const settledNodes = [
    {
      __typename: 'Transaction',
      id: 'fixture-tx-receive-2000',
      status: 'SUCCESS',
      direction: 'RECEIVE',
      memo: '2,000',
      createdAt: now - 120,
      settlementAmount: 2000,
      settlementFee: 0,
      settlementDisplayFee: '0.00',
      settlementCurrency: 'BTC',
      settlementDisplayAmount: '1.00',
      settlementDisplayCurrency: 'USD',
      settlementPrice: BASE_PRICE,
      initiationVia: {
        __typename: 'InitiationViaLn',
        paymentHash: '1111222233334444555566667777888899990000aaaabbbbccccddddeeeeffff',
        paymentRequest: 'lnbc20u1pfixture',
      },
      settlementVia: {
        __typename: 'SettlementViaLn',
        preImage: '0000111122223333444455556666777788889999aaaabbbbccccddddeeeeffff',
      },
    },
    {
      __typename: 'Transaction',
      id: 'fixture-tx-send-ln-1000',
      status: 'SUCCESS',
      direction: 'SEND',
      memo: '1,000',
      createdAt: now - 300,
      settlementAmount: -1000,
      settlementFee: 5,
      settlementDisplayFee: '0.01',
      settlementCurrency: 'BTC',
      settlementDisplayAmount: '-0.50',
      settlementDisplayCurrency: 'USD',
      settlementPrice: BASE_PRICE,
      initiationVia: {
        __typename: 'InitiationViaLn',
        paymentHash: '2222333344445555666677778888999900001111aaaabbbbccccddddeeeeffff',
        paymentRequest: 'lnbc10u1pfixture',
      },
      settlementVia: {
        __typename: 'SettlementViaLn',
        preImage: '1111222233334444555566667777888899990000aaaabbbbccccddddeeeeffff',
      },
    },
    {
      __typename: 'Transaction',
      id: 'fixture-tx-send-500',
      status: 'SUCCESS',
      direction: 'SEND',
      memo: 'IntraLedger',
      createdAt: now - 600,
      settlementAmount: -500,
      settlementFee: 0,
      settlementDisplayFee: '0.00',
      settlementCurrency: 'BTC',
      settlementDisplayAmount: '-0.25',
      settlementDisplayCurrency: 'USD',
      settlementPrice: BASE_PRICE,
      initiationVia: {
        __typename: 'InitiationViaIntraLedger',
        counterPartyWalletId: 'fixture-counterparty-wallet',
        counterPartyUsername: null,
      },
      settlementVia: {
        __typename: 'SettlementViaIntraLedger',
        counterPartyWalletId: 'fixture-counterparty-wallet',
        counterPartyUsername: null,
        preImage: null,
      },
    },
    {
      __typename: 'Transaction',
      id: 'fixture-tx-onchain-receive',
      status: 'SUCCESS',
      direction: 'RECEIVE',
      memo: 'OnChain',
      createdAt: yesterday,
      settlementAmount: 5000,
      settlementFee: 0,
      settlementDisplayFee: '0.00',
      settlementCurrency: 'BTC',
      settlementDisplayAmount: '2.50',
      settlementDisplayCurrency: 'USD',
      settlementPrice: BASE_PRICE,
      initiationVia: {
        __typename: 'InitiationViaOnChain',
        address: 'bcrt1qfixturereceive0000000000000000000000',
      },
      settlementVia: {
        __typename: 'SettlementViaOnChain',
        transactionHash: 'bbbb2222cccc3333dddd4444eeee5555ffff6666aaaa1111bbbb2222cccc3333',
        arrivalInMempoolEstimatedAt: null,
      },
    },
    {
      __typename: 'Transaction',
      id: 'fixture-tx-queued-send',
      status: 'PENDING',
      direction: 'SEND',
      memo: 'Queued send',
      createdAt: now - 30,
      settlementAmount: -3000,
      settlementFee: 100,
      settlementDisplayFee: '0.05',
      settlementCurrency: 'BTC',
      settlementDisplayAmount: '-1.50',
      settlementDisplayCurrency: 'USD',
      settlementPrice: BASE_PRICE,
      initiationVia: {
        __typename: 'InitiationViaOnChain',
        address: 'bcrt1qfixturequeued000000000000000000000000',
      },
      settlementVia: {
        __typename: 'SettlementViaOnChain',
        transactionHash: null,
        arrivalInMempoolEstimatedAt: now + 330,
      },
    },
    {
      __typename: 'Transaction',
      id: 'fixture-tx-late-send',
      status: 'PENDING',
      direction: 'SEND',
      memo: 'Late send',
      createdAt: now - 600,
      settlementAmount: -3000,
      settlementFee: 100,
      settlementDisplayFee: '0.05',
      settlementCurrency: 'BTC',
      settlementDisplayAmount: '-1.50',
      settlementDisplayCurrency: 'USD',
      settlementPrice: BASE_PRICE,
      initiationVia: {
        __typename: 'InitiationViaOnChain',
        address: 'bcrt1qfixturelate00000000000000000000000000',
      },
      settlementVia: {
        __typename: 'SettlementViaOnChain',
        transactionHash: null,
        arrivalInMempoolEstimatedAt: now - 60,
      },
    },
  ];

  return {
    pendingIncomingTransactions: [pendingIncoming],
    transactions: {
      __typename: 'TransactionConnection',
      pageInfo: {
        __typename: 'PageInfo',
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: settledNodes[0]?.id ?? null,
        endCursor: settledNodes[settledNodes.length - 1]?.id ?? null,
      },
      edges: settledNodes.map((node) => ({
        __typename: 'TransactionEdge',
        cursor: node.id,
        node,
      })),
    },
  };
};

export const buildFixtureNormalizedTransactions = (): readonly NormalizedTransaction[] => {
  const now = nowSec();
  const yesterday = now - 86_400;
  return [
    {
      id: 'fixture-sc-pending-1',
      amount: { amount: 2000, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
      direction: TransactionDirection.Receive,
      status: TransactionStatus.Pending,
      timestamp: now - 60,
      paymentType: PaymentType.Onchain,
      memo: 'Pending deposit',
      sourceAccountType: AccountType.SelfCustodial,
    },
    {
      id: 'fixture-sc-receive-2000',
      amount: { amount: 2000, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
      direction: TransactionDirection.Receive,
      status: TransactionStatus.Completed,
      timestamp: now - 120,
      paymentType: PaymentType.Lightning,
      memo: '2,000',
      sourceAccountType: AccountType.SelfCustodial,
    },
    {
      id: 'fixture-sc-send-ln-1000',
      amount: { amount: 1000, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
      direction: TransactionDirection.Send,
      status: TransactionStatus.Completed,
      timestamp: now - 300,
      paymentType: PaymentType.Lightning,
      memo: '1,000',
      fee: { amount: 5, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
      sourceAccountType: AccountType.SelfCustodial,
    },
    {
      id: 'fixture-sc-send-500',
      amount: { amount: 500, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
      direction: TransactionDirection.Send,
      status: TransactionStatus.Completed,
      timestamp: now - 600,
      paymentType: PaymentType.Spark,
      memo: '500',
      sourceAccountType: AccountType.SelfCustodial,
    },
    {
      id: 'fixture-sc-onchain-receive',
      amount: { amount: 5000, currency: WalletCurrency.Btc, currencyCode: 'BTC' },
      direction: TransactionDirection.Receive,
      status: TransactionStatus.Completed,
      timestamp: yesterday,
      paymentType: PaymentType.Onchain,
      memo: 'OnChain',
      sourceAccountType: AccountType.SelfCustodial,
    },
  ];
};
