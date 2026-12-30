import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { useCirclesCard } from '@app/screens/people-screen/circles/use-circles-card';
import { ThemeProvider } from '@rn-vui/themed';
import { act, render } from '@testing-library/react-native';
import { Share as NativeShare, View } from 'react-native';
import Share from 'react-native-share';

const mockUseCirclesQuery = jest.fn();
jest.mock('@app/graphql/generated', () => ({
  ...jest.requireActual('@app/graphql/generated'),
  useCirclesQuery: (...args: unknown[]) => mockUseCirclesQuery(...args),
}));

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({
    appConfig: { blinkInstance: { lnAddressHostname: 'blink.sv' } },
  }),
}));

type CircleProps = {
  heading: string;
  value: number;
  minValue: number;
  maxValue: number;
  description: string;
  subtitle: string;
  subtitleGreen: boolean;
  bubble: boolean;
  countUpDuration: number;
};
const mockCircleProps: CircleProps[] = [];
jest.mock('@app/components/circle', () => ({
  Circle: (props: CircleProps) => {
    mockCircleProps.push(props);
    return null;
  },
}));

jest.mock('@app/assets/logo/app-logo-dark.svg', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  return {
    __esModule: true,
    default: (props: { height: number }) =>
      ReactActual.createElement(Text, null, `dark-logo-${props.height}`),
  };
});
jest.mock('@app/assets/logo/blink-logo-light.svg', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  return {
    __esModule: true,
    default: (props: { height: number }) =>
      ReactActual.createElement(Text, null, `light-logo-${props.height}`),
  };
});

let mockModeOverride: 'light' | 'dark' | undefined;
jest.mock('@rn-vui/themed', () => {
  const actual = jest.requireActual('@rn-vui/themed');
  return {
    ...actual,
    useTheme: () => {
      const result = actual.useTheme();
      if (!mockModeOverride) return result;
      return { ...result, theme: { ...result.theme, mode: mockModeOverride } };
    },
  };
});

const mockCaptureRef = jest.fn();
jest.mock('react-native-view-shot', () => ({
  captureRef: (...args: unknown[]) => mockCaptureRef(...args),
}));

const mockCrashlyticsLog = jest.fn();
jest.mock('@react-native-firebase/crashlytics', () =>
  jest.requireActual('@mocks/firebase-modular').fromNamespaced('getCrashlytics', () => ({
    log: (message: string) => mockCrashlyticsLog(message),
  })),
);

loadLocale('en');

const welcomeProfile = {
  allTimePoints: 0,
  allTimeRank: 12,
  innerCircleAllTimeCount: 5,
  innerCircleThisMonthCount: 2,
  outerCircleAllTimeCount: 40,
  outerCircleThisMonthCount: 3,
  thisMonthPoints: 0,
  thisMonthRank: 4,
};

const circlesData = (profile: typeof welcomeProfile | null, username: string | null = 'alice') => ({
  me: { username, defaultAccount: { welcomeProfile: profile } },
});

type HookResult = ReturnType<typeof useCirclesCard>;

type HarnessProps = {
  mountImage: boolean;
  onHook: (hook: HookResult) => void;
};

const Harness = ({ mountImage, onHook }: HarnessProps) => {
  const hook = useCirclesCard();
  onHook(hook);
  return mountImage ? <View testID="harness">{hook.ShareImg}</View> : null;
};

const renderCard = async ({ mountImage = true } = {}) => {
  const result: { current?: HookResult } = {};
  const onHook = (hook: HookResult) => {
    result.current = hook;
  };
  const utils = await render(
    <ThemeProvider>
      <TypesafeI18n locale="en">
        <Harness mountImage={mountImage} onHook={onHook} />
      </TypesafeI18n>
    </ThemeProvider>,
  );
  return { ...utils, result: result as { current: HookResult } };
};

const nativeShareSpy = jest.spyOn(NativeShare, 'share');
const shareOpen = Share.open as jest.Mock;

