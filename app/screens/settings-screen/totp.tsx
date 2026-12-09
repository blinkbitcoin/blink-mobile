import { gql } from '@apollo/client';
import { BlinkIconButton } from '@app/components/atomic/blink-icon-button';
import { useSettingsScreenQuery, useUserTotpDeleteMutation } from '@app/graphql/generated';
import { useAccountRegistry } from '@app/hooks/use-account-registry';
import { useI18nContext } from '@app/i18n/i18n-react';
import type { RootStackParamList } from '@app/navigation/stack-param-lists';
import { AccountType } from '@app/types/wallet';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type React from 'react';
import { useState } from 'react';
import { Alert } from 'react-native';

import { SettingsRow } from './row';

gql`
  mutation userTotpDelete {
    userTotpDelete {
      errors {
        message
      }
      me {
        id
        phone
        totpEnabled
        email {
          address
          verified
        }
      }
    }
  }
`;

export const TotpSetting: React.FC = () => {
  const { LL } = useI18nContext();
  const { navigate } = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { activeAccount } = useAccountRegistry();

  const [spinner, setSpinner] = useState(false);

  const {
    data,
    loading,
    refetch: refetchTotpSettings,
  } = useSettingsScreenQuery({ fetchPolicy: 'cache-only' });
  const [totpDeleteMutation] = useUserTotpDeleteMutation();

  if (activeAccount?.type === AccountType.SelfCustodial) return null;

  const totpEnabled = Boolean(data?.me?.totpEnabled);

  const totpDelete = async () => {
    Alert.alert(
      LL.AccountScreen.totpDeleteAlertTitle(),
      LL.AccountScreen.totpDeleteAlertContent(),
      [
        { text: LL.common.cancel(), onPress: () => {} },
        {
          text: LL.common.ok(),
          onPress: async () => {
            setSpinner(true);

            try {
              const res = await totpDeleteMutation();
              await refetchTotpSettings();
              setSpinner(false);

              if (res.data?.userTotpDelete?.me?.totpEnabled === false) {
                Alert.alert(LL.AccountScreen.totpDeactivated());
              } else {
                // biome-ignore lint/suspicious/noConsole: deliberate diagnostic of the server's TOTP-delete errors; the spec pins this log
                console.log(res.data?.userTotpDelete.errors);
                Alert.alert(LL.common.error(), res.data?.userTotpDelete?.errors[0]?.message);
              }
            } catch {
              Alert.alert(LL.common.error());
            }
          },
        },
      ],
    );
  };

  return (
    <SettingsRow
      loading={loading}
      spinner={spinner}
      title={LL.AccountScreen.totp()}
      subtitle={totpEnabled ? LL.common.enabled() : undefined}
      leftBlinkIcon="lock-closed"
      action={
        totpEnabled
          ? null
          : () => {
              navigate('totpRegistrationInitiate');
            }
      }
      rightIcon={
        totpEnabled ? (
          <BlinkIconButton
            accessibilityLabel={LL.common.close()}
            name="close"
            size="medium"
            onPress={totpDelete}
          />
        ) : undefined
      }
    />
  );
};
