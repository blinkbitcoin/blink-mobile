import { gql } from '@apollo/client';
import { BlinkIcon, type IconNamesType } from '@app/components/atomic/blink-icon';
import { Switch } from '@app/components/atomic/switch';
import { Screen } from '@app/components/screen';
import {
  type AccountDisableNotificationCategoryMutation,
  type AccountEnableNotificationCategoryMutation,
  NotificationChannel,
  type NotificationSettings,
  useAccountDisableNotificationCategoryMutation,
  useAccountEnableNotificationCategoryMutation,
  useNotificationSettingsQuery,
} from '@app/graphql/generated';
import { useIsAuthed } from '@app/graphql/is-authed-context';
import { useI18nContext } from '@app/i18n/i18n-react';
import { radius } from '@app/rne-theme/radius';
import { MAX_FONT_SIZE_MULTIPLIER } from '@app/rne-theme/text-scaling';
import {
  toastSplashSetting,
  useSplashSettings,
} from '@app/screens/receive-bitcoin-screen/incoming-transaction-splash/use-splash-settings';
import { logIncomingTransactionSplashOptedOut } from '@app/utils/analytics';
import { ListItem, makeStyles, Text } from '@rn-vui/themed';
import * as React from 'react';
import { Keyboard, TextInput, type TextInputInstance } from 'react-native';
import { SettingsGroup } from './group';

gql`
  query notificationSettings {
    me {
      id
      defaultAccount {
        id
        notificationSettings {
          push {
            enabled
            disabledCategories
          }
        }
      }
    }
  }

  mutation accountEnableNotificationChannel(
    $input: AccountEnableNotificationChannelInput!
  ) {
    accountEnableNotificationChannel(input: $input) {
      errors {
        message
      }
      account {
        id
        notificationSettings {
          push {
            enabled
            disabledCategories
          }
        }
      }
    }
  }

  mutation accountDisableNotificationChannel(
    $input: AccountDisableNotificationChannelInput!
  ) {
    accountDisableNotificationChannel(input: $input) {
      errors {
        message
      }
      account {
        id
        notificationSettings {
          push {
            enabled
            disabledCategories
          }
        }
      }
    }
  }

  mutation accountEnableNotificationCategory(
    $input: AccountEnableNotificationCategoryInput!
  ) {
    accountEnableNotificationCategory(input: $input) {
      errors {
        message
      }
      account {
        id
        notificationSettings {
          push {
            enabled
            disabledCategories
          }
        }
      }
    }
  }

  mutation accountDisableNotificationCategory(
    $input: AccountDisableNotificationCategoryInput!
  ) {
    accountDisableNotificationCategory(input: $input) {
      errors {
        message
      }
      account {
        id
        notificationSettings {
          push {
            enabled
            disabledCategories
          }
        }
      }
    }
  }
`;

export const NotificationCategories = {
  Payments: 'Payments',
  Circles: 'Circles',
  Price: 'Price',
  Marketing: 'Marketing',
} as const;

const CategoryIcons: Record<NotificationCategoryType, IconNamesType> = {
  Payments: 'receive',
  Circles: 'people',
  Price: 'graph',
  Marketing: 'upgrade',
};

type NotificationCategoryType =
  (typeof NotificationCategories)[keyof typeof NotificationCategories];

