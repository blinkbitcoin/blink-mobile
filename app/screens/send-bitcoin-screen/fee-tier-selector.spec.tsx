import theme from '@app/rne-theme/theme';
import { FeeTierSelector } from '@app/screens/send-bitcoin-screen/fee-tier-selector';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

/** react-native-modal grabs an InteractionManager handle on open, which RN warns is deprecated. */
jest.mock('react-native-modal', () => {
  const MockModal = ({
    children,
    isVisible,
    onBackdropPress,
    onBackButtonPress,
  }: {
    children: React.ReactNode;
    isVisible: boolean;
    onBackdropPress: () => void;
    onBackButtonPress: () => void;
  }) =>
    isVisible
      ? React.createElement(
          'View',
          { testID: 'modal' },
          React.createElement('View', {
            testID: 'modal-backdrop',
            onPress: onBackdropPress,
          }),
          React.createElement('View', {
            testID: 'modal-back-button',
            onPress: onBackButtonPress,
          }),
          children,
        )
      : null;
  MockModal.displayName = 'MockModal';
  return MockModal;
});

const buildOptions = () => [
  { id: 'fast', label: 'Priority', detail: '30 sat/vB' },
  { id: 'medium', label: 'Standard', detail: '20 sat/vB' },
  { id: 'slow', label: 'Economy', detail: '10 sat/vB' },
];

const renderSelector = async (props: Partial<React.ComponentProps<typeof FeeTierSelector>> = {}) =>
  render(
    <ThemeProvider theme={theme}>
      <FeeTierSelector
        title="Network fee"
        options={buildOptions()}
        selected="medium"
        onSelect={jest.fn()}
        {...props}
      />
    </ThemeProvider>,
  );

describe('FeeTierSelector', () => {
  it('renders the title', async () => {
    const { getByText } = await renderSelector();

    expect(getByText('Network fee')).toBeTruthy();
  });

  it('shows the label and detail of the currently selected option', async () => {
    const { getByText } = await renderSelector({ selected: 'fast' });

    expect(getByText('Priority')).toBeTruthy();
    expect(getByText('30 sat/vB')).toBeTruthy();
  });

  it('opens the modal when the dropdown is pressed and lists every option', async () => {
    const { getByTestId, getAllByText } = await renderSelector();

    await fireEvent.press(getByTestId('fee-tier-dropdown'));

    // Every option label is now visible in the modal list.
    expect(getAllByText('Priority').length).toBeGreaterThan(0);
    expect(getAllByText('Standard').length).toBeGreaterThan(0);
    expect(getAllByText('Economy').length).toBeGreaterThan(0);
  });

  it('calls onSelect with the chosen tier id when an option is tapped', async () => {
    const onSelect = jest.fn();
    const { getByTestId } = await renderSelector({ onSelect });

    await fireEvent.press(getByTestId('fee-tier-dropdown'));
    await fireEvent.press(getByTestId('fee-tier-slow'));

    expect(onSelect).toHaveBeenCalledWith('slow');
  });

  it('swaps the caret for a spinner while the fees are being quoted', async () => {
    const { getByTestId } = await renderSelector({ loading: true });

    expect(getByTestId('fee-tier-spinner')).toBeTruthy();
  });

  it('shows no spinner once the quote has landed', async () => {
    const { queryByTestId } = await renderSelector();

    expect(queryByTestId('fee-tier-spinner')).toBeNull();
  });

  it('still opens the tier list while quoting', async () => {
    const onSelect = jest.fn();
    const { getByTestId } = await renderSelector({ loading: true, onSelect });

    await fireEvent.press(getByTestId('fee-tier-dropdown'));
    await fireEvent.press(getByTestId('fee-tier-slow'));

    expect(onSelect).toHaveBeenCalledWith('slow');
  });

  it('renders gracefully when the selected id is unknown', async () => {
    // Pass a selected id that isn't in options to ensure no crash.
    const { getByTestId } = await renderSelector({ selected: 'nonexistent' as never });

    expect(getByTestId('fee-tier-dropdown')).toBeTruthy();
  });

  it('closes the tier list when the backdrop is pressed', async () => {
    const { getByTestId, queryByTestId } = await renderSelector();

    await fireEvent.press(getByTestId('fee-tier-dropdown'));
    expect(getByTestId('fee-tier-slow')).toBeTruthy();

    await fireEvent.press(getByTestId('modal-backdrop'));

    expect(queryByTestId('fee-tier-slow')).toBeNull();
  });

  it('closes the tier list on the hardware back button', async () => {
    const { getByTestId, queryByTestId } = await renderSelector();

    await fireEvent.press(getByTestId('fee-tier-dropdown'));
    await fireEvent.press(getByTestId('modal-back-button'));

    expect(queryByTestId('fee-tier-slow')).toBeNull();
  });

  it("hides detail when an option's detail is empty", async () => {
    const opts = [{ id: 'only', label: 'Only option', detail: '' }];
    const { queryAllByText } = await render(
      <ThemeProvider theme={theme}>
        <FeeTierSelector title="Network fee" options={opts} selected="only" onSelect={jest.fn()} />
      </ThemeProvider>,
    );

    // No element rendering the detail because it's an empty string.
    expect(queryAllByText('')).toHaveLength(0);
  });
});