describe('useCirclesCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCircleProps.length = 0;
    mockModeOverride = undefined;
    nativeShareSpy.mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    shareOpen.mockResolvedValue({ success: true });
    mockCaptureRef.mockResolvedValue('file:///tmp/circles.jpg');
    mockUseCirclesQuery.mockReturnValue({ data: circlesData(welcomeProfile) });
  });

  describe('share image', () => {
    it('renders nothing when there is no welcome profile', async () => {
      mockUseCirclesQuery.mockReturnValue({ data: circlesData(null) });

      const { getByTestId } = await renderCard();

      expect(getByTestId('harness').children).toHaveLength(0);
      expect(mockCircleProps).toHaveLength(0);
    });

    it('renders nothing while there is no data yet', async () => {
      mockUseCirclesQuery.mockReturnValue({ data: undefined });

      const { getByTestId } = await renderCard();

      expect(getByTestId('harness').children).toHaveLength(0);
    });

    it("renders the user's lightning address, explainer, rank and call to action", async () => {
      const { getByText } = await renderCard();

      expect(getByText('My Blink Circles')).toBeTruthy();
      expect(getByText('alice@blink.sv')).toBeTruthy();
      expect(getByText("I'm driving Bitcoin adoption with Blink!")).toBeTruthy();
      expect(getByText('#4 this month and #12 all time!')).toBeTruthy();
      expect(getByText('Build your circles')).toBeTruthy();
      expect(getByText('get.blink.sv')).toBeTruthy();
    });

    it('uses the dark logo because the image is always rendered in dark mode', async () => {
      const { getByText, queryByText } = await renderCard();

      expect(getByText('dark-logo-60')).toBeTruthy();
      expect(queryByText('light-logo-60')).toBeNull();
    });

    it('uses the light logo when the theme reports light mode', async () => {
      mockModeOverride = 'light';

      const { getByText, queryByText } = await renderCard();

      expect(getByText('light-logo-60')).toBeTruthy();
      expect(queryByText('dark-logo-60')).toBeNull();
    });

    it("draws the inner and outer circles with this month's growth", async () => {
      await renderCard();

      const [inner, outer] = mockCircleProps.slice(-2);
      expect(inner).toEqual({
        heading: 'Inner Circle',
        value: 5,
        minValue: 1,
        maxValue: 180,
        description: 'people \nI welcomed',
        subtitle: '+ 2 this month',
        subtitleGreen: true,
        bubble: true,
        countUpDuration: 0,
      });
      expect(outer).toEqual({
        heading: 'Outer Circle',
        value: 40,
        minValue: 1,
        maxValue: 180,
        description: 'people welcomed by my circle',
        subtitle: '+ 3 this month',
        subtitleGreen: true,
        bubble: true,
        countUpDuration: 0,
      });
    });

    it('leaves the circle subtitles empty when nobody joined this month', async () => {
      mockUseCirclesQuery.mockReturnValue({
        data: circlesData({
          ...welcomeProfile,
          innerCircleThisMonthCount: 0,
          outerCircleThisMonthCount: 0,
        }),
      });

      await renderCard();

      const [inner, outer] = mockCircleProps.slice(-2);
      expect(inner.subtitle).toBe('');
      expect(outer.subtitle).toBe('');
    });

    it('uses an empty username in the lightning address when the user has none', async () => {
      mockUseCirclesQuery.mockReturnValue({ data: circlesData(welcomeProfile, null) });

      const { getByText } = await renderCard();

      expect(getByText('@blink.sv')).toBeTruthy();
    });
  });

  describe('share', () => {
    it('shares the invite link when there is no welcome profile', async () => {
      mockUseCirclesQuery.mockReturnValue({ data: circlesData(null) });
      const { result } = await renderCard();

      await act(() => result.current.share());

      expect(nativeShareSpy).toHaveBeenCalledWith({
        message: 'https://get.blink.sv/alice',
      });
      expect(mockCaptureRef).not.toHaveBeenCalled();
      expect(shareOpen).not.toHaveBeenCalled();
    });

    it('shares the bare invite link when there is no data at all', async () => {
      mockUseCirclesQuery.mockReturnValue({ data: undefined });
      const { result } = await renderCard();

      await act(() => result.current.share());

      expect(nativeShareSpy).toHaveBeenCalledWith({ message: 'https://get.blink.sv' });
    });

    it('shares the invite link when the user has welcomed nobody yet', async () => {
      mockUseCirclesQuery.mockReturnValue({
        data: circlesData({ ...welcomeProfile, innerCircleAllTimeCount: 0 }),
      });
      const { result } = await renderCard();

      await act(() => result.current.share());

      expect(nativeShareSpy).toHaveBeenCalledWith({
        message: 'https://get.blink.sv/alice',
      });
      expect(shareOpen).not.toHaveBeenCalled();
    });

    it('captures the circles image as a jpg and opens the share sheet with it', async () => {
      const { result } = await renderCard();

      await act(() => result.current.share());

      expect(mockCaptureRef).toHaveBeenCalledTimes(1);
      const [ref, options] = mockCaptureRef.mock.calls[0];
      expect(ref.current).not.toBeNull();
      expect(options).toEqual({ format: 'jpg', quality: 1.0 });
      expect(shareOpen).toHaveBeenCalledWith({
        fileName: "alice's Blink Circles",
        title: "alice's Blink Circles",
        url: 'file:///tmp/circles.jpg',
        type: 'image/jpeg',
        message: "I'm driving Bitcoin adoption using Blink. #blinkcircles @blinkbtc",
      });
      expect(nativeShareSpy).not.toHaveBeenCalled();
      expect(mockCrashlyticsLog).not.toHaveBeenCalled();
    });

    it('does nothing when the share image has not been mounted', async () => {
      const { result } = await renderCard({ mountImage: false });

      await act(() => result.current.share());

      expect(mockCaptureRef).not.toHaveBeenCalled();
      expect(shareOpen).not.toHaveBeenCalled();
      expect(nativeShareSpy).not.toHaveBeenCalled();
    });

    it('logs to crashlytics when the user dismisses the share sheet', async () => {
      shareOpen.mockRejectedValue(new Error('User did not share'));
      const { result } = await renderCard();

      await act(() => result.current.share());

      expect(mockCrashlyticsLog).toHaveBeenCalledWith("User didn't share");
    });

    it('logs to crashlytics when sharing the invite link fails', async () => {
      mockUseCirclesQuery.mockReturnValue({ data: circlesData(null) });
      nativeShareSpy.mockRejectedValue(new Error('boom'));
      const { result } = await renderCard();

      await act(() => result.current.share());

      expect(mockCrashlyticsLog).toHaveBeenCalledWith("User didn't share");
    });
  });
});
