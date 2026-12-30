import { createCustodialScanContext } from '@app/custodial/adapters/scan-context';
import { useHomeUnauthedQuery, useScanningQrCodeScreenQuery } from '@app/graphql/generated';
import { useIsAuthed } from '@app/graphql/is-authed-context';
import { createSelfCustodialScanContext } from '@app/self-custodial/adapters/scan-context';
import { useSparkNetwork } from '@app/self-custodial/hooks/use-spark-network';
import type { ScanContextAdapter } from '@app/types/scan-context.types';
import { useMemo } from 'react';

import { useActiveWallet } from './use-active-wallet';
import { useAppConfig } from './use-app-config';

export const useScanContext = (): ScanContextAdapter => {
  const isAuthed = useIsAuthed();
  const { isSelfCustodial, wallets } = useActiveWallet();
  const {
    appConfig: {
      blinkInstance: { lnAddressHostname },
    },
  } = useAppConfig();
  const { data } = useScanningQrCodeScreenQuery({ skip: !isAuthed || isSelfCustodial });
  /** The self-custodial branch below builds its context from the SDK's own network and
   *  domains, so both queries would be fetched and discarded. */
  const { data: unauthedData } = useHomeUnauthedQuery({
    skip: isSelfCustodial,
    fetchPolicy: 'cache-first',
  });
  const network = useSparkNetwork();

  return useMemo((): ScanContextAdapter => {
    if (isSelfCustodial) {
      return createSelfCustodialScanContext(wallets, network);
    }
    return createCustodialScanContext(
      data,
      unauthedData?.globals?.network ?? null,
      lnAddressHostname,
    );
  }, [isSelfCustodial, wallets, data, unauthedData, lnAddressHostname, network]);
};
