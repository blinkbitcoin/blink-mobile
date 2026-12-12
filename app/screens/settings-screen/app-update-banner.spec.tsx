import { UpdatePrompt } from '@app/components/app-update/app-update.logic';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { AppUpdateBanner } from '@app/screens/settings-screen/app-update-banner';
import { it } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

const mockOpenStore = jest.fn();
const mockStatus = { prompt: UpdatePrompt.None as UpdatePrompt };
jest.mock('@app/components/app-update/app-update-prompt-provider', () => ({
  useAppUpdate: () => ({ ...mockStatus, openStore: mockOpenStore }),
}));

const renderBanner = () =>
  render(
    <ContextForScreen>
      <AppUpdateBanner />
    </ContextForScreen>,
  );

beforeAll(() => loadLocale('en'));
beforeEach(() => mockOpenStore.mockClear());

describe('AppUpdateBanner', () => {
  it("warns of a mandatory update with the popup's copy", async () => {
    mockStatus.prompt = UpdatePrompt.Mandatory;
    await renderBanner();
    expect(screen.getByText('New version available')).toBeTruthy();
    expect(screen.getByText('This mobile version is no longer supported.')).toBeTruthy();
  });

  it("takes the Figma row's 16 chevron", async () => {
    mockStatus.prompt = UpdatePrompt.Mandatory;
    await renderBanner();
    expect(screen.getByTestId('icon-caret-right').props.width).toBe(16);
  });

  it('opens the store when pressed', async () => {
    mockStatus.prompt = UpdatePrompt.Mandatory;
    await renderBanner();
    await fireEvent.press(screen.getByText('New version available'));
    expect(mockOpenStore).toHaveBeenCalledTimes(1);
  });

  it.each([UpdatePrompt.Optional, UpdatePrompt.None])('stays away for %s', async (prompt) => {
    mockStatus.prompt = prompt;
    await renderBanner();
    expect(screen.queryByText('New version available')).toBeNull();
  });
});
