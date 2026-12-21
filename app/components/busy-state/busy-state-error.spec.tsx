import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet } from 'react-native';

// The glyph and the buttons as host elements: which one rendered, with what.
jest.mock('@app/components/atomic/blink-icon', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    BlinkIcon: (props: Record<string, unknown>) => <View testID="glyph" {...props} />,
  };
});
jest.mock('@app/components/atomic/blink-primary-button', () => {
  const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    BlinkPrimaryButton: ({ title, onPress, testID }: Record<string, never>) => (
      <Pressable testID={testID} onPress={onPress} accessibilityHint="primary">
        <Text>{title}</Text>
      </Pressable>
    ),
  };
});
jest.mock('@app/components/atomic/blink-secondary-button', () => {
  const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    BlinkSecondaryButton: ({ title, onPress, testID }: Record<string, never>) => (
      <Pressable testID={testID} onPress={onPress} accessibilityHint="secondary">
        <Text>{title}</Text>
      </Pressable>
    ),
  };
});

// eslint-disable-next-line import/first
import {
  type BusyStateError,
  BusyStateErrorView,
} from '@app/components/busy-state/busy-state-error';
// eslint-disable-next-line import/first
import { CHIP_GLYPH_SIZE, SCREEN_PADDING } from '@app/components/busy-state/config';

loadLocale('en');
const LL = i18nObject('en');

const renderError = (error: BusyStateError) =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">
        <BusyStateErrorView error={error} />
      </TypesafeI18n>
    </ThemeProvider>,
  );

const buttons = () =>
  screen.container
    .queryAll((node) => typeof node.props.accessibilityHint === 'string' && node.type === 'View')
    .map((node) => [node.props.testID, node.props.accessibilityHint]);

describe('BusyStateErrorView', () => {
  let announce: jest.SpyInstance;

  beforeEach(() => {
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation();
  });

  afterEach(() => {
    announce.mockRestore();
  });

  it('shows the alert glyph in the error colour with the title and body', async () => {
    await renderError({ title: 'Failed', body: 'Try again later', onClose: jest.fn() });

    expect(screen.getByTestId('glyph', { includeHiddenElements: true }).props).toMatchObject({
      name: 'alert',
      size: CHIP_GLYPH_SIZE,
      color: light.error,
    });
    expect(screen.getByTestId('busy-state-error-title')).toHaveTextContent('Failed');
    expect(screen.getByTestId('busy-state-error-body')).toHaveTextContent('Try again later');
  });

  it('stacks Try Again, Back and Close in that order, the first one primary', async () => {
    await renderError({
      title: 'Failed',
      onRetry: jest.fn(),
      onBack: jest.fn(),
      onClose: jest.fn(),
    });

    expect(buttons()).toEqual([
      ['busy-state-retry', 'primary'],
      ['busy-state-back', 'secondary'],
      ['busy-state-close', 'secondary'],
    ]);
    expect(screen.getByText(LL.common.tryAgain())).toBeTruthy();
    expect(screen.getByText(LL.common.back())).toBeTruthy();
    expect(screen.getByText(LL.common.close())).toBeTruthy();
  });

  it('makes the first exit primary when there is no retry', async () => {
    await renderError({ title: 'Failed', onClose: jest.fn() });

    expect(buttons()).toEqual([['busy-state-close', 'primary']]);
  });

  it('calls the handler of the button pressed', async () => {
    const onRetry = jest.fn();
    const onBack = jest.fn();
    await renderError({ title: 'Failed', onRetry, onBack });

    await fireEvent.press(screen.getByTestId('busy-state-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('busy-state-retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('announces the title and body, or the title alone', async () => {
    await renderError({ title: 'Failed', body: 'No connection', onClose: jest.fn() });
    expect(announce).toHaveBeenCalledWith('Failed. No connection');

    await renderError({ title: 'Failed', onClose: jest.fn() });
    expect(announce).toHaveBeenLastCalledWith('Failed');
  });

  it('pins the buttons to the bottom and reserves their measured height in the body', async () => {
    await renderError({ title: 'Failed', onClose: jest.fn() });
    const actions = screen.getByTestId('busy-state-actions');
    expect(StyleSheet.flatten(actions.props.style)).toMatchObject({
      position: 'absolute',
      bottom: 0,
      paddingBottom: SCREEN_PADDING,
      backgroundColor: light.backgroundDefault,
    });

    await fireEvent(actions, 'layout', { nativeEvent: { layout: { height: 130 } } });

    const scroll = screen.getByTestId('busy-state-error-scroll');
    expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toMatchObject({
      paddingTop: 130,
      paddingBottom: SCREEN_PADDING + 130,
    });
  });
});