export const NotificationSettingsScreen: React.FC = () => {
  const { LL } = useI18nContext();
  const styles = useStyles();

  const isAuthed = useIsAuthed();
  const { data } = useNotificationSettingsQuery({
    fetchPolicy: 'cache-first',
    skip: !isAuthed,
  });

  const accountId = data?.me?.defaultAccount?.id;
  const notificationSettings = data?.me?.defaultAccount?.notificationSettings;

  const [enableNotificationCategory] = useAccountEnableNotificationCategoryMutation({
    optimisticResponse:
      accountId && notificationSettings
        ? (vars) =>
            optimisticEnableCategoryResponse({
              notificationSettings,
              accountId,
              category: vars.input.category,
            })
        : undefined,
  });

  const [disableNotificationCategory] = useAccountDisableNotificationCategoryMutation({
    optimisticResponse:
      accountId && notificationSettings
        ? (vars) =>
            optimisticDisableCategoryResponse({
              notificationSettings,
              accountId,
              category: vars.input.category,
            })
        : undefined,
  });

  const pushNotificationCategoryEnabled = (category: NotificationCategoryType) => {
    return !notificationSettings?.push.disabledCategories.includes(category);
  };

  const toggleCategory = async (
    category: string,
    enabled: boolean,
    channel: NotificationChannel,
  ) => {
    if (enabled) {
      await enableNotificationCategory({
        variables: {
          input: {
            category,
            channel,
          },
        },
      });
    } else {
      await disableNotificationCategory({
        variables: {
          input: {
            category,
            channel,
          },
        },
      });
    }
  };

  const categoriesArray = Object.values(NotificationCategories);

  // SettingsGroup takes zero-prop render functions; each one closes over its
  // category and this render's settings.
  const pushNotificationSettings: React.FC[] = categoriesArray.map((category) => () => (
    <NotificationRow
      category={category}
      title={LL.NotificationSettingsScreen.notificationCategories[category].title()}
      enabled={pushNotificationCategoryEnabled(category)}
      onToggle={toggleCategory}
    />
  ));

  return (
    <Screen style={styles.container} preset="scroll">
      <SettingsGroup items={pushNotificationSettings} />
      <SettingsGroup
        name={LL.NotificationSettingsScreen.splashGroup()}
        items={[SplashToggleRow, SplashMinimumRow]}
      />
    </Screen>
  );
};

type NotificationRowProps = {
  category: NotificationCategoryType;
  title: string;
  enabled: boolean;
  onToggle: (category: string, enabled: boolean, channel: NotificationChannel) => Promise<void>;
};

const NotificationRow: React.FC<NotificationRowProps> = ({
  category,
  title,
  enabled,
  onToggle,
}) => {
  const styles = useStyles();
  return (
    <ListItem containerStyle={styles.listItemContainer}>
      <BlinkIcon accessible={false} name={CategoryIcons[category]} size={24} />
      <ListItem.Content>
        {/** Its switch carries the title for a screen reader, which would else read it twice. */}
        <ListItem.Title accessibilityElementsHidden importantForAccessibility="no">
          <Text type="p2">{title}</Text>
        </ListItem.Title>
      </ListItem.Content>
      <Switch
        value={enabled}
        onValueChange={(value) => onToggle(category, value, NotificationChannel.Push)}
        accessibilityLabel={title}
      />
    </ListItem>
  );
};

export const SplashToggleRow: React.FC = () => {
  const { LL } = useI18nContext();
  const styles = useStyles();
  const { enabled, setEnabled } = useSplashSettings();

  return (
    <ListItem containerStyle={styles.listItemContainer}>
      <BlinkIcon accessible={false} name="receive" size={24} />
      <ListItem.Content>
        <ListItem.Title accessibilityElementsHidden importantForAccessibility="no">
          <Text type="p2">{LL.NotificationSettingsScreen.incomingTransactionSplash()}</Text>
        </ListItem.Title>
      </ListItem.Content>
      <Switch
        value={enabled}
        onValueChange={(value) => {
          setEnabled(value);
          toastSplashSetting({ enabled: value, LL });
          if (!value) logIncomingTransactionSplashOptedOut({ source: 'settings' });
        }}
        accessibilityLabel={LL.NotificationSettingsScreen.incomingTransactionSplash()}
      />
    </ListItem>
  );
};

/** A whole number of sats, or null for text that is not one. */
const toMinimum = (text: string): number | null => {
  const value = Number.parseInt(text, 10);
  return Number.isFinite(value) && value >= 0 ? value : null;
};

/** `SettingsGroup` also calls each row as a plain function to drop the null ones, so
 *  these hooks run as the group's own too. Every hook must come before the early return. */
