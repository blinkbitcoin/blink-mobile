import { PhoneCodeChannelType } from '@app/graphql/generated';
import { i18nObject } from '@app/i18n/i18n-util';
import { loadLocale } from '@app/i18n/i18n-util.sync';
import { PhoneChannelButton } from '@app/screens/phone-auth-screen/phone-channel-buttons';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';

import { ContextForScreen } from '../../../__tests__/screens/helper';

// Host instances of the given type, in render order.
const hostElements = (type: string) => screen.container.queryAll((node) => node.type === type);

loadLocale('en');
const LL = i18nObject('en');

type Props = React.ComponentProps<typeof PhoneChannelButton>;

const renderButton = async (props: Partial<Props> = {}) => {
  const submit = jest.fn();
  await render(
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
  ])('labels the %s channel and submits that channel when pressed', async (channel, label) => {
    const { submit } = await renderButton({ phoneCodeChannel: channel });

    await fireEvent.press(screen.getByText(label));

    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith(channel);
  });

  it('does not submit while disabled', async () => {
    const { submit } = await renderButton({ isDisabled: true });

    await fireEvent.press(screen.getByText(LL.PhoneLoginInitiateScreen.sms()));

    expect(submit).not.toHaveBeenCalled();
  });

  it('shows a spinner in place of the label while the captcha loads', async () => {
    await renderButton({ captchaLoading: true });

    expect(screen.queryByText(LL.PhoneLoginInitiateScreen.sms())).toBeNull();
    expect(hostElements('ActivityIndicator')).toHaveLength(1);
  });

  it("pins itself to the bottom and layers the caller's style on top", async () => {
    await renderButton({ customStyle: { marginBottom: 14 } });

    const wrapper = hostElements('View').find(
      (view) => StyleSheet.flatten(view.props.style)?.justifyContent === 'flex-end',
    );
    const style = StyleSheet.flatten(wrapper?.props.style) as ViewStyle;

    expect(style).toMatchObject({ flex: 1, justifyContent: 'flex-end', marginBottom: 14 });
  });
});
