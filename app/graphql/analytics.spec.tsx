import { AnalyticsContainer } from '@app/graphql/analytics';
import { useAnalyticsQuery } from '@app/graphql/generated';
import { IsAuthedContextProvider } from '@app/graphql/is-authed-context';
import { AccountLevel, LevelContextProvider } from '@app/graphql/level-context';
import { render } from '@testing-library/react-native';

const mockSetUserProperty = jest.fn();
const mockSetUserId = jest.fn();
const mockSetUserProperties = jest.fn();

jest.mock('@react-native-firebase/analytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getAnalytics', {
    __esModule: true,
    default: () => ({
      setUserProperty: mockSetUserProperty,
      setUserId: mockSetUserId,
      setUserProperties: mockSetUserProperties,
    }),
  }),
);

jest.mock('@app/graphql/generated', () => ({
  useAnalyticsQuery: jest.fn(),
}));

let mockBlinkInstanceName = 'Blink';
jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { name: mockBlinkInstanceName } },
  }),
}));

const mockUseAnalyticsQuery = useAnalyticsQuery as jest.Mock;

type AnalyticsData = {
  me?: { username?: string | null; id?: string | null } | null;
  globals?: { network?: string | null } | null;
};

const levelValue = (currentLevel: AccountLevel) => ({
  isAtLeastLevelZero: currentLevel !== AccountLevel.NonAuth,
  isAtLeastLevelOne: currentLevel === AccountLevel.One,
  isAtLeastLevelTwo: false,
  isAtLeastLevelThree: false,
  currentLevel,
});

const renderContainer = async ({
  isAuthed = true,
  level = levelValue(AccountLevel.One),
}: {
  isAuthed?: boolean;
  level?: ReturnType<typeof levelValue>;
} = {}) =>
  render(
    <IsAuthedContextProvider value={isAuthed}>
      <LevelContextProvider value={level}>
        <AnalyticsContainer />
      </LevelContextProvider>
    </IsAuthedContextProvider>,
  );

const setData = (data: AnalyticsData | undefined) => {
  mockUseAnalyticsQuery.mockReturnValue({ data });
};

describe('AnalyticsContainer', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBlinkInstanceName = 'Blink';
    setData(undefined);
  });

  it('renders nothing', async () => {
    const { toJSON } = await renderContainer();

    expect(toJSON()).toBeNull();
  });

  it('queries from the cache first and only once authed', async () => {
    await renderContainer({ isAuthed: true });

    expect(mockUseAnalyticsQuery).toHaveBeenCalledWith({
      skip: false,
      fetchPolicy: 'cache-first',
    });
  });

  it('skips the query when not authed', async () => {
    await renderContainer({ isAuthed: false });

    expect(mockUseAnalyticsQuery).toHaveBeenCalledWith({
      skip: true,
      fetchPolicy: 'cache-first',
    });
  });

  it('reports the user id, username presence and network from the query', async () => {
    setData({
      me: { username: 'satoshi', id: 'user-1' },
      globals: { network: 'mainnet' },
    });

    await renderContainer();

    expect(mockSetUserProperty).toHaveBeenCalledWith('hasUsername', 'true');
    expect(mockSetUserId).toHaveBeenCalledWith('user-1');
    expect(mockSetUserProperties).toHaveBeenCalledWith({ network: 'mainnet' });
  });

  it('reports no username and sets neither id nor network while data is missing', async () => {
    await renderContainer();

    expect(mockSetUserProperty).toHaveBeenCalledWith('hasUsername', 'false');
    expect(mockSetUserId).not.toHaveBeenCalled();
    expect(mockSetUserProperties).not.toHaveBeenCalled();
  });

  it('reports no username when the user has none', async () => {
    setData({ me: { username: null, id: null }, globals: { network: null } });

    await renderContainer();

    expect(mockSetUserProperty).toHaveBeenCalledWith('hasUsername', 'false');
    expect(mockSetUserId).not.toHaveBeenCalled();
    expect(mockSetUserProperties).not.toHaveBeenCalled();
  });

  it('reports the account level and the blink instance name', async () => {
    mockBlinkInstanceName = 'Staging';

    await renderContainer({ level: levelValue(AccountLevel.Zero) });

    expect(mockSetUserProperty).toHaveBeenCalledWith('accountLevel', 'ZERO');
    expect(mockSetUserProperty).toHaveBeenCalledWith('galoyInstance', 'Staging');
  });

  it('reports again when the data or level changes', async () => {
    const { rerender } = await renderContainer();
    mockSetUserProperty.mockClear();

    setData({ me: { username: 'alice', id: 'user-2' }, globals: { network: 'signet' } });
    await rerender(
      <IsAuthedContextProvider value={true}>
        <LevelContextProvider value={levelValue(AccountLevel.Two)}>
          <AnalyticsContainer />
        </LevelContextProvider>
      </IsAuthedContextProvider>,
    );

    expect(mockSetUserProperty).toHaveBeenCalledWith('hasUsername', 'true');
    expect(mockSetUserProperty).toHaveBeenCalledWith('accountLevel', 'TWO');
    expect(mockSetUserId).toHaveBeenCalledWith('user-2');
    expect(mockSetUserProperties).toHaveBeenCalledWith({ network: 'signet' });
    // the instance name did not change, so it is not reported again
    expect(mockSetUserProperty).not.toHaveBeenCalledWith('galoyInstance', 'Blink');
  });
});
