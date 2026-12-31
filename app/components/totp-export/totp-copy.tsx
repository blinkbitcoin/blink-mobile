import { BlinkIcon } from '@app/components/atomic/blink-icon';
import { useClipboard } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import { radius } from '@app/rne-theme/radius';
import { testProps } from '@app/utils/testProps';
import Clipboard from '@react-native-clipboard/clipboard';
import { makeStyles, Text, useTheme } from '@rn-vui/themed';
import type React from 'react';
import { useCallback, useEffect, useRef } from 'react';
import { TouchableOpacity } from 'react-native';

type Props = {
  secret: string;
  /** Outlined in the primary colour where copying the key is the step to take. */
  isHighlighted?: boolean;
  /** Told after each copy, for a screen that reports it. */
  onCopy?: () => void;
};

type StyleProps = {
  isHighlighted: boolean;
};

/** The key as an authenticator app takes it: whole, without the spaces it may be shown
 *  or typed with. */
export const compactSetupKey = (secret: string): string => secret.replace(/\s/g, '');

type AuthenticatorAccount = { id: string; username?: string | null };

/** The name the authenticator's entry and the key's backup give the account, so the two
 *  always match: its username, or its user id for an account without one. */
export const authenticatorAccountLabel = ({ id, username }: AuthenticatorAccount): string =>
  username || id;

/** An authenticator's setup key, copied whole with a tap on the field or its icon. */
export const CopySecretComponent: React.FC<Props> = ({ secret, isHighlighted = false, onCopy }) => {
  const { LL } = useI18nContext();
  /** No timed clear: clearing reads the clipboard back first, and the user has by then
   *  copied the code their authenticator made, so iOS would stop the registration with
   *  a paste permission prompt naming the authenticator app. */
  const { copyToClipboard } = useClipboard();
  /** The key would otherwise sit in the clipboard, and in whatever the system hands it
   *  on to, long after the registration, and it is the one string that recreates the
   *  second factor. So once the field is gone, a copy it made is wiped blind: a write
   *  alone raises no paste prompt, and whatever was copied after it goes too. A
   *  keyboard's own clipboard history keeps what it already took. */
  const hasCopiedRef = useRef(false);
  useEffect(
    () => () => {
      if (hasCopiedRef.current) Clipboard.setString('');
    },
    [],
  );
  const styles = useStyles({ isHighlighted });
  const {
    theme: { colors },
  } = useTheme();

  const handleCopy = useCallback(() => {
    copyToClipboard({
      content: compactSetupKey(secret),
      message: LL.CopySecretComponent.toastMessage(),
    });
    hasCopiedRef.current = true;
    onCopy?.();
  }, [copyToClipboard, secret, LL, onCopy]);

  return (
    <TouchableOpacity
      style={styles.field}
      onPress={handleCopy}
      activeOpacity={0.7}
      accessibilityRole="button"
      {...testProps('setup-key-copy')}
      accessibilityLabel={LL.CopySecretComponent.button()}
    >
      <Text type="p3" style={styles.key} numberOfLines={1} ellipsizeMode="middle">
        {secret}
      </Text>
      <BlinkIcon name="copy-paste" size={20} color={colors.accent} />
    </TouchableOpacity>
  );
};

const useStyles = makeStyles(({ colors }, { isHighlighted }: StyleProps) => ({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 48,
    paddingLeft: 14,
    paddingRight: 10,
    borderRadius: radius.default,
    borderWidth: 1,
    borderColor: isHighlighted ? colors.accent : colors.transparent,
    backgroundColor: colors.surfaceInteractive,
  },
  key: {
    flex: 1,
    lineHeight: 20,
    color: colors.textOnBackground,
  },
}));
