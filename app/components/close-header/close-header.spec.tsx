import { CloseHeader } from '@app/components/close-header';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { act, fireEvent, render } from '@testing-library/react-native';
import type React from 'react';

import { ContextForScreen } from '../../../__tests__/screens/helper';

loadLocale('en');

const mockNavigate = jest.fn();

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({ navigate: mockNavigate }),
  };
});

const renderHeader = async (props: React.ComponentProps<typeof CloseHeader>) => {
  const utils = await render(
    <ContextForScreen>
      <CloseHeader {...props} />
    </ContextForScreen>,
  );

  await act(async () => {});

  return utils;
};

describe('CloseHeader', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders under the given test id', async () => {
    const { getByTestId } = await renderHeader({ testID: 'flow-close' });

    expect(getByTestId('flow-close')).toBeTruthy();
  });

  /** The control is an icon, so screen readers need its name. */
  it('is labelled for screen readers', async () => {
    const { getByLabelText } = await renderHeader({ testID: 'flow-close' });

    expect(getByLabelText('Close')).toBeTruthy();
  });

  /** The default is what every screen in a flow relies on, so it is the load-bearing path. */
  it('leaves the flow for the home tabs when given no handler', async () => {
    const { getByTestId } = await renderHeader({ testID: 'flow-close' });

    await act(async () => {
      await fireEvent.press(getByTestId('flow-close'));
    });

    expect(mockNavigate).toHaveBeenCalledWith('Primary');
  });

  /** A screen that must not be left still holds the same layout as one that can be. */
  it('draws the row without the control when hidden', async () => {
    const { queryByTestId, toJSON } = await renderHeader({
      testID: 'flow-close',
      isHidden: true,
    });

    expect(queryByTestId('flow-close')).toBeNull();
    expect(toJSON()).toBeTruthy();
  });

  it('calls the handler instead when one is given', async () => {
    const onClose = jest.fn();
    const { getByTestId } = await renderHeader({ testID: 'flow-close', onClose });

    await act(async () => {
      await fireEvent.press(getByTestId('flow-close'));
    });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
