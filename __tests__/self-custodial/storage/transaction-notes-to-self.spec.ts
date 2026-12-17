import {
  peekTransactionNotesToSelf,
  preloadTransactionNotesToSelf,
  readTransactionNotesToSelf,
  removeTransactionNotesToSelf,
  resetTransactionNotesToSelfCacheForTests,
  writeTransactionNoteToSelf,
} from "@app/self-custodial/storage/transaction-notes-to-self"

const mockRecordAppError = jest.fn()
jest.mock("@app/utils/error-reporting", () => ({
  recordAppError: (...args: unknown[]) => mockRecordAppError(...args),
}))

/** Reversible stand-in for AES-GCM: the "ciphertext" carries its key, so a wrong key fails. */
jest.mock("@app/utils/crypto", () => ({
  generateRandomHexKey: () => "key-1",
  encryptAesGcm: (plainText: string, key: string) => ({
    iv: "iv",
    data: JSON.stringify({ key, plainText }),
  }),
  decryptAesGcm: ({ data, key }: { data: string; key: string }) => {
    const parsed = JSON.parse(data)
    if (parsed.key !== key) throw new Error("auth tag mismatch")
    return parsed.plainText
  },
}))

const keychain = new Map<string, string>()
let keychainFails = false
let keychainReads = 0
jest.mock("@app/utils/storage/secure-store", () => ({
  secureRead: async (slot: string) => {
    keychainReads += 1
    if (keychainFails) return { status: "failed", err: new Error("locked") }
    const value = keychain.get(slot)
    return value ? { status: "found", value } : { status: "absent" }
  },
  secureWrite: async (slot: string, value: string) => {
    keychain.set(slot, value)
    return true
  },
  secureRemove: async (slot: string) => keychain.delete(slot),
}))

const files = new Map<string, string>()
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => files.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      files.set(key, value)
    },
    removeItem: async (key: string) => {
      files.delete(key)
    },
  },
}))

const ACCOUNT = "account-1"
const FILE = `selfCustodialTransactionNotesToSelf:${ACCOUNT}`
const KEY_SLOT = `selfCustodialTransactionNotesToSelfKey:${ACCOUNT}`

