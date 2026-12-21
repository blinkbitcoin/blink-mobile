import fs from 'node:fs';
import path from 'node:path';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { ApiKeyCreateScreen } from '@app/screens/settings-screen/api/api-key-create-screen';
import { acquireScreenSecurity } from '@app/utils/screen-security';
import Clipboard from '@react-native-clipboard/clipboard';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { Share, StyleSheet } from 'react-native';
import { flushEffects } from '../../../../__tests__/helpers/flush-effects';
import { ContextForScreen } from '../../../../__tests__/screens/helper';

// three chips of this many characters fit a 320 dp row
const MAX_EXPIRY_LABEL_LENGTH = 16;
const API_KEY_SECRET = 'blink_S3CR3TS3CR3TS3CR3T';

jest.mock('react-native-reanimated', () => {
  const RNView = jest.requireActual<typeof import('react-native')>('react-native').View;
  return {
    __esModule: true,
    // The official mock first, so whatever gesture-handler 3 calls into
    // Reanimated is there; this spec's own entries below still win.
    ...jest.requireActual('react-native-reanimated/mock'),
    default: {
      ...jest.requireActual('react-native-reanimated/mock').default,
      View: RNView,
      createAnimatedComponent: (component: React.ComponentType) => component,
    },
    useSharedValue: (initial: number) => ({ value: initial }),
    useAnimatedStyle: () => ({}),
    withTiming: (value: number) => value,
    interpolateColor: () => 'transparent',
    View: RNView,
  };
});

const apiKeyCreateMock = jest.fn(() =>
  Promise.resolve({
    data: {
      apiKeyCreate: {
        apiKey: {
          __typename: 'ApiKey' as const,
          id: 'key-1',
          name: 'CI bot',
          createdAt: 1700000000,
          revoked: false,
          expired: false,
          lastUsedAt: null,
          expiresAt: null,
          scopes: ['READ'],
          readOnly: false,
        },
        apiKeySecret: API_KEY_SECRET,
      },
    },
  }),
);

const mockApiKeyCreateOptions = jest.fn();

jest.mock('@app/graphql/generated', () => {
  const actual = jest.requireActual('@app/graphql/generated');
  return {
    ...actual,
    useApiKeyCreateMutation: (options: unknown) => {
      mockApiKeyCreateOptions(options);
      return [apiKeyCreateMock, { loading: false }];
    },
  };
});

jest.mock('@app/utils/toast', () => ({
  toastShow: jest.fn(),
}));

jest.mock('@react-native-clipboard/clipboard', () => ({
  setString: jest.fn(),
  getString: jest.fn(() => Promise.resolve('')),
}));

jest.mock('@app/utils/screen-security', () => ({
  acquireScreenSecurity: jest.fn(() => ({
    ready: Promise.resolve(),
    release: jest.fn(() => Promise.resolve()),
  })),
}));

loadLocale('en');
const LL = i18nObject('en');

const renderScreen = async () =>
  render(
    <ContextForScreen>
      <ApiKeyCreateScreen />
    </ContextForScreen>,
  );

const typeName = async (name: string) =>
  fireEvent.changeText(screen.getByPlaceholderText(LL.ApiScreen.keyNamePlaceholder()), name);

const pressCreate = async () => fireEvent.press(screen.getByTestId(LL.ApiScreen.createKey()));

