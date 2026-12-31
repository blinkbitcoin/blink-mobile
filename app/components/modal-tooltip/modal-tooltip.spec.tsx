import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { light } from '@app/rne-theme/colors';
import theme from '@app/rne-theme/theme';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet, View } from 'react-native';
import type { TestInstance } from 'test-renderer';

/** A TouchableOpacity renders as a touchable host view carrying its animated opacity, which
 *  sets it apart from the modal mock's pressables. */
const isTouchableOpacity = (node: TestInstance) =>
  typeof node.props.onResponderRelease === 'function' &&
  StyleSheet.flatten(node.props.style)?.opacity !== undefined;

jest.mock('react-native-modal', () => jest.requireActual('@mocks/react-native-modal-mock'));

// gesture-handler's ScrollView sets state on a timer after mount, which warns outside act()
jest.mock('react-native-gesture-handler', () => ({
  ScrollView: jest.requireActual<typeof import('react-native')>('react-native').ScrollView,
}));

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { name: 'Blink' } },
  }),
}));

jest.mock('@app/components/atomic/blink-icon', () => ({
  BlinkIcon: (props: { name: string; size: number; color?: string }) => (
    <View testID={`blink-icon-${props.name}`} {...props} />
  ),
}));

import { ModalTooltip } from '@app/components/modal-tooltip/modal-tooltip';

loadLocale('en');

const renderTooltip = async (ui: React.ReactElement) =>
  render(
    <ThemeProvider theme={theme}>
      <TypesafeI18n locale="en">{ui}</TypesafeI18n>
    </ThemeProvider>,
  );

describe('ModalTooltip', () => {
  it('shows only the trigger icon until it is pressed', async () => {
    const { getAllByTestId, queryByTestId, queryByText } = await renderTooltip(
      <ModalTooltip type="info" text="Body text" />,
    );

    expect(getAllByTestId('blink-icon-info')).toHaveLength(1);
    expect(queryByTestId('modal')).toBeNull();
    expect(queryByText('Body text')).toBeNull();
  });

  it('renders the info trigger at the default size in black', async () => {
    const { getByTestId } = await renderTooltip(<ModalTooltip type="info" text="Body text" />);

    const icon = getByTestId('blink-icon-info');
    expect(icon.props.size).toBe(24);
    expect(icon.props.color).toBe(light.textOnBackground);
  });

  it('renders the advice trigger as a lightbulb in the error colour at a custom size', async () => {
    const { getByTestId } = await renderTooltip(
      <ModalTooltip type="advice" size={40} text="Body text" />,
    );

    const icon = getByTestId('blink-icon-lightbulb');
    expect(icon.props.size).toBe(40);
    expect(icon.props.color).toBe(light.error);
  });

  it('opens with the bank info title and the text when the info icon is pressed', async () => {
    const { getAllByTestId, getByTestId, getByText } = await renderTooltip(
      <ModalTooltip type="info" text="Body text" />,
    );

    await fireEvent.press(getAllByTestId('blink-icon-info')[0]);

    expect(getByTestId('modal')).toBeTruthy();
    expect(getByText('Blink Info')).toBeTruthy();
    expect(getByText('Body text')).toBeTruthy();
    // the trigger plus the title icon inside the modal
    expect(getAllByTestId('blink-icon-info')).toHaveLength(2);
  });

  it('opens with the bank advice title for the advice type', async () => {
    const { getAllByTestId, getByText } = await renderTooltip(
      <ModalTooltip type="advice" text="Advice body" />,
    );

    await fireEvent.press(getAllByTestId('blink-icon-lightbulb')[0]);

    expect(getByText('Blink Advice')).toBeTruthy();
    expect(getByText('Advice body')).toBeTruthy();
  });

  it('prefers a given title over the default one', async () => {
    const { getAllByTestId, getByText, queryByText } = await renderTooltip(
      <ModalTooltip type="info" title="Custom title" text="Body text" />,
    );

    await fireEvent.press(getAllByTestId('blink-icon-info')[0]);

    expect(getByText('Custom title')).toBeTruthy();
    expect(queryByText('Blink Info')).toBeNull();
  });

  it('falls back to the default title when the given title is empty', async () => {
    const { getAllByTestId, getByText } = await renderTooltip(
      <ModalTooltip type="info" title="" text="Body text" />,
    );

    await fireEvent.press(getAllByTestId('blink-icon-info')[0]);

    expect(getByText('Blink Info')).toBeTruthy();
  });

  it('closes when the backdrop is pressed', async () => {
    const { getAllByTestId, getByTestId, queryByTestId } = await renderTooltip(
      <ModalTooltip type="info" text="Body text" />,
    );

    await fireEvent.press(getAllByTestId('blink-icon-info')[0]);
    await fireEvent.press(getByTestId('backdrop'));

    expect(queryByTestId('modal')).toBeNull();
  });

  it('closes when the filler area above the card is pressed', async () => {
    const view = await renderTooltip(<ModalTooltip type="info" text="Body text" />);

    await fireEvent.press(view.getAllByTestId('blink-icon-info')[0]);
    // the trigger comes first, then the filler that sits above the card in the modal
    const [, filler] = view.container.queryAll(isTouchableOpacity);
    await fireEvent.press(filler);

    expect(view.queryByTestId('modal')).toBeNull();
  });

  it('closes again when the trigger icon is pressed a second time', async () => {
    const { getAllByTestId, queryByTestId } = await renderTooltip(
      <ModalTooltip type="info" text="Body text" />,
    );

    await fireEvent.press(getAllByTestId('blink-icon-info')[0]);
    await fireEvent.press(getAllByTestId('blink-icon-info')[0]);

    expect(queryByTestId('modal')).toBeNull();
  });
});
