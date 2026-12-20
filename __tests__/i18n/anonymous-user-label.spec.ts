import { i18nObject } from "@app/i18n/i18n-util"
import { loadLocale } from "@app/i18n/i18n-util.sync"

describe("common.anonymousUser label", () => {
  it("reads 'Blink user' in English", () => {
    loadLocale("en")

    expect(i18nObject("en").common.anonymousUser()).toBe("Blink user")
  })

  it("reads 'Usuario de Blink' in Spanish", () => {
    loadLocale("es")

    expect(i18nObject("es").common.anonymousUser()).toBe("Usuario de Blink")
  })
})