describe('ApiKeyCreateScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('keeps the key secret out of the Apollo cache, which is persisted to disk', async () => {
    await renderScreen();
    await flushEffects();

    expect(mockApiKeyCreateOptions).toHaveBeenCalledWith(
      expect.objectContaining({ fetchPolicy: 'no-cache' }),
    );
  });

  it('does not submit while the name is empty', async () => {
    await renderScreen();
    await flushEffects();

    await pressCreate();
    expect(apiKeyCreateMock).not.toHaveBeenCalled();
  });

  it('does not submit when both scopes are toggled off', async () => {
    await renderScreen();
    await flushEffects();

    await typeName('CI bot');
    await fireEvent(screen.getByRole('switch', { name: LL.ApiScreen.scopeRead() }), 'pressIn');
    await fireEvent(screen.getByRole('switch', { name: LL.ApiScreen.scopeReceive() }), 'pressIn');

    await pressCreate();
    expect(apiKeyCreateMock).not.toHaveBeenCalled();
  });

  it('creates a key with the selected scopes and expiry', async () => {
    await renderScreen();

    await typeName('CI bot');
    await fireEvent(screen.getByRole('switch', { name: LL.ApiScreen.scopeReceive() }), 'pressIn');
    await fireEvent.press(screen.getByText(LL.ApiScreen.expiryNever()));

    await pressCreate();

    await waitFor(() =>
      expect(apiKeyCreateMock).toHaveBeenCalledWith({
        variables: {
          input: { name: 'CI bot', scopes: ['READ'], expireInDays: null },
        },
      }),
    );
    // The created key opens its secret behind the guard, whose lease settles after.
    await flushEffects();
  });

  it('creates a receive-only key with a 30 day expiry', async () => {
    await renderScreen();

    await typeName('  POS  ');
    await fireEvent(screen.getByRole('switch', { name: LL.ApiScreen.scopeRead() }), 'pressIn');
    await fireEvent.press(screen.getByText(LL.ApiScreen.expiry30Days()));

    await pressCreate();

    await waitFor(() =>
      expect(apiKeyCreateMock).toHaveBeenCalledWith({
        variables: {
          input: { name: 'POS', scopes: ['RECEIVE'], expireInDays: 30 },
        },
      }),
    );
  });
  it('offers 30 days, 90 days and never, with 90 days selected', async () => {
    await renderScreen();
    await flushEffects();

    const labels = [
      LL.ApiScreen.expiry30Days(),
      LL.ApiScreen.expiry90Days(),
      LL.ApiScreen.expiryNever(),
    ];
    for (const label of labels) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByTestId('api-key-expiry-90%').props.accessibilityState).toEqual(
      expect.objectContaining({ selected: true }),
    );
  });

  it('announces each expiry chip by its own label to screen readers', async () => {
    await renderScreen();
    await flushEffects();

    expect(screen.getByTestId('api-key-expiry-30%').props.accessibilityLabel).toBe(
      LL.ApiScreen.expiry30Days(),
    );
    expect(screen.getByTestId('api-key-expiry-90%').props.accessibilityLabel).toBe(
      LL.ApiScreen.expiry90Days(),
    );
    expect(screen.getByTestId('api-key-expiry-0%').props.accessibilityLabel).toBe(
      LL.ApiScreen.expiryNever(),
    );
  });

  it('wraps the expiry chips onto a new line instead of clipping them', async () => {
    await renderScreen();
    await flushEffects();

    // the nearest host ancestor of a chip is the selector row
    let row = screen.getByTestId('api-key-expiry-30%').parent;
    while (row && typeof row.type !== 'string') row = row.parent;
    expect(StyleSheet.flatten(row?.props.style)).toEqual(
      expect.objectContaining({ flexWrap: 'wrap' }),
    );
  });

  it("keeps every locale's expiry labels short enough to share one narrow row", () => {
    const keys = ['expiry30Days', 'expiry90Days', 'expiryNever'] as const;
    const translationsDir = path.join(__dirname, '../../../i18n/raw-i18n/translations');
    const tooLong = fs.readdirSync(translationsDir).flatMap((file) => {
      const { ApiScreen } = JSON.parse(fs.readFileSync(path.join(translationsDir, file), 'utf8'));
      return keys
        .map((key) => `${file}: ${ApiScreen[key]}`)
        .filter((entry) => entry.split(': ')[1].length > MAX_EXPIRY_LABEL_LENGTH);
    });
    expect(tooLong).toEqual([]);
  });

  it('caps the key name at 64 characters', async () => {
    await renderScreen();
    await flushEffects();

    expect(screen.getByPlaceholderText(LL.ApiScreen.keyNamePlaceholder()).props.maxLength).toBe(64);
  });
  it('defaults to both scopes and 90 days expiry', async () => {
    await renderScreen();

    await typeName('CI bot');
    await pressCreate();

    await waitFor(() =>
      expect(apiKeyCreateMock).toHaveBeenCalledWith({
        variables: {
          input: {
            name: 'CI bot',
            scopes: ['READ', 'RECEIVE'],
            expireInDays: 90,
          },
        },
      }),
    );
    // The created key opens its secret behind the guard, whose lease settles after.
    await flushEffects();
  });

  it('reveals the one-time secret with copy, share and screen security', async () => {
    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });

    await renderScreen();

    await typeName('CI bot');
    await pressCreate();

    expect(await screen.findByText(API_KEY_SECRET)).toBeTruthy();
    expect(screen.getByText(LL.ApiScreen.secretWarning())).toBeTruthy();
    expect(acquireScreenSecurity).toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('api-key-secret'));
    expect(Clipboard.setString).toHaveBeenCalledWith(API_KEY_SECRET);

    await fireEvent.press(screen.getByTestId(LL.common.share()));
    await waitFor(() => expect(shareSpy).toHaveBeenCalledWith({ message: API_KEY_SECRET }));
  });

  it('shows an error and stays on the form when the mutation fails', async () => {
    apiKeyCreateMock.mockRejectedValueOnce(new Error('boom'));

    await renderScreen();

    await typeName('CI bot');
    await pressCreate();

    expect(await screen.findByText(LL.ApiScreen.createError())).toBeTruthy();
    expect(screen.queryByText(LL.ApiScreen.secretWarning())).toBeNull();
  });

  it('shows an error when the response is missing the secret', async () => {
    apiKeyCreateMock.mockResolvedValueOnce({
      data: {
        apiKeyCreate: {
          apiKey: {
            __typename: 'ApiKey' as const,
            id: 'key-2',
            name: 'CI bot',
            createdAt: 1700000000,
            revoked: false,
            expired: false,
            lastUsedAt: null,
            expiresAt: null,
            scopes: ['READ'],
            readOnly: false,
          },
          apiKeySecret: '',
        },
      },
    });

    await renderScreen();

    await typeName('CI bot');
    await pressCreate();

    expect(await screen.findByText(LL.ApiScreen.createError())).toBeTruthy();
    expect(screen.queryByText(LL.ApiScreen.secretWarning())).toBeNull();
  });
});
