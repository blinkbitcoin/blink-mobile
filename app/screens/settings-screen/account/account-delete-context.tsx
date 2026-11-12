import { useI18nContext } from '@app/i18n/i18n-react';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import { createContext, type PropsWithChildren, useContext, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

type AccountDeleteContextType = {
  setAccountIsBeingDeleted: React.Dispatch<React.SetStateAction<boolean>>;
};

const AccountDeleteContext = createContext<AccountDeleteContextType>({
  setAccountIsBeingDeleted: () => {},
});

export const AccountDeleteContextProvider: React.FC<PropsWithChildren> = ({ children }) => {
  const styles = useStyles();
  const {
    theme: { colors },
  } = useTheme();

  const { LL } = useI18nContext();

  const [accountIsBeingDeleted, setAccountIsBeingDeleted] = useState(false);

  const Loading = (
    <View style={styles.center}>
      <ActivityIndicator />
      <Text type="p2" color={colors.textMuted}>
        {LL.AccountScreen.accountBeingDeleted()}
      </Text>
    </View>
  );

  return (
    <AccountDeleteContext.Provider value={{ setAccountIsBeingDeleted }}>
      {accountIsBeingDeleted ? Loading : children}
    </AccountDeleteContext.Provider>
  );
};

export const useAccountDeleteContext = () => useContext(AccountDeleteContext);

const useStyles = makeStyles(() => ({
  center: {
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    rowGap: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
}));
