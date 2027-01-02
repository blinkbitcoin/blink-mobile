import type { MoneyAmount, WalletOrDisplayCurrency } from '@app/types/amounts';
import { useCallback, useEffect, useState } from 'react';
import nfcManager from 'react-native-nfc-manager';

import {
  Invoice,
  type InvoiceType,
  PaymentRequestState,
  type PaymentRequestStateType,
} from '../payment/index.types';

type NfcReceiveParams = {
  requestType: InvoiceType;
  requestState: PaymentRequestStateType | undefined;
  hasSettlementAmount: boolean;
  handleSetAmount: (amount: MoneyAmount<WalletOrDisplayCurrency>) => void;
  isOnChainPage: boolean;
};

type NfcReceiveReturn = {
  displayReceiveNfc: boolean;
  setDisplayReceiveNfc: React.Dispatch<React.SetStateAction<boolean>>;
  isNfcAmountModalOpen: boolean;
  closeNfcAmountModal: () => void;
  handleNfcAmountSet: (amount: MoneyAmount<WalletOrDisplayCurrency>) => void;
  showNfcButton: boolean;
  onNfcPress: () => void;
};

export const useNfcReceive = ({
  requestType,
  requestState,
  hasSettlementAmount,
  handleSetAmount,
  isOnChainPage,
}: NfcReceiveParams): NfcReceiveReturn => {
  const [pendingNfc, setPendingNfc] = useState(false);
  const [displayReceiveNfc, setDisplayReceiveNfc] = useState(false);
  const [isNfcAmountModalOpen, setIsNfcAmountModalOpen] = useState(false);
  const [nfcSupported, setNfcSupported] = useState(false);

  const closeNfcAmountModal = useCallback(() => setIsNfcAmountModalOpen(false), []);

  const handleNfcAmountSet = useCallback(
    (amount: MoneyAmount<WalletOrDisplayCurrency>) => {
      handleSetAmount(amount);
      setPendingNfc(true);
      setIsNfcAmountModalOpen(false);
    },
    [handleSetAmount],
  );

  const isNfcType =
    !isOnChainPage && (requestType === Invoice.Lightning || requestType === Invoice.PayCode);

  const showNfcButton = isNfcType && requestState === PaymentRequestState.Created && nfcSupported;

  const onNfcPress = useCallback(() => {
    if (!hasSettlementAmount) {
      setIsNfcAmountModalOpen(true);
      return;
    }
    setDisplayReceiveNfc(true);
  }, [hasSettlementAmount]);

  useEffect(() => {
    nfcManager
      .isSupported()
      .then(setNfcSupported)
      .catch(() => setNfcSupported(false));
  }, []);

  // Open the NFC sheet once a pending request (amount just set from the NFC
  // modal) becomes a created Lightning invoice. Checked only when the request
  // type or state changes, as the previous effect on those values did.
  const [prevRequest, setPrevRequest] = useState({ requestType, requestState });
  if (prevRequest.requestType !== requestType || prevRequest.requestState !== requestState) {
    setPrevRequest({ requestType, requestState });
    if (
      pendingNfc &&
      requestType === Invoice.Lightning &&
      requestState === PaymentRequestState.Created
    ) {
      setPendingNfc(false);
      setDisplayReceiveNfc(true);
    }
  }

  return {
    displayReceiveNfc,
    setDisplayReceiveNfc,
    isNfcAmountModalOpen,
    closeNfcAmountModal,
    handleNfcAmountSet,
    showNfcButton,
    onNfcPress,
  };
};
