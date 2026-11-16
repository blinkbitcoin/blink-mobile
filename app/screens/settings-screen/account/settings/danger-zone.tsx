import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { AccountLevel, useLevel } from '@app/graphql/level-context';
import { useAccountRegistry } from '@app/hooks/use-account-registry';
import { useI18nContext } from '@app/i18n/i18n-react';
import { AccountType } from '@app/types/wallet';
import { makeStyles, Text } from '@rn-vui/themed';
import type React from 'react';
import { useState } from 'react';
import { TouchableOpacity, View } from 'react-native';

import { DeleteAccount } from '../../self-custodial/delete-account';

import { Delete } from './delete';
import { LogOut } from './logout';

export const DangerZoneSettings: React.FC = () => {
  const { LL } = useI18nContext();
  const styles = useStyles();

  const [expanded, setExpanded] = useState(false);

  const { currentLevel, isAtLeastLevelOne, isAtLeastLevelZero } = useLevel();
  const { activeAccount } = useAccountRegistry();
  const isSelfCustodial = activeAccount?.type === AccountType.SelfCustodial;

  if (!isSelfCustodial && !isAtLeastLevelZero) return null;

  return (
    <View style={styles.verticalSpacing}>
      <TouchableOpacity style={styles.titleStyle} onPress={() => setExpanded(!expanded)}>
        <BlinkIcon name={expanded ? 'caret-down' : 'caret-right'} size={20} />
        <Text type="p2" bold>
          {LL.AccountScreen.dangerZone()}
        </Text>
      </TouchableOpacity>
      {isSelfCustodial
        ? expanded && <DeleteAccount />
        : expanded && (
            <>
              {isAtLeastLevelOne && <LogOut />}
              {currentLevel !== AccountLevel.NonAuth && <Delete />}
            </>
          )}
    </View>
  );
};

const useStyles = makeStyles(() => ({
  verticalSpacing: {
    marginTop: 5,
    display: 'flex',
    flexDirection: 'column',
    rowGap: 10,
  },
  titleStyle: {
    display: 'flex',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
}));
