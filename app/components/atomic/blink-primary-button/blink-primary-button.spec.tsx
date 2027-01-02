import { BlinkPrimaryButton } from '@app/components/atomic/blink-primary-button';
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text, type TextStyle } from 'react-native';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

const renderButton = async (props: { disabled?: boolean; loading?: boolean } = {}) =>
  render(
    <ContextForScreen>
      <BlinkPrimaryButton title="Continue" onPress={() => {}} {...props} />
    </ContextForScreen>,
  );

const getTitleColor = () =>
  (StyleSheet.flatten(screen.getByText('Continue').props.style) as TextStyle).color;

// The jest preset mocks ActivityIndicator as an "ActivityIndicator" host element carrying its props.
const getSpinnerColor = () => {
  const [spinner] = screen.container.queryAll((node) => node.type === 'ActivityIndicator');
  return spinner.props.color as string;
};

describe('BlinkPrimaryButton', () => {
  /**
   * On Android, SourceSansPro-Bold draws a hair wider than it measures. A title box that hugs
   * its measured width wrapped the last word onto a line the button never shows ("Add amount"
   * drew as "Add"), so the title fills the row and centres its text instead.
   */
  it('lets the title fill the button row rather than hug its measured width', async () => {
    await renderButton();
    const titleStyle = StyleSheet.flatten(screen.getByText('Continue').props.style) as TextStyle;

    expect(titleStyle.flexGrow).toBe(1);
    expect(titleStyle.textAlign).toBe('center');
  });

  it('draws the spinner in the same colour as the title', async () => {
    // The title is replaced by the spinner while loading, so read it from the
    // idle render. Dark theme inverts `white`, and the library's literal
    // 'white' spinner would drift from the title it stands in for.
    await renderButton();
    const titleColor = getTitleColor();
    await screen.unmount();

    await renderButton({ loading: true });

    expect(getSpinnerColor()).toBe(titleColor);
  });

  it('lets callers override the spinner colour', async () => {
    await render(
      <ContextForScreen>
        <BlinkPrimaryButton
          title="Continue"
          loading
          loadingProps={{ color: '#123456' }}
          onPress={() => {}}
        />
      </ContextForScreen>,
    );

    expect(getSpinnerColor()).toBe('#123456');
  });

  it('takes its testID from a string title, and skips it for a rendered one', async () => {
    await renderButton();
    expect(screen.getByTestId('Continue')).toBeTruthy();
    await screen.unmount();

    // A node title has no string to name the button by, so the automatic
    // testProps are skipped rather than stringified into a useless id.
    await render(
      <ContextForScreen>
        <BlinkPrimaryButton title={<Text>Continue</Text>} onPress={() => {}} />
      </ContextForScreen>,
    );

    expect(screen.getByText('Continue')).toBeTruthy();
    expect(screen.queryByTestId('Continue')).toBeNull();
  });
});
