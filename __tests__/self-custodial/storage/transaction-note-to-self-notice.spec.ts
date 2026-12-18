import { it } from "@jest/globals"

import {
  markTransactionNoteToSelfNotice,
  NoteToSelfNoticeState,
  readTransactionNoteToSelfNotice,
  removeTransactionNoteToSelfNoticeSeen,
} from "@app/self-custodial/storage/transaction-note-to-self-notice"

const files = new Map<string, string>()
let readFails = false
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => {
      if (readFails) throw new Error("storage unavailable")
      return files.get(key) ?? null
    },
    setItem: async (key: string, value: string) => {
      files.set(key, value)
    },
    removeItem: async (key: string) => {
      files.delete(key)
    },
  },
}))

describe("transaction note to self popup flag", () => {
  beforeEach(() => {
    files.clear()
    readFails = false
  })

  it("is unseen on a fresh install", async () => {
    expect(await readTransactionNoteToSelfNotice("account-1")).toBe(
      NoteToSelfNoticeState.Unseen,
    )
  })

  it.each([NoteToSelfNoticeState.TurnOnBackup, NoteToSelfNoticeState.Seen])(
    "reads back %s once recorded",
    async (state) => {
      await markTransactionNoteToSelfNotice("account-1", state)

      expect(await readTransactionNoteToSelfNotice("account-1")).toBe(state)
    },
  )

  it("is kept per account", async () => {
    await markTransactionNoteToSelfNotice("account-1", NoteToSelfNoticeState.Seen)

    expect(await readTransactionNoteToSelfNotice("account-2")).toBe(
      NoteToSelfNoticeState.Unseen,
    )
  })

  it('reads an unknown value, like the earlier one-flag "1", as unseen', async () => {
    files.set("selfCustodialTransactionNoteToSelfNoticeSeen:account-1", "1")

    expect(await readTransactionNoteToSelfNotice("account-1")).toBe(
      NoteToSelfNoticeState.Unseen,
    )
  })

  it("is unseen again once the account's flag is removed", async () => {
    await markTransactionNoteToSelfNotice("account-1", NoteToSelfNoticeState.Seen)
    await markTransactionNoteToSelfNotice("account-2", NoteToSelfNoticeState.Seen)

    await removeTransactionNoteToSelfNoticeSeen("account-1")

    expect(await readTransactionNoteToSelfNotice("account-1")).toBe(
      NoteToSelfNoticeState.Unseen,
    )
    expect(await readTransactionNoteToSelfNotice("account-2")).toBe(
      NoteToSelfNoticeState.Seen,
    )
  })

  it("answers seen when storage can't be read, so it never nags", async () => {
    readFails = true

    expect(await readTransactionNoteToSelfNotice("account-1")).toBe(
      NoteToSelfNoticeState.Seen,
    )
  })
})
