import React, { useState } from "react"
import { StyleProp, ViewStyle } from "react-native"

import { useI18nContext } from "@app/i18n/i18n-react"

import { GaloyTertiaryButton } from "../atomic/galoy-tertiary-button"
import ContactModal, { SupportChannels } from "../contact-modal/contact-modal"

export const ContactSupportButton = ({
  containerStyle,
}: {
  containerStyle?: StyleProp<ViewStyle>
}) => {
  const [showContactSupport, setShowContactSupport] = useState(false)
  const { LL } = useI18nContext()

  return (
    <>
      <ContactModal
        isVisible={showContactSupport}
        toggleModal={() => setShowContactSupport(!showContactSupport)}
        supportChannels={[
          SupportChannels.Faq,
          SupportChannels.StatusPage,
          SupportChannels.Email,
        ]}
      />
      <GaloyTertiaryButton
        containerStyle={containerStyle}
        title={LL.support.contactUs()}
        onPress={() => setShowContactSupport(true)}
      />
    </>
  )
}
