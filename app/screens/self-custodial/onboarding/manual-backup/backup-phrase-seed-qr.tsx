import React, { useMemo } from "react"
import { View } from "react-native"
import Svg, { Path } from "react-native-svg"

import { makeStyles, Text, useTheme } from "@rn-vui/themed"

import { InfoBanner } from "@app/components/info-banner"
import { useI18nContext } from "@app/i18n/i18n-react"

import { buildCheckedSeedQrMatrix, SeedQrMatrix } from "./seed-qr-matrix"

const CARD_SIZE = 250
const CARD_PADDING = 28
const CARD_BORDER = 2
const QR_SIZE = CARD_SIZE - (CARD_PADDING + CARD_BORDER) * 2

/** One rectangle per run of dark modules in a row, in module units. */
const toPath = ({ size, data }: SeedQrMatrix) => {
  let path = ""
  for (let row = 0; row < size; row += 1) {
    let col = 0
    while (col < size) {
      const start = col
      while (col < size && data[row * size + col]) col += 1
      const run = col - start
      if (run > 0) path += `M${start} ${row}h${run}v1h-${run}z`
      else col += 1
    }
  }
  return path
}

type BackupPhraseSeedQrProps = {
  words: string[]
}

/** The backup phrase as a Standard SeedQR, drawn from the matrix that was read back
 *  (see `buildCheckedSeedQrMatrix`). Mount it only inside the screen guard and the
 *  app-lock gate. It has no copy, share, save or long-press action, and screen
 *  readers hear a fixed label, never the digits. */
export const BackupPhraseSeedQr: React.FC<BackupPhraseSeedQrProps> = ({ words }) => {
  const { LL } = useI18nContext()
  const styles = useStyles()
  const {
    theme: { colors },
  } = useTheme()

  const matrix = useMemo(() => buildCheckedSeedQrMatrix(words), [words])
  const path = useMemo(() => (matrix ? toPath(matrix) : ""), [matrix])

  if (!matrix) return null

  return (
    <>
      <View style={styles.centered}>
        <View
          style={styles.card}
          accessible
          accessibilityRole="image"
          accessibilityLabel={LL.BackupScreen.ManualBackup.Phrase.seedQrLabel()}
          testID="backup-phrase-seed-qr"
        >
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            pointerEvents="none"
          >
            <Svg
              width={QR_SIZE}
              height={QR_SIZE}
              viewBox={`0 0 ${matrix.size} ${matrix.size}`}
            >
              <Path d={path} fill={colors.staticBlack} />
            </Svg>
          </View>
        </View>
      </View>

      <InfoBanner>
        <Text style={styles.infoText}>
          {LL.BackupScreen.ManualBackup.Phrase.seedQrInfo()}
        </Text>
      </InfoBanner>
    </>
  )
}

const useStyles = makeStyles(({ colors }) => ({
  centered: {
    alignItems: "center",
  },
  card: {
    width: CARD_SIZE,
    height: CARD_SIZE,
    padding: CARD_PADDING,
    borderWidth: CARD_BORDER,
    borderColor: colors.surfaceInteractive,
    borderRadius: 20,
    backgroundColor: colors.staticWhite,
    alignItems: "center",
    justifyContent: "center",
  },
  infoText: {
    fontSize: 12,
    lineHeight: 18,
  },
}))
