import type { UserContact } from '@app/graphql/generated';
import { useContacts } from '@app/hooks/use-contacts';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';

import { unifiedContactToUserContact } from '../mappers/contact';

export const useSelfCustodialContactList = (enabled: boolean): UserContact[] => {
  const adapter = useContacts();
  const adapterRef = useRef(adapter);
  useEffect(() => {
    adapterRef.current = adapter;
  }, [adapter]);

  const [contacts, setContacts] = useState<UserContact[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (!enabled) return undefined;
      let cancelled = false;
      adapterRef.current.list().then((result) => {
        if (cancelled) return;
        setContacts(result.contacts.map(unifiedContactToUserContact));
      });
      return () => {
        cancelled = true;
      };
    }, [enabled]),
  );

  return contacts;
};
