import {
  getSendFaultMode,
  resetSendFaultModeForTests,
  SendFaultMode,
} from '@app/config/send-fault-injection';
import { DeveloperScreen } from '@app/screens/developer-screen/developer-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';

let mockInstanceId = 'Staging';

jest.mock('@rn-vui/themed', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const { Pressable } = jest.requireActual('react-native');
  const colors: Record<string, string> = {
    textDisabled: '#999',
    surfaceInteractive: '#f5f5f5',
    backgroundDefault: '#fff',
  };
  return {
    makeStyles:
      (
        fn: (
          theme: { colors: Record<string, string> },
          params: Record<string, unknown>,
        ) => Record<string, object>,
      ) =>
      (params: Record<string, unknown> = {}) =>
        fn({ colors }, params),
    Text: ({ children, ...props }: { children: React.ReactNode }) =>
      ReactActual.createElement('Text', props, children),
    Button: ({
      title,
      onPress,
      disabled,
      testID,
    }: {
      title: string;
      onPress: () => void;
      disabled?: boolean;
      testID?: string;
    }) =>
      ReactActual.createElement(Pressable, {
        testID: testID ?? title,
        onPress: disabled ? undefined : onPress,
      }),
  };
});

// BlinkInput reduced to a bare TextInput addressable by its label
jest.mock('@app/components/atomic/blink-input', () => {
  const ReactActual = jest.requireActual<typeof React>('react');
  const { TextInput } = jest.requireActual('react-native');
  return {
    BlinkInput: ({
      label,
      value,
      onChangeText,
    }: {
      label: string;
      value: string;
      onChangeText: (text: string) => void;
    }) => ReactActual.createElement(TextInput, { testID: label, value, onChangeText }),
  };
});

jest.mock('@app/components/screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) =>
    React.createElement('View', { testID: 'screen' }, children),
}));

jest.mock('react-native-inappbrowser-reborn', () => ({
  InAppBrowser: { isAvailable: jest.fn(), open: jest.fn() },
}));

/** One client for every render, as a provider would hand out. */
const mockClient = {};
jest.mock('@apollo/client/react', () => ({
  ...jest.requireActual('@apollo/client/react'),
  useApolloClient: () => mockClient,
}));

jest.mock('@app/components/notifications/test-bulletins-store', () => ({
  testBulletinsStore: { add: jest.fn(), clear: jest.fn() },
  useTestBulletins: () => [],
}));

jest.mock('@app/graphql/client-only-query', () => ({
  activateBeta: jest.fn(),
}));

jest.mock('@app/self-custodial/providers/wallet', () => ({
  useSelfCustodialWallet: () => ({ sdk: null }),
}));

jest.mock('@app/graphql/generated', () => ({
  useBetaQuery: () => ({ data: { beta: false } }),
  useDebugScreenQuery: () => ({ data: undefined }),
  useLevelQuery: () => ({ data: undefined }),
}));

jest.mock('@app/graphql/is-authed-context', () => ({
  useIsAuthed: () => true,
}));

const mockSaveTokenAndInstance = jest.fn().mockResolvedValue(undefined);
/** One config per instance, as the provider hands out: a new object every render would
 *  read as a changed instance to the screen's reset of its token field. */
const mockAppConfigs = new Map<string, unknown>();
jest.mock('@app/hooks/use-app-config', () => ({
  useAppConfig: () => {
    if (!mockAppConfigs.has(mockInstanceId)) {
      mockAppConfigs.set(mockInstanceId, {
        appConfig: {
          token: 'current-token',
          blinkInstance: {
            id: mockInstanceId,
            name: 'Blink',
            graphqlUri: 'https://api.blink.sv/graphql',
            graphqlWsUri: 'wss://ws.blink.sv/graphql',
            authUrl: 'https://api.blink.sv',
            posUrl: 'https://pay.blink.sv',
            kycUrl: 'https://kyc.blink.sv',
            lnAddressHostname: 'blink.sv',
            blockExplorer: 'https://mempool.space/tx/',
            sparkExplorer: 'https://sparkscan.io/tx/',
            fiatUrl: 'https://fiat.blink.sv',
          },
        },
        saveTokenAndInstance: mockSaveTokenAndInstance,
      });
    }
    return mockAppConfigs.get(mockInstanceId);
  },
}));

const mockSaveProfile = jest.fn().mockResolvedValue(undefined);
jest.mock('@app/hooks', () => ({
  usePriceConversion: () => ({ usdPerSat: undefined }),
  useSaveSessionProfile: () => ({ saveProfile: mockSaveProfile }),
}));

const mockLogout = jest.fn().mockResolvedValue(undefined);
jest.mock('@app/hooks/use-logout', () => ({
  __esModule: true,
  default: () => ({ logout: mockLogout }),
}));

jest.mock('@app/utils/notifications', () => ({
  addDeviceToken: jest.fn(),
}));

jest.mock('@app/screens/get-started-screen/use-device-token', () => ({
  __esModule: true,
  default: () => '',
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
}));

describe('DeveloperScreen, breaking custodial sends', () => {
  beforeEach(() => {
    resetSendFaultModeForTests();
    mockInstanceId = 'Staging';
  });

  it('offers every way to break a send in a dev build against staging', async () => {
    const screen = await render(<DeveloperScreen />);

    expect(screen.getByText('Break custodial sends (staging)')).toBeTruthy();
    for (const mode of Object.values(SendFaultMode)) {
      expect(screen.getByTestId(`send fault ${mode}`)).toBeTruthy();
    }
  });

  it('breaks sends the way the developer picks', async () => {
    const screen = await render(<DeveloperScreen />);

    await act(async () => {
      await fireEvent.press(screen.getByTestId(`send fault ${SendFaultMode.DropAnswer}`));
    });

    expect(getSendFaultMode()).toBe(SendFaultMode.DropAnswer);
  });

  it('offers nothing against any other instance', async () => {
    mockInstanceId = 'Main';

    const screen = await render(<DeveloperScreen />);

    expect(screen.queryByText('Break custodial sends (staging)')).toBeNull();
  });
});
