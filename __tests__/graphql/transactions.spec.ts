import { TransactionFragment, TxDirection, TxStatus } from "@app/graphql/generated"
import { groupTransactionsByDate } from "@app/graphql/transactions"
import { i18nObject } from "@app/i18n/i18n-util"
import { loadLocale } from "@app/i18n/i18n-util.sync"

const DAY_S = 24 * 60 * 60

const tx = (id: string, createdAt: number, direction: TxDirection) =>
  ({ id, createdAt, direction, status: TxStatus.Success }) as TransactionFragment

describe("groupTransactionsByDate", () => {
  beforeAll(() => loadLocale("en"))

  const LL = i18nObject("en")
  const now = Math.floor(Date.now() / 1000)
  const today = tx("today", now, TxDirection.Receive)
  const older = tx("older", now - 40 * DAY_S, TxDirection.Send)

  it("keys each date group by its title", () => {
    const sections = groupTransactionsByDate({ txs: [today, older], LL, locale: "en" })

    expect(sections.map((section) => section.key)).toEqual(
      sections.map((section) => section.title),
    )
  })

  // SectionList keys a row by its group's key; an index key would change for every row
  // below a group that a filter empties, and remount them all.
  it("keeps a group's key when a filter empties the groups above it", () => {
    const before = groupTransactionsByDate({ txs: [today, older], LL, locale: "en" })
    const after = groupTransactionsByDate({ txs: [older], LL, locale: "en" })

    expect(after[0].key).toBe(before[1].key)
  })
})
