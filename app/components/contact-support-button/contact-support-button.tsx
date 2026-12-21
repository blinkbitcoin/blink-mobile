import { useAppConfig } from '@app/hooks';
import { useI18nContext } from '@app/i18n/i18n-react';
import { isIos } from '@app/utils/helper';
import { useState } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { getReadableVersion } from 'react-native-device-info';

import { BlinkTertiaryButton } from '../atomic/blink-tertiary-button';
import ContactModal, { SupportChannels } from '../contact-modal/contact-modal';

export const ContactSupportButton = ({
  containerStyle,
}: {
  containerStyle?: StyleProp<ViewStyle>;
}) => {
  const [showContactSupport, setShowContactSupport] = useState(false);
  const { LL } = useI18nContext();
  const { appConfig } = useAppConfig();
  const { name: bankName } = appConfig.blinkInstance;

  const messageBody = LL.support.defaultSupportMessage({
    os: isIos ? 'iOS' : 'Android',
    version: getReadableVersion(),
    bankName,
  });

  const messageSubject = LL.support.defaultEmailSubject({
    bankName,
  });

  return (
    <>
      <ContactModal
        messageBody={messageBody}
        messageSubject={messageSubject}
        isVisible={showContactSupport}
        toggleModal={() => setShowContactSupport(!showContactSupport)}
        supportChannels={[SupportChannels.Faq, SupportChannels.StatusPage, SupportChannels.Email]}
      />
      <BlinkTertiaryButton
        containerStyle={containerStyle}
        title={LL.support.contactUs()}
        onPress={() => setShowContactSupport(true)}
      />
    </>
  );
};
