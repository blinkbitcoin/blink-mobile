import { loadLocale } from '@app/i18n/i18n-util.sync';
import { CardPersonalInformationScreen } from '@app/screens/card-screen/onboarding/card-flow/personal-information-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ContextForScreen } from '../../../../../__tests__/screens/helper';

jest.mock('@react-native-community/blur', () => ({
  BlurView: 'BlurView',
}));

jest.mock('react-native-linear-gradient', () => ({
  LinearGradient: 'LinearGradient',
}));

const mockNavigate = jest.fn();

type PrimaryButtonProps = React.ComponentProps<
  typeof import('@app/components/atomic/blink-primary-button').BlinkPrimaryButton
>;

/** Records the props the screen hands its primary button, and still renders the real one. */
const mockPrimaryButton = jest.fn<void, [PrimaryButtonProps]>();
jest.mock('@app/components/atomic/blink-primary-button', () => {
  const actual = jest.requireActual('@app/components/atomic/blink-primary-button');
  return {
    ...actual,
    BlinkPrimaryButton: (props: PrimaryButtonProps) => {
      mockPrimaryButton(props);
      return <actual.BlinkPrimaryButton {...props} />;
    },
  };
});

/** The props of the button as last rendered. */
const primaryButton = (): PrimaryButtonProps => {
  const { calls } = mockPrimaryButton.mock;
  if (calls.length === 0) throw new Error('BlinkPrimaryButton was never rendered');
  return calls[calls.length - 1][0];
};

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: () => ({
      navigate: mockNavigate,
    }),
  };
});

jest.mock('@app/components/card-screen', () => {
  const { TouchableOpacity, Text } = jest.requireActual('react-native');
  return {
    DropdownComponent: ({
      testID,
      onValueChange,
    }: {
      testID: string;
      onValueChange: (value: string) => void;
      options: { value: string; label: string }[];
      selectedValue: string | undefined;
      placeholder: string;
    }) => (
      <TouchableOpacity testID={testID} onPress={() => onValueChange('selected-value')}>
        <Text>{testID}</Text>
      </TouchableOpacity>
    ),
    DropdownOption: {},
  };
});

describe('CardPersonalInformationScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders without crashing', async () => {
    const { toJSON } = await render(
      <ContextForScreen>
        <CardPersonalInformationScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(toJSON()).toBeTruthy();
  });

  it('displays occupation label', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardPersonalInformationScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(getByText('Occupation')).toBeTruthy();
  });

  it('displays annual salary label', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardPersonalInformationScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(getByText('Annual salary')).toBeTruthy();
  });

  it('displays account purpose label', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardPersonalInformationScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(getByText('Account purpose')).toBeTruthy();
  });

  it('displays expected monthly spending label', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardPersonalInformationScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(getByText('Expected monthly spending')).toBeTruthy();
  });

  it('button is disabled initially with no selections', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardPersonalInformationScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    const button = getByText('Select');
    await act(async () => {
      await fireEvent.press(button);
    });

    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('button text is select when not all fields are selected', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardPersonalInformationScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    expect(getByText('Select')).toBeTruthy();
  });

  it('navigates to the acknowledgement screen once all fields are selected', async () => {
    jest.useFakeTimers();

    const { getByText, getByTestId } = await render(
      <ContextForScreen>
        <CardPersonalInformationScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    await act(async () => {
      await fireEvent.press(getByTestId('Select your occupation'));
      await fireEvent.press(getByTestId('Select your salary range'));
      await fireEvent.press(getByTestId('Select purpose'));
      await fireEvent.press(getByTestId('Select your spending range'));
    });

    await act(async () => {
      await fireEvent.press(getByText('Submit application'));
    });

    await act(async () => {
      jest.advanceTimersByTime(500);
    });

    expect(mockNavigate).toHaveBeenCalledWith('cardOnboardingAcknowledgementScreen');
  });

  it('ignores the submit handler while a field is still missing', async () => {
    jest.useFakeTimers();

    const { getByTestId } = await render(
      <ContextForScreen>
        <CardPersonalInformationScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    await act(async () => {
      await fireEvent.press(getByTestId('Select your occupation'));
      await fireEvent.press(getByTestId('Select your salary range'));
      await fireEvent.press(getByTestId('Select purpose'));
    });

    const button = primaryButton();
    expect(button.disabled).toBe(true);
    expect(button.title).toBe('Select');

    // The button is disabled, so call its handler directly to reach the guard
    await act(async () => {
      (button.onPress as () => void)();
    });
    await act(async () => {
      jest.advanceTimersByTime(500);
    });

    expect(primaryButton().loading).toBe(false);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('shows a loading button for 500ms before navigating', async () => {
    jest.useFakeTimers();

    const { getByText, getByTestId } = await render(
      <ContextForScreen>
        <CardPersonalInformationScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    await act(async () => {
      await fireEvent.press(getByTestId('Select your occupation'));
      await fireEvent.press(getByTestId('Select your salary range'));
      await fireEvent.press(getByTestId('Select purpose'));
      await fireEvent.press(getByTestId('Select your spending range'));
    });

    expect(primaryButton().disabled).toBe(false);

    await act(async () => {
      await fireEvent.press(getByText('Submit application'));
    });

    const loadingButton = primaryButton();
    expect(loadingButton.loading).toBe(true);
    expect(loadingButton.disabled).toBe(true);

    await act(async () => {
      jest.advanceTimersByTime(499);
    });
    expect(mockNavigate).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(1);
    });

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(primaryButton().loading).toBe(false);
  });
});
