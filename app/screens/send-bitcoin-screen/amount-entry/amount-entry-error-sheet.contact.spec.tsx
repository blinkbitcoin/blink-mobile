import { loadLocale } from '@app/i18n/i18n-util.sync';
import { AmountEntryErrorSheet } from '@app/screens/send-bitcoin-screen/amount-entry/amount-entry-error-sheet';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { Platform } from 'react-native';

import { ContextForScreen } from '../../../../__tests__/screens/helper';

jest.mock('@app/screens/send-bitcoin-screen/hooks/use-review-exits', () => ({
  useReviewExits: () => ({ startOver: jest.fn() }),
}));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

/**
 * The real error sheet handing over to the real contact options (blink-wip#2357): React
 * Native can't present one modal while another is still leaving, so Contact support waits
 * for the error sheet's window to go.
 */
const renderSheet = () =>
  render(
    <ContextForScreen>
      <AmountEntryErrorSheet
        lnurlError={undefined}
        limitMessage="Over by $100.00. To increase your limit, <link>Contact support</link>"
        limitLink="support"
        selfPaymentMessage={undefined}
        feeError={undefined}
        canSetAmount
        reopenRequest={0}
        onRetryLimits={undefined}
        onRetry={undefined}
        onChangeAmount={jest.fn()}
      />
    </ContextForScreen>,
  );

/** Only host elements are rendered, so both kinds of modal are recorded on their way in:
 *  the contact options' react-native-modal, and React Native's Modal the error sheet's
 *  window is (read from the registry instance the sheet takes it from). */
const mockContactModalProps = jest.fn();
jest.mock('react-native-modal', () => {
  const actual = jest.requireActual('react-native-modal');
  const { createElement } = jest.requireActual('react');
  const RealModal = actual.default;
  return {
    __esModule: true,
    ...actual,
    default: (props: Record<string, unknown>) => {
      mockContactModalProps(props);
      return createElement(RealModal, props);
    },
  };
});
const windowProps: Record<string, unknown>[] = [];

const isContactVisible = () => mockContactModalProps.mock.lastCall?.[0]?.isVisible;

/** The error sheet's own window as last drawn: `BottomSheet` draws it under the system bars. */
const errorSheetWindow = () =>
  [...windowProps].reverse().find((props) => props.navigationBarTranslucent) as
    | { visible?: boolean; onDismiss?: () => void }
    | undefined;

const pressContactSupport = async () => {
  const link = await waitFor(() => screen.getByRole('link', { name: 'Contact support' }));
  await fireEvent.press(link);
};

beforeEach(() => {
  loadLocale('en');
  windowProps.length = 0;
  mockContactModalProps.mockClear();
  const reactNative = jest.requireActual<typeof import('react-native')>('react-native');
  const RealModal = reactNative.Modal;
  const RecordingModal = (props: React.ComponentProps<typeof RealModal>) => {
    windowProps.push(props as Record<string, unknown>);
    return <RealModal {...props} />;
  };
  jest
    .spyOn(reactNative as unknown as { Modal: unknown }, 'Modal', 'get')
    .mockReturnValue(RecordingModal);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('AmountEntryErrorSheet, Contact support', () => {
  it("opens the contact options on iOS only once the error sheet's window is dismissed", async () => {
    await renderSheet();
    await pressContactSupport();

    expect(errorSheetWindow()?.visible).toBe(false);
    expect(isContactVisible()).toBe(false);

    await act(async () => errorSheetWindow()?.onDismiss?.());

    expect(isContactVisible()).toBe(true);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('opens the contact options on Android once the close is committed', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    await renderSheet();
    await pressContactSupport();

    expect(errorSheetWindow()?.visible).toBe(false);
    expect(isContactVisible()).toBe(true);
  });
});
