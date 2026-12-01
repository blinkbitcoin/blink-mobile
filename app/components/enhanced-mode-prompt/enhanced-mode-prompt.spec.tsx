import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { AccountMode } from '@app/types/account';
import { ThemeProvider } from '@rn-vui/themed';
import { fireEvent, render } from '@testing-library/react-native';
import type React from 'react';
import { Pressable, Text } from 'react-native';

jest.mock('react-native-modal', () => {
  const ReactNs = jest.requireActual<typeof import('react')>('react');
  const RN = jest.requireActual<typeof import('react-native')>('react-native');
  const MockModal = ({ children, isVisible }: { children: React.ReactNode; isVisible: boolean }) =>
    isVisible ? ReactNs.createElement(RN.View, null, children) : null;
  return { __esModule: true, default: MockModal };
});

const mockSetActiveAccountMode = jest.fn();
let mockIsAnonMode = true;
jest.mock('@app/self-custodial/hooks/use-self-custodial-account-mode', () => ({
  useSelfCustodialAccountMode: () => ({
    isAnonMode: mockIsAnonMode,
    setActiveAccountMode: mockSetActiveAccountMode,
  }),
}));

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

import {
  EnhancedModePromptProvider,
  useEnhancedModePrompt,
} from '@app/components/enhanced-mode-prompt';

loadLocale('en');
const LL = i18nObject('en');

const Opener = () => {
  const { promptEnhancedMode } = useEnhancedModePrompt();
  return (
    <Pressable testID="open-prompt" onPress={promptEnhancedMode}>
      <Text>open</Text>
    </Pressable>
  );
};

const renderWithProvider = async () =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <EnhancedModePromptProvider>
          <Opener />
        </EnhancedModePromptProvider>
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('EnhancedModePrompt', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsAnonMode = true;
  });

  it('stays hidden until a consumer asks for it', async () => {
    const { queryByText } = await renderWithProvider();

    expect(queryByText(LL.EnhancedModePrompt.title())).toBeNull();
  });

  it('shows the prompt with its copy and both actions when requested', async () => {
    const { getByTestId, getByText } = await renderWithProvider();

    await fireEvent.press(getByTestId('open-prompt'));

    expect(getByText(LL.EnhancedModePrompt.title())).toBeTruthy();
    expect(getByText(LL.EnhancedModePrompt.body())).toBeTruthy();
    expect(getByText(LL.EnhancedModePrompt.switchButton())).toBeTruthy();
    expect(getByText(LL.common.notNow())).toBeTruthy();
  });

  it('dismisses without switching on Not now', async () => {
    const { getByTestId, getByText, queryByText } = await renderWithProvider();

    await fireEvent.press(getByTestId('open-prompt'));
    await fireEvent.press(getByText(LL.common.notNow()));

    expect(queryByText(LL.EnhancedModePrompt.title())).toBeNull();
    expect(mockSetActiveAccountMode).not.toHaveBeenCalled();
  });

  it('switches to Enhanced, closes, and hands off to the success screen', async () => {
    const { getByTestId, getByText, queryByText } = await renderWithProvider();

    await fireEvent.press(getByTestId('open-prompt'));
    await fireEvent.press(getByText(LL.EnhancedModePrompt.switchButton()));

    expect(mockSetActiveAccountMode).toHaveBeenCalledWith(AccountMode.Enhanced);
    expect(queryByText(LL.EnhancedModePrompt.title())).toBeNull();
    expect(mockNavigate).toHaveBeenCalledWith('selfCustodialModeSwitchSuccess', {
      mode: AccountMode.Enhanced,
    });
  });

  it('closes without writing or navigating when the active account can no longer switch', async () => {
    mockIsAnonMode = false;

    const { getByTestId, getByText, queryByText } = await renderWithProvider();

    await fireEvent.press(getByTestId('open-prompt'));
    await fireEvent.press(getByText(LL.EnhancedModePrompt.switchButton()));

    expect(mockSetActiveAccountMode).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(queryByText(LL.EnhancedModePrompt.title())).toBeNull();
  });

  it('no-ops when used outside the provider', async () => {
    const { getByTestId } = await render(
      <ThemeProvider>
        <TypesafeI18n locale="en">
          <Opener />
        </TypesafeI18n>
      </ThemeProvider>,
    );

    await expect(fireEvent.press(getByTestId('open-prompt'))).resolves.not.toThrow();
  });
});
