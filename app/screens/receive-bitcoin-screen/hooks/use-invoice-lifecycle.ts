import { useDevScenario } from '@app/config/dev-scenario';
import type { WalletCurrency } from '@app/graphql/generated';
import { useLnUpdateHashPaid } from '@app/graphql/ln-update-context';
import { useCountdown } from '@app/hooks';
import { useIncomingTransactionSplash } from '@app/hooks/use-incoming-transaction-splash';
import { haptics } from '@app/utils/haptics';
import { useCallback, useEffect, useState } from 'react';
import {
  type GeneratePaymentRequestMutations,
  Invoice,
  type PaymentRequest,
  type PaymentRequestCreationData,
  PaymentRequestState,
} from '../payment/index.types';
import { createPaymentRequest } from '../payment/payment-request';

export const useInvoiceLifecycle = (
  prcd: PaymentRequestCreationData<WalletCurrency> | null,
  mutations: GeneratePaymentRequestMutations,
) => {
  const [pr, setPR] = useState<PaymentRequest | null>(() =>
    prcd ? createPaymentRequest({ mutations, creationData: prcd }) : null,
  );

  // A new request is created whenever the creation data or the mutations
  // change. A null prcd keeps the current request, and mutation changes only
  // count while there is creation data to build from.
  const [synced, setSynced] = useState({ prcd, mutations });
  if (prcd === null) {
    if (synced.prcd !== null) setSynced({ prcd, mutations: synced.mutations });
  } else if (prcd !== synced.prcd || mutations !== synced.mutations) {
    setSynced({ prcd, mutations });
    setPR(createPaymentRequest({ mutations, creationData: prcd }));
  }

  useEffect(() => {
    if (pr && pr.state === PaymentRequestState.Idle) {
      // oxlint-disable-next-line react/set-state-in-effect -- the Loading state marks the generateRequest network call this effect starts; moving it out would change when the request is made
      setPR((current) => current?.setState(PaymentRequestState.Loading) ?? null);
      pr.generateRequest().then((newPR) =>
        setPR((currentPR) => {
          if (currentPR?.creationData === newPR.creationData) return newPR;
          return currentPR;
        }),
      );
    }
  }, [pr]);

  const regenerateInvoice = useCallback(() => {
    setPR((current) => current?.setState(PaymentRequestState.Idle) ?? null);
  }, []);

  const lastHash = useLnUpdateHashPaid();
  const { isSplashShownForHash } = useIncomingTransactionSplash();
  useEffect(() => {
    if (
      pr?.state === PaymentRequestState.Created &&
      pr.info?.data?.invoiceType === Invoice.Lightning &&
      lastHash === pr.info.data.paymentHash
    ) {
      // oxlint-disable-next-line react/set-state-in-effect -- reacts to the paid hash pushed by the ln-update subscription; deriving Paid during render would revert it when a later hash arrives
      setPR((current) => current?.setState(PaymentRequestState.Paid) ?? null);
      // One payment, one buzz: the splash plays its own haptic on impact.
      if (isSplashShownForHash(lastHash)) return;
      haptics.success();
    }
  }, [lastHash, pr, isSplashShownForHash]);

  const devScenario = useDevScenario();
  useEffect(() => {
    if (!__DEV__ || devScenario !== 'receive:paid') return;
    if (pr?.state !== PaymentRequestState.Created) return;
    const timer = setTimeout(() => {
      setPR((current) => current?.setState(PaymentRequestState.Paid) ?? null);
    }, 300);
    return () => clearTimeout(timer);
  }, [devScenario, pr]);

  const expiresAt =
    pr?.info?.data?.invoiceType === Invoice.Lightning && pr.info?.data?.expiresAt
      ? pr.info.data.expiresAt
      : null;

  const { remainingSeconds: expiresInSeconds, isExpired } = useCountdown(expiresAt);

  useEffect(() => {
    if (isExpired) {
      // oxlint-disable-next-line react/set-state-in-effect -- reacts to the countdown timer expiring; Expired must persist on the request (regenerate and later transitions start from it), so it cannot be derived
      setPR((current) => current?.setState(PaymentRequestState.Expired) ?? null);
    }
  }, [isExpired]);

  return { pr, regenerateInvoice, expiresInSeconds };
};