describe("self-custodial transaction notes to self", () => {
  beforeEach(() => {
    keychain.clear()
    files.clear()
    keychainFails = false
    keychainReads = 0
    mockRecordAppError.mockClear()
    resetTransactionNotesToSelfCacheForTests()
  })

  /** What a fresh launch sees: only the device's storage, nothing read yet. */
  const relaunch = () => resetTransactionNotesToSelfCacheForTests()

  it("reads back what it wrote, and never stores the text in the clear", async () => {
    expect(await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "Rent")).toBe(true)

    expect(await readTransactionNotesToSelf(ACCOUNT)).toEqual({ "tx-1": "Rent" })
    expect(keychain.get(KEY_SLOT)).toBe("key-1")
    expect(JSON.parse(files.get(FILE) ?? "{}").iv).toBe("iv")
  })

  it("keeps each account's notes to self apart", async () => {
    await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "Rent")
    await writeTransactionNoteToSelf("account-2", "tx-1", "Coffee")

    expect(await readTransactionNotesToSelf(ACCOUNT)).toEqual({ "tx-1": "Rent" })
    expect(await readTransactionNotesToSelf("account-2")).toEqual({ "tx-1": "Coffee" })
  })

  it("removes a note to self when it is emptied", async () => {
    await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "Rent")
    await writeTransactionNoteToSelf(ACCOUNT, "tx-2", "Coffee")

    await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "")

    expect(await readTransactionNotesToSelf(ACCOUNT)).toEqual({ "tx-2": "Coffee" })
  })

  it("lands two quick edits in order, neither over the other", async () => {
    await Promise.all([
      writeTransactionNoteToSelf(ACCOUNT, "tx-1", "Rent"),
      writeTransactionNoteToSelf(ACCOUNT, "tx-2", "Coffee"),
    ])

    expect(await readTransactionNotesToSelf(ACCOUNT)).toEqual({
      "tx-1": "Rent",
      "tx-2": "Coffee",
    })
  })

  it("is unavailable while the keychain can't be read, and writes nothing (L6)", async () => {
    await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "Rent")
    const before = files.get(FILE)
    keychainFails = true
    relaunch()

    expect(await readTransactionNotesToSelf(ACCOUNT)).toBeUndefined()
    expect(await writeTransactionNoteToSelf(ACCOUNT, "tx-2", "Coffee")).toBe(false)
    expect(files.get(FILE)).toBe(before)
    expect(keychain.get(KEY_SLOT)).toBe("key-1")
  })

  it("drops a file whose key is gone and starts again (L7)", async () => {
    await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "Rent")
    keychain.clear()
    relaunch()

    expect(await readTransactionNotesToSelf(ACCOUNT)).toEqual({})
    expect(files.has(FILE)).toBe(false)

    expect(await writeTransactionNoteToSelf(ACCOUNT, "tx-2", "Coffee")).toBe(true)
    expect(await readTransactionNotesToSelf(ACCOUNT)).toEqual({ "tx-2": "Coffee" })
  })

  it("records a file that won't decrypt and never writes over it (L8)", async () => {
    await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "Rent")
    const before = files.get(FILE)
    keychain.set(KEY_SLOT, "another-key")
    relaunch()

    expect(await readTransactionNotesToSelf(ACCOUNT)).toBeUndefined()
    expect(mockRecordAppError).toHaveBeenCalled()
    expect(await writeTransactionNoteToSelf(ACCOUNT, "tx-2", "Coffee")).toBe(false)
    expect(files.get(FILE)).toBe(before)
  })

  it("creates no key just to remove a note to self that was never stored", async () => {
    expect(await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "")).toBe(true)

    expect(keychain.size).toBe(0)
    expect(files.size).toBe(0)
  })

  it("erases the notes to self and their key with the wallet", async () => {
    await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "Rent")

    await removeTransactionNotesToSelf(ACCOUNT)

    expect(files.has(FILE)).toBe(false)
    expect(keychain.has(KEY_SLOT)).toBe(false)
    expect(peekTransactionNotesToSelf(ACCOUNT)).toBeUndefined()
  })

  describe("the session cache", () => {
    it("holds nothing until the notes to self are read", async () => {
      await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "Rent")
      relaunch()

      expect(peekTransactionNotesToSelf(ACCOUNT)).toBeUndefined()

      await preloadTransactionNotesToSelf(ACCOUNT)

      expect(peekTransactionNotesToSelf(ACCOUNT)).toEqual({ "tx-1": "Rent" })
    })

    it("reads the keychain once a session, however many screens ask", async () => {
      await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "Rent")
      relaunch()
      keychainReads = 0

      await Promise.all([
        preloadTransactionNotesToSelf(ACCOUNT),
        readTransactionNotesToSelf(ACCOUNT),
        readTransactionNotesToSelf(ACCOUNT),
      ])
      await readTransactionNotesToSelf(ACCOUNT)

      expect(keychainReads).toBe(1)
    })

    it("never keeps the key: a write reads it from the keychain again", async () => {
      await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "Rent")
      keychainReads = 0

      await writeTransactionNoteToSelf(ACCOUNT, "tx-2", "Coffee")

      expect(keychainReads).toBe(1)
    })

    it("lets no read that started before a write put the old notes to self back", async () => {
      await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "Rent")
      relaunch()

      const preload = preloadTransactionNotesToSelf(ACCOUNT)
      await writeTransactionNoteToSelf(ACCOUNT, "tx-2", "Coffee")
      await preload

      expect(peekTransactionNotesToSelf(ACCOUNT)).toEqual({
        "tx-1": "Rent",
        "tx-2": "Coffee",
      })
    })

    it("keeps every write in step", async () => {
      await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "Rent")
      await writeTransactionNoteToSelf(ACCOUNT, "tx-2", "Coffee")
      await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "")

      expect(peekTransactionNotesToSelf(ACCOUNT)).toEqual({ "tx-2": "Coffee" })
    })

    it("keeps nothing it couldn't read, and tries again next time", async () => {
      await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "Rent")
      relaunch()
      keychainFails = true

      await preloadTransactionNotesToSelf(ACCOUNT)
      expect(peekTransactionNotesToSelf(ACCOUNT)).toBeUndefined()

      keychainFails = false
      expect(await readTransactionNotesToSelf(ACCOUNT)).toEqual({ "tx-1": "Rent" })
    })

    it("erases after a save still landing, so the save can't bring the notes to self back", async () => {
      const save = writeTransactionNoteToSelf(ACCOUNT, "tx-1", "Rent")
      const removal = removeTransactionNotesToSelf(ACCOUNT)
      await Promise.all([save, removal])

      expect(files.has(FILE)).toBe(false)
      expect(keychain.has(KEY_SLOT)).toBe(false)
      expect(peekTransactionNotesToSelf(ACCOUNT)).toBeUndefined()
    })

    it("drops a read still in flight when the wallet is erased", async () => {
      await writeTransactionNoteToSelf(ACCOUNT, "tx-1", "Rent")
      relaunch()

      const preload = preloadTransactionNotesToSelf(ACCOUNT)
      await removeTransactionNotesToSelf(ACCOUNT)
      await preload

      expect(peekTransactionNotesToSelf(ACCOUNT)).toBeUndefined()
    })
  })
})
