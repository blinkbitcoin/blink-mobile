import { TwoFactorManualResetSheet } from '@app/custodial/components/two-factor-manual-reset-sheet';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { flushEffects } from '../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../__tests__/screens/helper';

/** The modal's props as the sheet last handed them, for the swipe the stand-in does not draw. */
const mockModalProps = jest.fn();
jest.mock('react-native-modal', () => {
  const { ModalMock } = jest.requireActual('@mocks/react-native-modal-mock');
  const RecordingModal = (props: Record<string, unknown>) => {
    mockModalProps(props);
    return ModalMock(props);
  };
  return { __esModule: true, default: RecordingModal };
});

const mockOpenSupport = jest.fn();
jest.mock('@app/hooks/use-contact-support', () => ({
  useContactSupport: () => ({ openSupport: mockOpenSupport }),
}));

loadLocale('en');
const LL = i18nObject('en');

const mockClose = jest.fn();

const renderSheet = async (isVisible = true) => {
  await render(
    <ContextForScreen>
      <TwoFactorManualResetSheet isVisible={isVisible} onClose={mockClose} />
    </ContextForScreen>,
  );
  await flushEffects();
};

describe('TwoFactorManualResetSheet', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('says the authenticator is reset by support, not in the app', async () => {
    await renderSheet();

    expect(screen.getByText(LL.TwoFactorTurnOff.manualResetTitle())).toBeTruthy();
    expect(screen.getByText(/we don't allow removal of 2FA inside the app/)).toBeTruthy();
  });

  it('writes to support from the Support link', async () => {
    await renderSheet();

    await fireEvent.press(screen.getByText('Support'));

    expect(mockOpenSupport).toHaveBeenCalledTimes(1);
    expect(mockClose).not.toHaveBeenCalled();
  });

  it('closes from Close, the backdrop and the Android back', async () => {
    await renderSheet();

    await fireEvent.press(screen.getByText(LL.common.close()));
    await fireEvent.press(screen.getByTestId('backdrop'));
    await fireEvent.press(screen.getByTestId('back-button'));

    expect(mockClose).toHaveBeenCalledTimes(3);
  });

  it('closes on a swipe down', async () => {
    await renderSheet();

    await act(() => mockModalProps.mock.lastCall?.[0].onSwipeComplete());

    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  it('shows nothing while hidden', async () => {
    await renderSheet(false);

    expect(screen.queryByText(LL.TwoFactorTurnOff.manualResetTitle())).toBeNull();
  });
});
