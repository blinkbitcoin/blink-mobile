import { Screen } from '@app/components/screen';
import { makeStyles } from '@rn-vui/themed';
import type React from 'react';
import { ScrollView, View } from 'react-native';

type OnboardingScreenLayoutProps = {
  children: React.ReactNode;
  footer?: React.ReactNode;
  scrollable?: boolean;
  keyboardShouldPersistTaps?: 'handled' | 'always' | 'never';
  /** Add when the screen has no navigation header, so the top safe-area inset applies. */
  headerless?: boolean;
};

export const OnboardingScreenLayout: React.FC<OnboardingScreenLayoutProps> = ({
  children,
  footer,
  scrollable = false,
  keyboardShouldPersistTaps,
  headerless = false,
}) => {
  const styles = useStyles();
  const headerShown = headerless ? false : undefined;

  const content = scrollable ? (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps={keyboardShouldPersistTaps}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={styles.body}>{children}</View>
  );

  return (
    <Screen preset="fixed" headerShown={headerShown}>
      <View style={styles.container}>
        {content}
        {footer && <View style={styles.footer}>{footer}</View>}
      </View>
    </Screen>
  );
};

const useStyles = makeStyles(() => ({
  container: {
    flex: 1,
    justifyContent: 'space-between',
  },
  body: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 20,
  },
  footer: {
    gap: 10,
    paddingHorizontal: 20,
    paddingBottom: 20,
    paddingTop: 10,
  },
}));
