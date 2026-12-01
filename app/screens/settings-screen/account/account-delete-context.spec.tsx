import TypesafeI18n from '@app/i18n/i18n-react';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import {
  AccountDeleteContextProvider,
  useAccountDeleteContext,
} from '@app/screens/settings-screen/account/account-delete-context';
import { ThemeProvider } from '@rn-vui/themed';
import { act, render, renderHook } from '@testing-library/react-native';
import type React from 'react';
import { Text } from 'react-native';

loadLocale('en');
const LL = i18nObject('en');

let capturedSetter: ((value: boolean) => void) | undefined;

const Child: React.FC<{ onSetter: (setter: (value: boolean) => void) => void }> = ({
  onSetter,
}) => {
  const { setAccountIsBeingDeleted } = useAccountDeleteContext();
  onSetter(setAccountIsBeingDeleted);
  return <Text>settings content</Text>;
};

const captureSetter = (setter: (value: boolean) => void) => {
  capturedSetter = setter;
};

const renderProvider = async () =>
  render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <AccountDeleteContextProvider>
          <Child onSetter={captureSetter} />
        </AccountDeleteContextProvider>
      </TypesafeI18n>
    </ThemeProvider>,
  );

describe('AccountDeleteContextProvider', () => {
  beforeEach(() => {
    capturedSetter = undefined;
  });

  it('renders its children while no deletion is in progress', async () => {
    const { getByText, queryByText } = await renderProvider();

    expect(getByText('settings content')).toBeTruthy();
    expect(queryByText(LL.AccountScreen.accountBeingDeleted())).toBeNull();
  });

  it('swaps the children for a closing message once deletion starts', async () => {
    const { getByText, queryByText, toJSON } = await renderProvider();

    await act(() => capturedSetter?.(true));

    expect(getByText(LL.AccountScreen.accountBeingDeleted())).toBeTruthy();
    expect(JSON.stringify(toJSON())).toContain('"type":"ActivityIndicator"');
    expect(queryByText('settings content')).toBeNull();
  });

  it('brings the children back when deletion is called off', async () => {
    const { getByText, queryByText } = await renderProvider();

    await act(() => capturedSetter?.(true));
    // The child unmounted while loading, but the setter it captured is the state setter.
    await act(() => capturedSetter?.(false));

    expect(getByText('settings content')).toBeTruthy();
    expect(queryByText(LL.AccountScreen.accountBeingDeleted())).toBeNull();
  });
});

describe('useAccountDeleteContext outside a provider', () => {
  it('hands back a setter that does nothing', async () => {
    const { result } = await renderHook(() => useAccountDeleteContext());

    expect(() => result.current.setAccountIsBeingDeleted(true)).not.toThrow();
    expect(result.current.setAccountIsBeingDeleted(true)).toBeUndefined();
  });
});
