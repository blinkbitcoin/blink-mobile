import React, { useState } from "react"

import ContactModal, {
  SupportChannels,
} from "@app/components/contact-modal/contact-modal"
import { DisabledFeature } from "@app/components/disabled-feature"
import { useEnhancedModePrompt } from "@app/components/enhanced-mode-prompt"
import { useSelfCustodialAccountMode } from "@app/self-custodial/hooks/use-self-custodial-account-mode"
import { useI18nContext } from "@app/i18n/i18n-react"

import { SettingsRow } from "../row"

export const NeedHelpSetting: React.FC = () => {
  const { LL } = useI18nContext()
  const { isAnonMode } = useSelfCustodialAccountMode()
  const { promptEnhancedMode } = useEnhancedModePrompt()

  const [isModalVisible, setIsModalVisible] = useState(false)
  const toggleModal = () => setIsModalVisible((x) => !x)

  return (
    <>
      <DisabledFeature
        disabled={isAnonMode}
        onDisabledPress={promptEnhancedMode}
        accessibilityLabel={LL.support.contactUs()}
      >
        <SettingsRow
          title={LL.support.contactUs()}
          leftGaloyIcon="headset"
          action={toggleModal}
        />
      </DisabledFeature>
      <ContactModal
        isVisible={isModalVisible}
        toggleModal={toggleModal}
        supportChannels={[
          SupportChannels.Faq,
          SupportChannels.StatusPage,
          SupportChannels.EmailCopy,
        ]}
      />
    </>
  )
}
