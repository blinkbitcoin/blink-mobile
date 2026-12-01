import { i18nObject } from "@app/i18n/i18n-util"
import { loadLocale } from "@app/i18n/i18n-util.sync"
import {
  EarnSectionType,
  earnSections,
  validateQuizCodeErrors,
} from "@app/screens/earns-screen/sections"

describe("validateQuizCodeErrors", () => {
  it("lists the quiz claim errors that let the user continue without rewards", () => {
    expect(validateQuizCodeErrors).toEqual([
      "INVALID_PHONE_FOR_QUIZ",
      "INVALID_IP_METADATA",
      "QUIZ_CLAIMED_TOO_EARLY",
      "NOT_ENOUGH_BALANCE_FOR_QUIZ",
      "INVALID_QUIZ_QUESTION_ID",
    ])
  })
})

describe("earnSections", () => {
  it("orders the sections the way the learn map shows them", () => {
    expect(Object.keys(earnSections)).toEqual([
      "bitcoinWhatIsIt",
      "WhatIsMoney",
      "HowDoesMoneyWork",
      "BitcoinWhySpecial",
      "TheOriginsOfMoney",
      "AttributesOfAGoodStoreOfValue",
      "TheEvolutionOfMoneyI",
      "TheEvolutionOfMoneyII",
      "TheEvolutionOfMoneyIII",
      "TheEvolutionOfMoneyIV",
      "BitcoinWhyWasItCreated",
      "BitcoinHowDoesItWork",
      "LightningWhatDoesItSolve",
      "BitcoinCriticismsFallaciesI",
      "BitcoinCriticismsFallaciesII",
      "BitcoinCriticismsFallaciesIII",
      "BitcoinAndEconomicsI",
      "BitcoinAndEconomicsII",
      "BitcoinAndEconomicsIII",
    ])
  })

  it("starts with the five introductory bitcoin questions", () => {
    expect(earnSections.bitcoinWhatIsIt.questions).toEqual([
      "whatIsBitcoin",
      "sat",
      "whereBitcoinExist",
      "whoControlsBitcoin",
      "copyBitcoin",
    ])
  })

  it("holds 121 questions, each id used once", () => {
    const ids = Object.values(earnSections).flatMap((section) => section.questions)

    expect(ids).toHaveLength(121)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it("has an English title for every section and a question text for every id", () => {
    loadLocale("en")
    const LL = i18nObject("en")

    ;(Object.keys(earnSections) as EarnSectionType[]).forEach((sectionId) => {
      const sectionStrings = LL.EarnScreen.earnSections[sectionId]
      expect(sectionStrings.title()).not.toBe("")
      earnSections[sectionId].questions.forEach((questionId) => {
        const questions = sectionStrings.questions as Record<
          string,
          { question: () => string }
        >
        expect(questions[questionId].question()).not.toBe("")
      })
    })
  })
})
