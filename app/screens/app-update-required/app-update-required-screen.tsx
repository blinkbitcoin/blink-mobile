import React from "react"
import { Platform, View } from "react-native"
import DeviceInfo from "react-native-device-info"

import { Divider, makeStyles, Text, useTheme } from "@rn-vui/themed"

import { radius } from "@app/rne-theme/radius"
import { staticSurface } from "@app/rne-theme/surfaces"
import { IconNamesType } from "@app/components/atomic/galoy-icon"
import { GaloyPrimaryButton } from "@app/components/atomic/galoy-primary-button"
import { SettingItemRow } from "@app/components/card-screen"
import { CloseHeader } from "@app/components/close-header"
import { IconHero } from "@app/components/icon-hero"
import { StepLayout } from "@app/components/step-layout"
import { useI18nContext } from "@app/i18n/i18n-react"
import { useHardwareBackGuard } from "@app/screens/account-migration/hooks/use-hardware-back-guard"
import { testProps } from "@app/utils/testProps"

import { useAppUpdate } from "@app/components/app-update/app-update-prompt-provider"

type Reason = {
  icon: IconNamesType
  title: string
  description: string
}

const HERO_ICON_SIZE = 32
const DIVIDER_WIDTH = 1

/**
 * The mandatory update once its popup has spent its dismissals: from the next app start
 * it stands in for the home, with no close control, and takes neither the swipe nor the
 * hardware back. Update opens the store Update now opens; coming back without the update
 * finds it still up. Only iOS names its store: an Android install updates from whichever
 * store installed it, or from the releases.
 */
export const AppUpdateRequiredScreen: React.FC = () => {
  const { LL } = useI18nContext()
  const styles = useStyles()
  const {
    theme: { colors },
  } = useTheme()
  const { openStore } = useAppUpdate()

  /** No handler: a blocking screen swallows the hardware back rather than letting the
   *  app go. */
  useHardwareBackGuard(undefined)

  const reasons: Reason[] = [
    {
      icon: "shield",
      title: LL.AppUpdate.securityFixesTitle(),
      description: LL.AppUpdate.securityFixesDescription(),
    },
    {
      icon: "warning",
      title: LL.AppUpdate.noOutdatedTitle(),
      description: LL.AppUpdate.noOutdatedDescription(),
    },
    {
      icon: "headset",
      title: LL.AppUpdate.betterSupportTitle(),
      description: LL.AppUpdate.betterSupportDescription(),
    },
  ]

  /** The header row is kept, empty, so the hero sits where it does on the other blocking
   *  screens instead of climbing into the gap. */
  return (
    <StepLayout
      headerShown={false}
      contentStyle={styles.content}
      header={<CloseHeader isHidden testID="app-update-required-close" />}
      footer={
        <GaloyPrimaryButton
          title={LL.AppUpdate.update()}
          onPress={openStore}
          {...testProps("app-update-required-update")}
        />
      }
    >
      <IconHero
        icon="download"
        iconColor={colors.accent}
        iconSize={HERO_ICON_SIZE}
        title={LL.AppUpdate.requiredTitle()}
        subtitle={
          <Text type="p3" style={styles.lead}>
            {LL.AppUpdate.requiredLead()}
          </Text>
        }
      />
      <View style={styles.reasonsCard} {...testProps("app-update-required-reasons")}>
        {reasons.map((reason, index) => (
          <React.Fragment key={reason.icon}>
            {index > 0 && (
              <Divider
                color={colors.neutral}
                width={DIVIDER_WIDTH}
                style={styles.divider}
              />
            )}
            <SettingItemRow
              leftIcon={reason.icon}
              title={reason.title}
              subtitle={reason.description}
              rightIcon={null}
              containerStyle={styles.reasonRow}
              titleStyle={styles.reasonText}
              subtitleStyle={styles.reasonText}
            />
          </React.Fragment>
        ))}
      </View>
      <Text type="p3" style={styles.storeLine}>
        {Platform.OS === "ios"
          ? LL.AppUpdate.requiredStoreLineAppStore()
          : LL.AppUpdate.requiredStoreLine()}
      </Text>
      <Text
        type="p4"
        style={styles.version}
        {...testProps("app-update-required-version")}
      >
        {LL.AppUpdate.requiredVersion({ version: DeviceInfo.getReadableVersion() })}
      </Text>
    </StepLayout>
  )
}

const useStyles = makeStyles(({ colors }) => ({
  content: {
    paddingTop: 16,
  },
  lead: {
    color: colors.textSecondary,
    textAlign: "center",
  },
  /** On the static card surface: the reasons are read, never pressed. */
  reasonsCard: {
    marginTop: 30,
    marginHorizontal: 20,
    ...staticSurface(colors),
    borderRadius: radius.default,
    overflow: "hidden",
  },
  divider: {
    marginHorizontal: 10,
  },
  reasonRow: {
    backgroundColor: colors.transparent,
    borderRadius: 0,
  },
  reasonText: {
    lineHeight: 18,
  },
  storeLine: {
    marginTop: 20,
    marginHorizontal: 20,
    color: colors.textSecondary,
  },
  version: {
    marginTop: 20,
    marginHorizontal: 20,
    color: colors.textMuted,
  },
}))
