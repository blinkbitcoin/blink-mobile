import { loadLocale } from '@app/i18n/i18n-util.sync';
import { SplashMinimumRow } from '@app/screens/settings-screen/notifications-screen';
import { it } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

let mockMinSats = 100;
const mockSetMinSats = jest.fn();
jest.mock(
  '@app/screens/receive-bitcoin-screen/incoming-transaction-splash/use-splash-settings',
  () => ({
    useSplashSettings: () => ({
      enabled: true,
      minSats: mockMinSats,
      setEnabled: jest.fn(),
      setMinSats: mockSetMinSats,
    }),
    toastSplashSetting: jest.fn(),
  }),
);

const renderRow = () =>
  render(
    <ContextForScreen>
      <SplashMinimumRow />
    </ContextForScreen>,
  );

const rerenderRow = async (view: Awaited<ReturnType<typeof renderRow>>) =>
  await view.rerender(
    <ContextForScreen>
      <SplashMinimumRow />
    </ContextForScreen>,
  );

describe('SplashMinimumRow', () => {
  beforeAll(() => {
    loadLocale('en');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockMinSats = 100;
  });

  it('follows the remote-config minimum once it resolves', async () => {
    const view = await renderRow();
    expect(await screen.findByDisplayValue('100')).toBeTruthy();

    mockMinSats = 500;
    await rerenderRow(view);

    expect(await screen.findByDisplayValue('500')).toBeTruthy();
  });

  it("never saves an unchanged value as the user's own", async () => {
    await renderRow();
    const input = await screen.findByDisplayValue('100');

    await fireEvent(input, 'focus');
    await fireEvent(input, 'endEditing');

    expect(mockSetMinSats).not.toHaveBeenCalled();
  });

  it('keeps a value being typed when remote config resolves', async () => {
    const view = await renderRow();
    const input = await screen.findByDisplayValue('100');

    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, '250');
    mockMinSats = 500;
    await rerenderRow(view);

    expect(await screen.findByDisplayValue('250')).toBeTruthy();

    await fireEvent(screen.getByDisplayValue('250'), 'endEditing');
    expect(mockSetMinSats).toHaveBeenCalledWith(250);
  });

  it('names the field for a screen reader', async () => {
    await renderRow();
    await screen.findByDisplayValue('100');

    expect(screen.getByLabelText('Minimum amount (SAT)').props.value).toBe('100');
  });

  /** Android back leaves the screen before the field's end-editing event reaches it. */
  it('saves a value typed and left without ending the edit', async () => {
    const view = await renderRow();
    const input = await screen.findByDisplayValue('100');

    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, '250');
    await view.unmount();

    expect(mockSetMinSats).toHaveBeenCalledTimes(1);
    expect(mockSetMinSats).toHaveBeenCalledWith(250);
  });

  it('saves nothing more on leaving once the edit has ended', async () => {
    const view = await renderRow();
    const input = await screen.findByDisplayValue('100');

    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, '250');
    await fireEvent(input, 'endEditing');
    await view.unmount();

    expect(mockSetMinSats).toHaveBeenCalledTimes(1);
  });

  it('saves nothing on leaving with text that is not an amount', async () => {
    const view = await renderRow();
    const input = await screen.findByDisplayValue('100');

    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, 'abc');
    await view.unmount();

    expect(mockSetMinSats).not.toHaveBeenCalled();
  });

  it('keeps a remote-config minimum that resolved while the field was focused', async () => {
    const view = await renderRow();
    const input = await screen.findByDisplayValue('100');

    await fireEvent(input, 'focus');
    mockMinSats = 500;
    await rerenderRow(view);
    await fireEvent(screen.getByDisplayValue('100'), 'endEditing');

    expect(mockSetMinSats).not.toHaveBeenCalled();
    expect(await screen.findByDisplayValue('500')).toBeTruthy();
  });
});
