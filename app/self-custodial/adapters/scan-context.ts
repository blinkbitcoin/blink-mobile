import type { ScanContextAdapter } from '@app/types/scan-context.types';
import type { WalletState } from '@app/types/wallet';
import type { Network } from '@breeztech/breez-sdk-spark-react-native';

import { lnurlDomainsFor, networkLabelFor } from '../config';

export const createSelfCustodialScanContext = (
  wallets: readonly WalletState[],
  network: Network,
): ScanContextAdapter => ({
  myWalletIds: wallets.map((wallet) => wallet.id),
  bitcoinNetwork: networkLabelFor(network),
  lnurlDomains: lnurlDomainsFor(network),
});
