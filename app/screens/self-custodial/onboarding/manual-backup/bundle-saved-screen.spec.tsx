import type { TranslationFunctions } from '@app/i18n/i18n-types';
import { i18nObject } from '@app/i18n/i18n-util';

import { loadLocale } from '@app/i18n/i18n-util.sync';
import { BundleSavedScreen } from '@app/screens/self-custodial/onboarding/manual-backup/bundle-saved-screen';
import { act, render, screen } from '@testing-library/react-native';

import { ContextForScreen } from '../../../../../__tests__/screens/helper';

let LL: TranslationFunctions;

const mockReplace = jest.fn();
/** Stable like the real navigation object, so the dwell is not re-armed by a
 *  fresh identity on every render. */
const mockNavigation = { replace: mockReplace };
const mockParams = jest.fn<{ successMessage?: string; reBackup?: boolean } | undefined, []>();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ params: mockParams() }),
  useNavigation: () => mockNavigation,
}));

const renderScreen = () =>
  render(
    <ContextForScreen>
      <BundleSavedScreen />
    </ContextForScreen>,
  );

describe('BundleSavedScreen', () => {
  beforeAll(() => {
    loadLocale('en');
    LL = i18nObject('en');
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockParams.mockReturnValue({ successMessage: 'done', reBackup: true });
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('confirms the bundle was saved', async () => {
    await renderScreen();
    expect(screen.getByText(LL.BackupScreen.BundleExport.savedTitle())).toBeTruthy();
  });

  it('carries no actions', async () => {
    await renderScreen();
    // The export already happened; a button would only ask the user to
    // acknowledge something that is already true.
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('does not move on while the user is still reading', async () => {
    await renderScreen();
    await act(() => {
      jest.advanceTimersByTime(500);
    });
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("moves on to the backup's success screen on its own, carrying the route's message and re-backup flag", async () => {
    await renderScreen();
    await act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(mockReplace).toHaveBeenCalledWith('selfCustodialBackupSuccess', {
      reBackup: true,
      message: 'done',
    });
  });

  it('moves on without a message when the route carries none', async () => {
    mockParams.mockReturnValue(undefined);
    await renderScreen();
    await act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(mockReplace).toHaveBeenCalledWith('selfCustodialBackupSuccess', {
      reBackup: undefined,
      message: undefined,
    });
  });

  it('moves on exactly once across re-renders', async () => {
    const { rerender } = await renderScreen();

    await act(() => {
      jest.advanceTimersByTime(2000);
    });
    await rerender(
      <ContextForScreen>
        <BundleSavedScreen />
      </ContextForScreen>,
    );
    await act(() => {
      jest.advanceTimersByTime(2000);
    });

    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  it('does not move on after unmount', async () => {
    const { unmount } = await renderScreen();
    await unmount();
    await act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
