import { loadLocale } from '@app/i18n/i18n-util.sync';
import { light } from '@app/rne-theme/colors';
import { CardPersonalInformationScreen } from '@app/screens/card-screen/onboarding/card-flow/personal-information-screen';
import { act, fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ContextForScreen } from '../../../../../__tests__/screens/helper';

jest.mock('@react-native-community/blur', () => ({
  BlurView: 'BlurView',
}));

jest.mock('react-native-linear-gradient', () => ({
  LinearGradient: 'LinearGradient',
}));

const mockNavigate = jest.fn();
const mockDropdown = jest.fn();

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
    DropdownComponent: (props: {
      testID: string;
      onValueChange: (value: string) => void;
      options: { value: string; label: string }[];
      selectedValue: string | undefined;
      placeholder: string;
    }) => {
      mockDropdown(props);
      return (
        <TouchableOpacity
          testID={props.testID}
          onPress={() => props.onValueChange(`${props.testID}-value`)}
        >
          <Text>{props.testID}</Text>
        </TouchableOpacity>
      );
    },
    DropdownOption: {},
  };
});

describe('CardPersonalInformationScreen', () => {
  beforeEach(() => {
    loadLocale('en');
    jest.clearAllMocks();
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

  it('draws every field title in the secondary text color, as the design does', async () => {
    const { getByText } = await render(
      <ContextForScreen>
        <CardPersonalInformationScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    const titles = ['Occupation', 'Annual salary', 'Account purpose', 'Expected monthly spending'];
    titles.forEach((title) => {
      expect(StyleSheet.flatten(getByText(title).props.style).color).toBe(light.textSecondary);
    });
  });

  it("prompts each field with the design's placeholder", async () => {
    await render(
      <ContextForScreen>
        <CardPersonalInformationScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    const placeholders = mockDropdown.mock.calls.map(
      ([props]: [{ placeholder: string }]) => props.placeholder,
    );
    expect(new Set(placeholders)).toEqual(
      new Set(['Select', 'Select salary', 'Select purpose', 'Select your spending range']),
    );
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

  it('carries the answers to the terms step once every field is selected', async () => {
    const { getByText, getByTestId } = await render(
      <ContextForScreen>
        <CardPersonalInformationScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    await act(async () => {
      await fireEvent.press(getByTestId('occupation-dropdown'));
      await fireEvent.press(getByTestId('annual-salary-dropdown'));
      await fireEvent.press(getByTestId('account-purpose-dropdown'));
      await fireEvent.press(getByTestId('expected-monthly-spending-dropdown'));
    });

    await act(async () => {
      await fireEvent.press(getByText('Continue'));
    });

    expect(mockNavigate).toHaveBeenCalledWith('cardOnboardingAcknowledgementScreen', {
      occupation: 'occupation-dropdown-value',
      annualSalary: 'annual-salary-dropdown-value',
      accountPurpose: 'account-purpose-dropdown-value',
      expectedMonthlyVolume: 'expected-monthly-spending-dropdown-value',
    });
  });

  it('ignores the submit handler while a field is still missing', async () => {
    const { getByTestId } = await render(
      <ContextForScreen>
        <CardPersonalInformationScreen />
      </ContextForScreen>,
    );

    await act(async () => {});

    await act(async () => {
      await fireEvent.press(getByTestId('occupation-dropdown'));
      await fireEvent.press(getByTestId('annual-salary-dropdown'));
      await fireEvent.press(getByTestId('account-purpose-dropdown'));
    });

    const button = primaryButton();
    expect(button.disabled).toBe(true);
    expect(button.title).toBe('Select');

    // The button is disabled, so call its handler directly to reach the guard
    await act(async () => {
      (button.onPress as () => void)();
    });

    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
