import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { JsonElement } from 'test-renderer';

import { DetailHeader } from './detail-header';

jest.mock('@rn-vui/themed', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockThemedText(),
);
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockSafeAreaInsets(),
);
jest.mock('@app/components/atomic/blink-icon-button', () =>
  jest.requireActual('../../../__tests__/helpers/transaction-detail-mocks').mockBlinkIconButton(),
);
jest.mock('@app/i18n/i18n-react', () =>
  jest
    .requireActual('../../../__tests__/helpers/transaction-detail-mocks')
    .mockI18n({ 'common.back': 'Back' }),
);

describe('DetailHeader', () => {
  it('steps back with the arrow, labelled for screen readers', async () => {
    const onBack = jest.fn();
    const onClose = jest.fn();
    await render(<DetailHeader onBack={onBack} onClose={onClose} />);

    const back = screen.getByTestId('transaction-detail-back');
    await fireEvent.press(back);

    expect(back.props.accessibilityLabel).toBe('Back');
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('leaves the stack with the close button', async () => {
    const onBack = jest.fn();
    const onClose = jest.fn();
    await render(<DetailHeader onBack={onBack} onClose={onClose} />);

    await fireEvent.press(screen.getByTestId('close'));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onBack).not.toHaveBeenCalled();
  });

  // The screens render the header before their content, for screen readers, so only
  // zIndex keeps it over the content that follows.
  it('stays above the content drawn after it', async () => {
    await render(<DetailHeader onBack={jest.fn()} onClose={jest.fn()} />);

    const buttons = (screen.toJSON() as JsonElement).children as JsonElement[];

    expect(buttons).toHaveLength(2);
    for (const { props } of buttons) {
      expect(StyleSheet.flatten(props.style)).toMatchObject({ zIndex: 1, elevation: 1 });
    }
  });
});
