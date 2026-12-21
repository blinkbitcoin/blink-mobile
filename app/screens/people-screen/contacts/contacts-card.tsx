import { gql } from '@apollo/client';
import { BlinkIconButton } from '@app/components/atomic/blink-icon-button';
import { BlinkSecondaryButton } from '@app/components/atomic/blink-secondary-button';
import {
  type ContactsCardQuery,
  type UserContact,
  useContactsCardQuery,
} from '@app/graphql/generated';
import { useIsAuthed } from '@app/graphql/is-authed-context';
import { useAppConfig } from '@app/hooks';
import { useAccountRegistry } from '@app/hooks/use-account-registry';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { PeopleStackParamList, RootStackParamList } from '@app/navigation/stack-param-lists';
import { radius } from '@app/rne-theme/radius';
import { listContacts as bridgeListContacts } from '@app/self-custodial/bridge';
import { sdkContactToUserContact } from '@app/self-custodial/mappers/contact';
import { useSelfCustodialWallet } from '@app/self-custodial/providers/wallet';
import { AccountType } from '@app/types/wallet';
import { toastShow } from '@app/utils/toast';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { makeStyles, Text } from '@rn-vui/themed';
import React, { useMemo } from 'react';
import { ActivityIndicator, View } from 'react-native';

const RECENT_CONTACTS_LIMIT = 3;

gql`
  query ContactsCard {
    me {
      id
      contacts {
        id
        handle
        username
        alias
        transactionsCount
      }
    }
  }
`;

const Contact = ({
  contact,
  isSelfCustodial,
}: {
  contact: UserContact;
  isSelfCustodial: boolean;
}) => {
  const styles = useStyles();
  const { LL } = useI18nContext();
  const navigation = useNavigation<NativeStackNavigationProp<PeopleStackParamList>>();
  const rootNavigation = navigation.getParent<NativeStackNavigationProp<RootStackParamList>>();
  const {
    appConfig: {
      blinkInstance: { lnAddressHostname },
    },
  } = useAppConfig();

  const handle = contact?.handle?.trim() ?? '';
  const displayHandle =
    isSelfCustodial || !handle || handle.includes('@') ? handle : `${handle}@${lnAddressHostname}`;

  return (
    <View style={styles.contactContainer}>
      <Text type="p1">{displayHandle}</Text>
      <BlinkIconButton
        accessibilityLabel={LL.common.send()}
        onPress={() =>
          rootNavigation.navigate('sendBitcoinDestination', {
            username: contact.handle,
          })
        }
        name="send"
        size="medium"
        iconOnly
      />
    </View>
  );
};

export const ContactsCard = () => {
  const styles = useStyles();

  const { LL } = useI18nContext();

  const isAuthed = useIsAuthed();
  const { activeAccount } = useAccountRegistry();
  const { sdk } = useSelfCustodialWallet();
  const isSelfCustodial = activeAccount?.type === AccountType.SelfCustodial;
  const navigation = useNavigation<NativeStackNavigationProp<PeopleStackParamList>>();

  const [selfCustodialContacts, setSelfCustodialContacts] = React.useState<UserContact[]>([]);
  const [selfCustodialLoading, setSelfCustodialLoading] = React.useState(false);

  useFocusEffect(
    React.useCallback(() => {
      if (!isSelfCustodial || !sdk) return undefined;
      let cancelled = false;
      setSelfCustodialLoading(true);
      bridgeListContacts(sdk, { limit: RECENT_CONTACTS_LIMIT })
        .then((sdkContacts) => {
          if (cancelled) return;
          setSelfCustodialContacts(sdkContacts.map(sdkContactToUserContact));
        })
        .finally(() => {
          if (!cancelled) setSelfCustodialLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }, [isSelfCustodial, sdk]),
  );

  const {
    loading: gqlLoading,
    data,
    error,
  } = useContactsCardQuery({
    skip: !isAuthed || isSelfCustodial,
    fetchPolicy: 'cache-and-network',
  });

  if (error && !isSelfCustodial) {
    toastShow({ message: error.message, LL });
  }

  const loading = isSelfCustodial ? selfCustodialLoading : gqlLoading;

  const contacts = useMemo(() => {
    if (isSelfCustodial) return selfCustodialContacts;

    return data ? getFrequentContacts(data) : [];
  }, [isSelfCustodial, selfCustodialContacts, data]);

  return (
    <View style={styles.container}>
      <View>
        <View style={styles.contacts}>
          <Text type="h2">
            {isSelfCustodial ? LL.PeopleScreen.allContacts() : LL.PeopleScreen.frequentContacts()}
          </Text>
        </View>
        <View style={[styles.separator, styles.spaceTop]}></View>
      </View>
      {loading ? (
        <ActivityIndicator />
      ) : contacts.length === 0 ? (
        <Text type="p2">{LL.PeopleScreen.noContactsTitle()}</Text>
      ) : (
        <>
          <View style={styles.contactsOuterContainer}>
            {contacts.map((contact) => (
              <Contact
                key={contact.id}
                contact={contact as UserContact}
                isSelfCustodial={isSelfCustodial}
              />
            ))}
          </View>
          <BlinkSecondaryButton
            title={LL.PeopleScreen.viewAllContacts()}
            onPress={() => navigation.navigate('allContacts')}
          />
        </>
      )}
    </View>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  container: {
    backgroundColor: colors.surfaceInteractive,
    display: 'flex',
    flexDirection: 'column',
    marginBottom: 20,
    borderRadius: radius.default,
    padding: 12,
    justifyContent: 'center',
    rowGap: 14,
  },
  contacts: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  separator: {
    height: 1,
    backgroundColor: colors.neutral,
  },
  spaceTop: {
    marginTop: 8,
  },
  textCenter: {
    textAlign: 'center',
  },
  contactsOuterContainer: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: 10,
  },
  contactContainer: {
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 3,
  },
}));

// ---- HELPERS ----
const getFrequentContacts = (data: ContactsCardQuery) => {
  // Extract the contacts
  const _contacts = data?.me?.contacts || [];
  const contacts = [..._contacts]; // Convert from readyonlyarray to regular array

  // Sort contacts by the `transactionsCount` in descending order
  contacts.sort((a, b) => {
    return b.transactionsCount - a.transactionsCount;
  });

  // return top 3
  return contacts.slice(0, 3);
};
