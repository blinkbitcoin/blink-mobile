import { SecurityScoreCard } from '@app/components/security-score-card';
import { computeSecurityScore, deviceSecuritySignals } from '@app/hooks/use-security-score';
import theme from '@app/rne-theme/theme';
import { selfCustodialSecuritySignals } from '@app/self-custodial/hooks/use-security-signals';
import type { BackupMethod } from '@app/self-custodial/providers/backup-state';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { type StyleProp, StyleSheet, type TextStyle } from 'react-native';
import type { TestInstance as ReactTestInstance } from 'test-renderer';

const renderWithTheme = async (component: React.ReactElement) =>
  render(<ThemeProvider theme={theme}>{component}</ThemeProvider>);

const flexShrinkOf = (node: ReactTestInstance) =>
  StyleSheet.flatten(node.props.style as StyleProp<TextStyle>)?.flexShrink;

const mockOnSignalPress = jest.fn();

// Stands in for the progress bar with a host element carrying the props the
// card handed it.
jest.mock('@app/components/segmented-progress-bar', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    SegmentedProgressBar: (props: Record<string, unknown>) => (
      <View testID="segmented-progress-bar" {...props} />
    ),
  };
});

jest.mock('@app/i18n/i18n-react', () => ({
  useI18nContext: () => ({
    LL: {
      SecurityScreen: {
        securityScore: {
          title: ({ done, total }: { done: number; total: number }) =>
            `Security score ${done}/${total}`,
          levelLow: () => 'low',
          levelMedium: () => 'medium',
          levelHigh: () => 'high',
          set: () => 'Set',
          enabled: () => 'Enabled',
          signals: {
            cloudBackup: () => 'Cloud backup',
            manualBackup: () => 'Manual backup',
            appLock: () => 'Biometrics/PIN',
            hideBalance: () => 'Hide balance',
          },
        },
      },
    },
  }),
}));

// Fixtures come from the real signal builders + scorer, so done/total/level can
// never disagree with the signal list the way hand-written literals could.
const score = ({
  completedMethods = [] as BackupMethod[],
  isAppLockEnabled = false,
  isHideBalanceEnabled = false,
} = {}) =>
  computeSecurityScore([
    ...selfCustodialSecuritySignals(completedMethods),
    ...deviceSecuritySignals(
      { isBiometricsEnabled: isAppLockEnabled, isPinEnabled: false },
      isHideBalanceEnabled,
    ),
  ]);

describe('SecurityScoreCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the score in the header without spelling out the level', async () => {
    const { getByText, queryByText } = await renderWithTheme(
      <SecurityScoreCard score={score()} onSignalPress={mockOnSignalPress} />,
    );

    expect(getByText('Security score 0/4')).toBeTruthy();
    expect(queryByText(/low/)).toBeNull();
  });

  /** The level only reaches sighted users through the icon and the colour. */
  it("names the level in the header's accessibility label", async () => {
    const { getByLabelText } = await renderWithTheme(
      <SecurityScoreCard score={score()} onSignalPress={mockOnSignalPress} />,
    );

    expect(getByLabelText('Security score 0/4 - low')).toBeTruthy();
  });

  it('shows Set on an undone signal and reports presses', async () => {
    const { getByTestId, getAllByText } = await renderWithTheme(
      <SecurityScoreCard score={score()} onSignalPress={mockOnSignalPress} />,
    );

    expect(getAllByText('Set')).toHaveLength(4);
    await fireEvent.press(getByTestId('security-score-manualBackup'));

    expect(mockOnSignalPress).toHaveBeenCalledWith('manualBackup');
  });

  /** Inert, but not announced as dimmed: a satisfied signal is not a control
   *  the user is barred from. */
  it('renders a done toggle-backed signal as Enabled and inert', async () => {
    const { getByTestId, getByText } = await renderWithTheme(
      <SecurityScoreCard
        score={score({ isAppLockEnabled: true })}
        onSignalPress={mockOnSignalPress}
      />,
    );

    expect(getByText('Enabled')).toBeTruthy();
    await fireEvent.press(getByTestId('security-score-appLock'));

    expect(mockOnSignalPress).not.toHaveBeenCalled();
    expect(getByTestId('security-score-appLock').props.accessibilityState?.disabled).toBeFalsy();
  });

  it('switches the header to the high state at full score', async () => {
    const { getByLabelText, queryByText } = await renderWithTheme(
      <SecurityScoreCard
        score={score({
          completedMethods: ['cloud', 'manual'],
          isAppLockEnabled: true,
          isHideBalanceEnabled: true,
        })}
        onSignalPress={mockOnSignalPress}
      />,
    );

    expect(getByLabelText('Security score 4/4 - high')).toBeTruthy();
    expect(queryByText('Set')).toBeNull();
  });

  it('keeps a done backup signal pressable, so backups stay re-triggerable (#3828)', async () => {
    const { getByTestId } = await renderWithTheme(
      <SecurityScoreCard
        score={score({ completedMethods: ['cloud'] })}
        onSignalPress={mockOnSignalPress}
      />,
    );

    await fireEvent.press(getByTestId('security-score-cloudBackup'));

    expect(mockOnSignalPress).toHaveBeenCalledWith('cloudBackup');
  });

  it('tracks the score with a progress bar under the card', async () => {
    await renderWithTheme(
      <SecurityScoreCard
        score={score({ completedMethods: ['manual'], isAppLockEnabled: true })}
        onSignalPress={mockOnSignalPress}
      />,
    );

    expect(screen.getByTestId('segmented-progress-bar').props).toMatchObject({
      total: 4,
      filled: 2,
    });
  });

  /** The status word already carries the state; a second glyph beside it was
   *  design noise, and the header icon is the only one the card renders. */
  it('marks a done signal with the status word alone, no row icon', async () => {
    await renderWithTheme(
      <SecurityScoreCard
        score={score({ isAppLockEnabled: true })}
        onSignalPress={mockOnSignalPress}
      />,
    );

    // Every GaloyIcon puts an `icon-<name>` testID on the icon it renders.
    expect(
      screen.container.queryAll((node) => String(node.props.testID).startsWith('icon-')),
    ).toHaveLength(1);
  });

  /** Enlarged system text must wrap inside the row instead of running into the
   *  status word that shares the line with it. */
  it('lets the header and the signal labels wrap rather than collide', async () => {
    const { getByText } = await renderWithTheme(
      <SecurityScoreCard score={score()} onSignalPress={mockOnSignalPress} />,
    );

    expect(flexShrinkOf(getByText('Security score 0/4'))).toBe(1);
    expect(flexShrinkOf(getByText('Biometrics/PIN'))).toBe(1);
  });
});
