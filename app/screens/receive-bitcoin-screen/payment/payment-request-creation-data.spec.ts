import { WalletCurrency } from '@app/graphql/generated';
import {
  type ConvertMoneyAmountFn,
  Invoice,
} from '@app/screens/receive-bitcoin-screen/payment/index.types';
import { createPaymentRequestCreationData } from '@app/screens/receive-bitcoin-screen/payment/payment-request-creation-data';
import { toBtcMoneyAmount, toUsdMoneyAmount } from '@app/types/amounts';

import {
  btcWalletDescriptor,
  defaultParams,
  usdWalletDescriptor,
} from '../../../../__tests__/payment-request/helpers';

describe('create payment request creation data', () => {
  it('ln on btc wallet', () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      defaultWalletDescriptor: btcWalletDescriptor,
    });

    expect(prcd.receivingWalletDescriptor).toBe(btcWalletDescriptor);
    expect(prcd.canSetAmount).toBe(true);
    expect(prcd.canSetMemo).toBe(true);
    expect(prcd.canSetReceivingWalletDescriptor).toBe(true);
  });

  it('ln on usd wallet', () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      defaultWalletDescriptor: usdWalletDescriptor,
    });

    expect(prcd.receivingWalletDescriptor).toBe(usdWalletDescriptor);
    expect(prcd.canSetAmount).toBe(true);
    expect(prcd.canSetMemo).toBe(true);
    expect(prcd.canSetReceivingWalletDescriptor).toBe(true);
  });

  it('ln on usd wallet with amount', () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      defaultWalletDescriptor: usdWalletDescriptor,
      unitOfAccountAmount: toUsdMoneyAmount(1),
    });

    expect(prcd.settlementAmount).toStrictEqual(toUsdMoneyAmount(1));
    expect(prcd.receivingWalletDescriptor).toBe(usdWalletDescriptor);
    expect(prcd.canSetAmount).toBe(true);
    expect(prcd.canSetMemo).toBe(true);
    expect(prcd.canSetReceivingWalletDescriptor).toBe(true);
  });

  it('cant use paycode', () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      type: Invoice.PayCode,
      defaultWalletDescriptor: usdWalletDescriptor,
      username: undefined,
    });

    expect(prcd.canUsePaycode).toBe(false);
  });

  it('can use paycode', () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      type: Invoice.PayCode,
      username: 'test-username',
      defaultWalletDescriptor: usdWalletDescriptor,
    });

    expect(prcd.canUsePaycode).toBe(true);
    expect(prcd.username).toBe('test-username');
    expect(prcd.canSetAmount).toBe(true);
    expect(prcd.canSetMemo).toBe(true);
    expect(prcd.canSetReceivingWalletDescriptor).toBe(false);
    expect(prcd.receivingWalletDescriptor).toBe(btcWalletDescriptor);
  });

  it('onchain can set amount for btc', () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      type: Invoice.OnChain,
      defaultWalletDescriptor: btcWalletDescriptor,
    });

    expect(prcd.receivingWalletDescriptor).toBe(btcWalletDescriptor);
    expect(prcd.canSetAmount).toBe(true);
    expect(prcd.canSetMemo).toBe(true);
    expect(prcd.canSetReceivingWalletDescriptor).toBe(true);
  });

  it("onchain can't set amount for usd", () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      type: Invoice.OnChain,
      defaultWalletDescriptor: usdWalletDescriptor,
    });

    expect(prcd.receivingWalletDescriptor).toBe(usdWalletDescriptor);
    expect(prcd.canSetAmount).toBe(false);
    expect(prcd.canSetMemo).toBe(true);
    expect(prcd.canSetReceivingWalletDescriptor).toBe(true);
  });

  it('ln on btc wallet with expiration time', () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      defaultWalletDescriptor: btcWalletDescriptor,
      expirationTime: 60,
    });

    expect(prcd.receivingWalletDescriptor).toBe(btcWalletDescriptor);
    expect(prcd.canSetAmount).toBe(true);
    expect(prcd.canSetMemo).toBe(true);
    expect(prcd.canSetReceivingWalletDescriptor).toBe(true);
    expect(prcd.canSetExpirationTime).toBe(true);
  });

  it('ln on usd wallet with expiration time', () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      defaultWalletDescriptor: usdWalletDescriptor,
      expirationTime: 5,
    });

    expect(prcd.receivingWalletDescriptor).toBe(usdWalletDescriptor);
    expect(prcd.canSetAmount).toBe(true);
    expect(prcd.canSetMemo).toBe(true);
    expect(prcd.canSetReceivingWalletDescriptor).toBe(true);
    expect(prcd.canSetExpirationTime).toBe(true);
  });

  it("onchain can't set expiration time", () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      type: Invoice.OnChain,
      defaultWalletDescriptor: usdWalletDescriptor,
    });

    expect(prcd.receivingWalletDescriptor).toBe(usdWalletDescriptor);
    expect(prcd.canSetAmount).toBe(false);
    expect(prcd.canSetMemo).toBe(true);
    expect(prcd.canSetReceivingWalletDescriptor).toBe(true);
    expect(prcd.canSetExpirationTime).toBe(false);
  });

  it('prefers an explicit receiving wallet over the default wallet', () => {
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      defaultWalletDescriptor: btcWalletDescriptor,
      receivingWalletDescriptor: usdWalletDescriptor,
    });

    expect(prcd.receivingWalletDescriptor).toBe(usdWalletDescriptor);
  });

  it('leaves the optional values undefined when none are given', () => {
    const prcd = createPaymentRequestCreationData(defaultParams);

    expect(prcd.unitOfAccountAmount).toBeUndefined();
    expect(prcd.settlementAmount).toBeUndefined();
    expect(prcd.memo).toBeUndefined();
    expect(prcd.expirationTime).toBeUndefined();
    expect(prcd.canUsePaycode).toBe(false);
    expect(prcd.network).toBe('mainnet');
    expect(prcd.posUrl).toBe('pos-url');
    expect(prcd.lnAddressHostname).toBe('ln-addr-host');
  });

  it('converts the amount into the receiving wallet currency', () => {
    const convertMock = jest.fn(() => toBtcMoneyAmount(1500));
    const prcd = createPaymentRequestCreationData({
      ...defaultParams,
      convertMoneyAmount: convertMock as unknown as ConvertMoneyAmountFn,
      unitOfAccountAmount: toUsdMoneyAmount(100),
    });

    expect(convertMock).toHaveBeenCalledWith(toUsdMoneyAmount(100), WalletCurrency.Btc);
    expect(prcd.settlementAmount).toStrictEqual(toBtcMoneyAmount(1500));
  });

  describe('setters', () => {
    it('setType switches the invoice type and keeps the receiving wallet', () => {
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        receivingWalletDescriptor: usdWalletDescriptor,
      });

      const onchain = prcd.setType(Invoice.OnChain);

      expect(onchain.type).toBe(Invoice.OnChain);
      expect(onchain.receivingWalletDescriptor).toBe(usdWalletDescriptor);
      expect(onchain.canSetAmount).toBe(false);
      expect(onchain.canSetExpirationTime).toBe(false);
    });

    it('setType to paycode forces the bitcoin wallet', () => {
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        defaultWalletDescriptor: usdWalletDescriptor,
        username: 'alice',
      });

      const paycode = prcd.setType(Invoice.PayCode);

      expect(paycode.receivingWalletDescriptor).toBe(btcWalletDescriptor);
      expect(paycode.canSetReceivingWalletDescriptor).toBe(false);
      expect(paycode.canSetExpirationTime).toBe(false);
    });

    it('setDefaultWalletDescriptor changes the default but keeps the receiving wallet', () => {
      const prcd = createPaymentRequestCreationData(defaultParams);

      const updated = prcd.setDefaultWalletDescriptor(usdWalletDescriptor);

      expect(updated.defaultWalletDescriptor).toBe(usdWalletDescriptor);
      expect(updated.receivingWalletDescriptor).toBe(btcWalletDescriptor);
    });

    it('setBitcoinWalletDescriptor replaces the bitcoin wallet', () => {
      const prcd = createPaymentRequestCreationData(defaultParams);
      const otherBtc = { id: 'other-btc', currency: WalletCurrency.Btc } as const;

      const updated = prcd.setBitcoinWalletDescriptor(otherBtc);

      expect(updated.bitcoinWalletDescriptor).toBe(otherBtc);
      expect(updated.receivingWalletDescriptor).toBe(btcWalletDescriptor);
    });

    it('setConvertMoneyAmount uses the new converter for the settlement amount', () => {
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        unitOfAccountAmount: toUsdMoneyAmount(10),
      });
      const convertMoneyAmount = jest.fn(() =>
        toBtcMoneyAmount(42),
      ) as unknown as ConvertMoneyAmountFn;

      const updated = prcd.setConvertMoneyAmount(convertMoneyAmount);

      expect(updated.convertMoneyAmount).toBe(convertMoneyAmount);
      expect(updated.settlementAmount).toStrictEqual(toBtcMoneyAmount(42));
    });

    it('setUsername enables the paycode', () => {
      const prcd = createPaymentRequestCreationData(defaultParams);

      const updated = prcd.setUsername('bob');

      expect(updated.username).toBe('bob');
      expect(updated.canUsePaycode).toBe(true);
    });

    it('setReceivingWalletDescriptor switches the receiving wallet', () => {
      const prcd = createPaymentRequestCreationData(defaultParams);

      const updated = prcd.setReceivingWalletDescriptor?.(usdWalletDescriptor);

      expect(updated?.receivingWalletDescriptor).toBe(usdWalletDescriptor);
      expect(updated?.defaultWalletDescriptor).toBe(btcWalletDescriptor);
    });

    it('setMemo stores the memo', () => {
      const prcd = createPaymentRequestCreationData(defaultParams);

      const updated = prcd.setMemo?.('coffee');

      expect(updated?.memo).toBe('coffee');
      expect(updated?.receivingWalletDescriptor).toBe(btcWalletDescriptor);
    });

    it('setAmount stores the amount and converts it', () => {
      const prcd = createPaymentRequestCreationData({
        ...defaultParams,
        receivingWalletDescriptor: usdWalletDescriptor,
      });

      const updated = prcd.setAmount?.(toUsdMoneyAmount(250));

      expect(updated?.unitOfAccountAmount).toStrictEqual(toUsdMoneyAmount(250));
      expect(updated?.settlementAmount).toStrictEqual(toUsdMoneyAmount(250));
      expect(updated?.receivingWalletDescriptor).toBe(usdWalletDescriptor);
    });

    it('setExpirationTime stores the expiration time', () => {
      const prcd = createPaymentRequestCreationData(defaultParams);

      const updated = prcd.setExpirationTime?.(30);

      expect(updated?.expirationTime).toBe(30);
      expect(updated?.receivingWalletDescriptor).toBe(btcWalletDescriptor);
    });

    it('chained setters keep the earlier changes', () => {
      const prcd = createPaymentRequestCreationData(defaultParams);

      const updated = prcd
        .setReceivingWalletDescriptor?.(usdWalletDescriptor)
        ?.setMemo?.('lunch')
        ?.setExpirationTime?.(10);

      expect(updated?.receivingWalletDescriptor).toBe(usdWalletDescriptor);
      expect(updated?.memo).toBe('lunch');
      expect(updated?.expirationTime).toBe(10);
    });
  });
});
