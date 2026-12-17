import { i18nObject } from "@app/i18n/i18n-util"
import { loadLocale } from "@app/i18n/i18n-util.sync"

describe("BackupScreen.ManualBackup.Phrase.headerTitle", () => {
  it("reads 'Frase de recuperación' in Spanish", () => {
    loadLocale("es")

    expect(i18nObject("es").BackupScreen.ManualBackup.Phrase.headerTitle()).toBe(
      "Frase de recuperación",
    )
  })

  it("keeps 'Backup phrase' in English", () => {
    loadLocale("en")

    expect(i18nObject("en").BackupScreen.ManualBackup.Phrase.headerTitle()).toBe(
      "Backup phrase",
    )
  })

  it("uses 'frase de recuperación' across the Spanish phrase screen and its checks", () => {
    loadLocale("es")
    const { Phrase, Alerts } = i18nObject("es").BackupScreen.ManualBackup

    expect(Phrase.yourPhraseTitle()).toBe("Tu frase de recuperación")
    expect(Phrase.authDescription()).toBe(
      "Autentifícate para ver tu frase de recuperación",
    )
    expect(Alerts.nextScreenSubtitle()).toBe(
      "En la siguiente pantalla verás tu frase de recuperación",
    )
  })
})
