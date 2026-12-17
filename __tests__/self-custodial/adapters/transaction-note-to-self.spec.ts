import { createSelfCustodialTransactionNoteToSelfStore } from "@app/self-custodial/adapters/transaction-note-to-self"

let mockNotesToSelf: Record<string, string> | undefined
jest.mock("@app/self-custodial/storage/transaction-notes-to-self", () => ({
  readTransactionNotesToSelf: async () => mockNotesToSelf,
  peekTransactionNotesToSelf: () => mockNotesToSelf,
  writeTransactionNoteToSelf: async () => true,
}))

describe("self-custodial transaction note to self store", () => {
  const store = createSelfCustodialTransactionNoteToSelfStore("account-1")

  beforeEach(() => {
    mockNotesToSelf = { "tx-1": "Rent" }
  })

  it("answers the payment's own note to self, or none", async () => {
    expect(await store.load("tx-1")).toBe("Rent")
    expect(await store.load("tx-2")).toBe("")
    expect(store.cached("tx-1")).toBe("Rent")
  })

  it("never reads the map's prototype as a note to self", async () => {
    expect(await store.load("constructor")).toBe("")
    expect(store.cached("toString")).toBe("")
  })

  it("is undefined while the notes to self can't be read, or aren't in memory yet", async () => {
    mockNotesToSelf = undefined
    expect(await store.load("tx-1")).toBeUndefined()
    expect(store.cached("tx-1")).toBeUndefined()
  })
})
