import { PhoneCodeChannelType } from '@app/graphql/generated';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { PhoneChannelButton } from '@app/screens/phone-auth-screen/phone-channel-buttons';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { ActivityIndicator, StyleSheet, View, type ViewStyle } from 'react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

loadLocale('en');
const LL = i18nObject('en');

type Props = React.ComponentProps<typeof PhoneChannelButton>;

const renderButton = (props: Partial<Props> = {}) => {
  const submit = jest.fn();
  render(
    <ContextForScreen>
      <PhoneChannelButton
        phoneCodeChannel={PhoneCodeChannelType.Sms}
        captchaLoading={false}
        submit={submit}
        {...props}
      />
    </ContextForScreen>,
  );
  return { submit: props.submit ?? submit };
};

describe('PhoneChannelButton', () => {
  it.each([
    [PhoneCodeChannelType.Sms, LL.PhoneLoginInitiateScreen.sms()],
    [PhoneCodeChannelType.Whatsapp, LL.PhoneLoginInitiateScreen.whatsapp()],
    [PhoneCodeChannelType.Telegram, LL.PhoneLoginInitiateScreen.telegram()],
  ])('labels the %s channel and submits that channel when pressed', (channel, label) => {
    const { submit } = renderButton({ phoneCodeChannel: channel });

    fireEvent.press(screen.getByText(label));

    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(channel);
  });

  it('does not submit while disabled', () => {
    const { submit } = renderButton({ isDisabled: true });

    fireEvent.press(screen.getByText(LL.PhoneLoginInitiateScreen.sms()));

    expect(submit).not.toHaveBeenCalled();
  });

  it('shows a spinner in place of the label while the captcha loads', () => {
    renderButton({ captchaLoading: true });

    expect(screen.queryByText(LL.PhoneLoginInitiateScreen.sms())).toBeNull();
    expect(screen.UNSAFE_getByType(ActivityIndicator)).toBeTruthy();
  });

  it("pins itself to the bottom and layers the caller's style on top", () => {
    renderButton({ customStyle: { marginBottom: 14 } });

    const wrapper = screen
      .UNSAFE_getAllByType(View)
      .find((view) => StyleSheet.flatten(view.props.style)?.justifyContent === 'flex-end');
    const style = StyleSheet.flatten(wrapper?.props.style) as ViewStyle;

    expect(style).toMatchObject({ flex: 1, justifyContent: 'flex-end', marginBottom: 14 });
  });
});
