import { gql } from '@apollo/client';
import { useApolloClient } from '@apollo/client/react';
import {
  HomeAuthedDocument,
  type MyLnUpdatesSubscription,
  useMyLnUpdatesSubscription,
} from '@app/graphql/generated';
import { LnUpdateHashPaidProvider } from '@app/graphql/ln-update-context';
import React, { type PropsWithChildren, useState } from 'react';

gql`
  subscription myLnUpdates {
    myUpdates {
      errors {
        message
      }
      update {
        ... on LnUpdate {
          paymentHash
          status
        }
      }
    }
  }
`;

const paidHashOf = (dataSub: MyLnUpdatesSubscription | undefined): string | undefined => {
  const update = dataSub?.myUpdates?.update;
  if (update?.__typename === 'LnUpdate' && update.status === 'PAID') return update.paymentHash;
  return undefined;
};

export const MyLnUpdateSub = ({ children }: PropsWithChildren) => {
  const client = useApolloClient();

  const { data: dataSub } = useMyLnUpdatesSubscription();
  const [lastHash, setLastHash] = useState<string>(() => paidHashOf(dataSub) ?? '');

  /** Remember the hash of the latest paid lightning update while rendering the payload that carries it. */
  const [prevDataSub, setPrevDataSub] = useState(dataSub);
  if (dataSub !== prevDataSub) {
    setPrevDataSub(dataSub);
    const paidHash = paidHashOf(dataSub);
    if (paidHash !== undefined) setLastHash(paidHash);
  }

  React.useEffect(() => {
    if (paidHashOf(dataSub) !== undefined) {
      client.refetchQueries({ include: [HomeAuthedDocument] });
    }
  }, [dataSub, client]);

  return <LnUpdateHashPaidProvider value={lastHash}>{children}</LnUpdateHashPaidProvider>;
};

export const withMyLnUpdateSub = <P extends object>(Component: React.ComponentType<P>) => {
  return function WithMyLnUpdateSub(props: PropsWithChildren<P>) {
    return (
      <MyLnUpdateSub>
        <Component {...props} />
      </MyLnUpdateSub>
    );
  };
};