export const SplashMinimumRow: React.FC = () => {
  const { LL } = useI18nContext();
  const styles = useStyles();
  const { enabled, minSats, setMinSats } = useSplashSettings();
  const [draft, setDraft] = React.useState(String(minSats));
  /** The text when the field took focus, or null while it has none. */
  const focusedDraft = React.useRef<string | null>(null);

  /** Remote config can resolve after the screen opens: follow it, but never over a
   *  value being typed, and never by writing it back as the user's own. */
  React.useEffect(() => {
    if (focusedDraft.current === null) setDraft(String(minSats));
  }, [minSats]);

  /** Leaving the screen mid-edit (Android back) unmounts the field before its end-editing
   *  event reaches it: what was typed is saved here instead of lost. */
  const latest = React.useRef({ draft, minSats, setMinSats });
  React.useLayoutEffect(() => {
    latest.current = { draft, minSats, setMinSats };
  }, [draft, minSats, setMinSats]);
  React.useEffect(
    () => () => {
      const started = focusedDraft.current;
      const { draft: typed, minSats: saved, setMinSats: save } = latest.current;
      if (started === null || typed === started) return;
      const value = toMinimum(typed);
      if (value !== null && value !== saved) save(value);
    },
    [],
  );

  const commit = () => {
    const untouched = draft === focusedDraft.current;
    focusedDraft.current = null;
    /** Focused and left as it was: whatever remote config settled on in between stands. */
    if (untouched) {
      setDraft(String(minSats));
      return;
    }
    const value = toMinimum(draft);
    if (value !== null) {
      if (value !== minSats) setMinSats(value);
      return;
    }
    setDraft(String(minSats));
  };

  const inputRef = React.useRef<TextInputInstance>(null);

  React.useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidHide', () => inputRef.current?.blur());
    return () => sub.remove();
  }, []);

  if (!enabled) return null;

  return (
    <ListItem containerStyle={styles.listItemContainer}>
      <ListItem.Content>
        <ListItem.Title>
          <Text type="p2">{LL.NotificationSettingsScreen.splashMinimum()}</Text>
        </ListItem.Title>
      </ListItem.Content>
      <TextInput
        ref={inputRef}
        style={styles.minimumInput}
        value={draft}
        onChangeText={setDraft}
        onFocus={() => {
          focusedDraft.current = draft;
        }}
        onEndEditing={commit}
        keyboardType="number-pad"
        returnKeyType="done"
        selectTextOnFocus
        maxFontSizeMultiplier={MAX_FONT_SIZE_MULTIPLIER}
        /* The title beside it is a sibling: without a name of its own the field reads
           as a bare number. */
        accessibilityLabel={LL.NotificationSettingsScreen.splashMinimum()}
      />
    </ListItem>
  );
};

const useStyles = makeStyles(({ colors }) => ({
  container: {
    paddingHorizontal: 20,
    paddingVertical: 20,
    gap: 20,
  },
  listItemContainer: {
    backgroundColor: colors.transparent,
  },
  minimumInput: {
    minWidth: 72,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radius.default,
    backgroundColor: colors.surfaceInteractive,
    color: colors.textOnBackground,
    fontSize: 16,
    textAlign: 'right',
  },
}));

const optimisticEnableCategoryResponse = ({
  notificationSettings,
  accountId,
  category,
}: {
  notificationSettings: NotificationSettings;
  accountId: string;
  category: string;
}) => {
  return {
    accountEnableNotificationCategory: {
      account: {
        id: accountId,
        notificationSettings: {
          push: {
            enabled: true,
            disabledCategories: notificationSettings.push.disabledCategories.filter(
              (c) => c !== category,
            ),
            __typename: 'NotificationChannelSettings',
          },
          __typename: 'NotificationSettings',
        },
        __typename: 'ConsumerAccount',
      },
      errors: [],
      __typename: 'AccountUpdateNotificationSettingsPayload',
    },
    __typename: 'Mutation',
  } as AccountEnableNotificationCategoryMutation;
};

const optimisticDisableCategoryResponse = ({
  notificationSettings,
  accountId,
  category,
}: {
  notificationSettings: NotificationSettings;
  accountId: string;
  category: string;
}) => {
  return {
    accountDisableNotificationCategory: {
      account: {
        id: accountId,
        notificationSettings: {
          push: {
            enabled: true,
            disabledCategories: [...notificationSettings.push.disabledCategories, category],
            __typename: 'NotificationChannelSettings',
          },
          __typename: 'NotificationSettings',
        },
        __typename: 'ConsumerAccount',
      },
      errors: [],
      __typename: 'AccountUpdateNotificationSettingsPayload',
    },
    __typename: 'Mutation',
  } as AccountDisableNotificationCategoryMutation;
};
