import { ContactSupportButton } from '@app/components/contact-support-button/contact-support-button';
import TypesafeI18n from '@app/i18n/i18n-react';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Text, View } from 'react-native';

let mockIsIos = false;

jest.mock('@app/utils/helper', () => ({
  ...jest.requireActual('@app/utils/helper'),
  get isIos() {
    return mockIsIos;
  },
}));

jest.mock('@app/hooks', () => ({
  useAppConfig: () => ({ appConfig: { blinkInstance: { name: 'TestBank' } } }),
}));

type MockModalProps = {
  messageBody: string;
  messageSubject: string;
  isVisible: boolean;
  toggleModal: () => void;
  supportChannels: string[];
};

const mockModalProps = jest.fn<void, [MockModalProps]>();

jest.mock('@app/components/contact-modal/contact-modal', () => ({
  ...jest.requireActual('@app/components/contact-modal/contact-modal'),
  __esModule: true,
  default: (props: MockModalProps) => {
    mockModalProps(props);
    return props.isVisible ? (
      <Text testID="contact-modal" onPress={props.toggleModal}>
        modal
      </Text>
    ) : null;
  },
}));

jest.mock('@app/components/atomic/blink-tertiary-button', () => ({
  BlinkTertiaryButton: ({
    title,
    onPress,
    containerStyle,
  }: {
    title: string;
    onPress: () => void;
    containerStyle?: object;
  }) => (
    <View testID="contact-button" style={containerStyle}>
      <Text onPress={onPress}>{title}</Text>
    </View>
  ),
}));

const lastModalProps = () => {
  const lastCall = mockModalProps.mock.calls.at(-1);
  if (!lastCall) throw new Error('ContactModal was never rendered');
  return lastCall[0];
};

const renderButton = async (containerStyle?: object) =>
  render(
    <TypesafeI18n locale="en">
      <ContactSupportButton containerStyle={containerStyle} />
    </TypesafeI18n>,
  );

describe('ContactSupportButton', () => {
  beforeAll(() => loadLocale('en'));

  beforeEach(() => {
    mockIsIos = false;
    mockModalProps.mockClear();
  });

  it("renders a 'Need help? Contact us.' button with the given container style", async () => {
    const { getByText, getByTestId } = await renderButton({ marginTop: 7 });

    expect(getByText('Need help? Contact us.')).toBeTruthy();
    expect(getByTestId('contact-button')).toHaveStyle({ marginTop: 7 });
  });

  it('prepares a hidden modal with an Android support message and the bank subject', async () => {
    const { queryByTestId } = await renderButton();

    expect(queryByTestId('contact-modal')).toBeNull();
    expect(lastModalProps()).toEqual(
      expect.objectContaining({
        isVisible: false,
        messageSubject: 'TestBank - Support',
        messageBody:
          "Hey there! I need some help with TestBank, I'm using the version 1.0.0 on Android.",
        supportChannels: ['faq', 'statusPage', 'email'],
      }),
    );
  });

  it('names iOS in the support message on iOS', async () => {
    mockIsIos = true;
    await renderButton();

    expect(lastModalProps().messageBody).toBe(
      "Hey there! I need some help with TestBank, I'm using the version 1.0.0 on iOS.",
    );
  });

  it('opens the modal on press and toggles it closed again', async () => {
    const { getByText, getByTestId, queryByTestId } = await renderButton();

    await fireEvent.press(getByText('Need help? Contact us.'));
    expect(getByTestId('contact-modal')).toBeTruthy();
    expect(lastModalProps().isVisible).toBe(true);

    await act(() => lastModalProps().toggleModal());
    expect(queryByTestId('contact-modal')).toBeNull();
    expect(lastModalProps().isVisible).toBe(false);
  });
});
