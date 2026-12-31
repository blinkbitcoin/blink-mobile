import { useGetUsernamesQuery } from '@app/graphql/generated';
import { useSelfCustodialWallet } from '@app/self-custodial/providers/wallet';
import { AccountType } from '@app/types/wallet';
import { extractLightningAddressUsername } from '@app/utils/pay-links';

import { useAccountRegistry } from './use-account-registry';

/** The active account's own username, or null when it has none. A self-custodial account
 *  takes it from its lightning address and never asks the custodial backend, whose `me`
 *  is a different account. Branches on the account type, not on SDK readiness, so a
 *  self-custodial account starting up never shows the custodial name. */
export const useOwnUsername = (): string | null => {
  const { activeAccount } = useAccountRegistry();
  const { lightningAddress } = useSelfCustodialWallet();
  const isSelfCustodial = activeAccount?.type === AccountType.SelfCustodial;
  // cache-first: its fields are ones home has already cached, so the first render has it
  const { data } = useGetUsernamesQuery({ fetchPolicy: 'cache-first', skip: isSelfCustodial });

  if (isSelfCustodial) return extractLightningAddressUsername(lightningAddress);
  return data?.me?.username || null;
};
