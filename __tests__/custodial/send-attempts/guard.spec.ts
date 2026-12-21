import { it } from "@jest/globals"
import {
  CONFLICT_LOOK_DELAY_MS,
  CONFLICT_LOOKS,
  GuardDeps,
  guardSendWith,
  HELD_AFTER_LANDING_MS,
  LOOK_BACK_MARGIN_SEC,
  LOOK_BACK_WITHOUT_CLOCK_SEC,
  paymentHashOf,
  RETRY_UNDER_KEY_WINDOW_MS,
  RULE_OUT_AFTER_MS,
} from "@app/custodial/send-attempts/guard"
import {
  lookUpSendAttempt,
  type LedgerLookup,
} from "@app/custodial/send-attempts/ledger-lookup"
import type { CustodialSendAttempt } from "@app/custodial/send-attempts/storage"
import {
  sendAttemptStoreFor,
  type SendAttemptStorage,
  type SendAttemptStore,
} from "@app/custodial/send-attempts/store"
import { createDestinationTurns } from "@app/custodial/send-attempts/turns"
import {
  FoundPayment,
  SendAnswer,
  SendAttempt,
  SendAttemptTarget,
} from "@app/types/send-attempt"
import { TxDirection, TxStatus, WalletCurrency } from "@app/graphql/generated"
import { destinationKeyOf } from "@app/utils/send-destination-key"
import type { ApolloClient } from "@apollo/client"

/** The mainnet invoice used across the app's mocks (app/graphql/mocks.ts). */
const MAINNET_INVOICE =
  "lnbc1p3lwh3npp5z5wkmy86gcww9u2h8tuekqmfz4pwlpkk4rfst8cm7jwzm8fklldsdqqcqzpuxqyz5" +
  "vqsp52fv968tprd3dqkuqsq78nw8s0xr9zn7rx686ukq2rfnsdf27pwtq9qyyssqhc7m7d3gfvdsywx9" +
  "56d3u3h45xyf7xurc6yv5qxysspjnhhxstl3wet525ldxn3x6xd0g58nk6wuvwle0fhn5sul396za3qs" +
  "5ma7zxsqjvklym"
const MAINNET_INVOICE_HASH =
  "151d6d90fa461ce2f1573af99b03691542ef86d6a8d3059f1bf49c2d9d36ffdb"

const NOW_MS = 1_800_000_000_000
const SERVER_NOW_MS = NOW_MS + 7_000
const KEY = "11111111-1111-4111-8111-111111111111"
const OTHER_KEY = "22222222-2222-4222-8222-222222222222"
const CONFLICT = new Error("409: Conflict")

const TO_ALICE: SendAttemptTarget = {
  kind: "user",
  recipientWalletId: "wallet-alice",
  username: "Alice",
}

const attemptTo = (overrides: Partial<SendAttempt> = {}): SendAttempt => ({
  destination: "Alice",
  target: TO_ALICE,
  sendingWalletId: "wallet-btc",
  request: { entered: "SAT:1000", settlement: "BTC:1000" },
  idempotencyKey: KEY,
  ...overrides,
})

const toInvoice = (overrides: Partial<SendAttempt> = {}): SendAttempt =>
  attemptTo({
    destination: MAINNET_INVOICE,
    target: { kind: "invoice", paymentRequest: MAINNET_INVOICE },
    ...overrides,
  })
const INVOICE_DESTINATION = `to:${destinationKeyOf(MAINNET_INVOICE)}`
const BY_PAYMENT_HASH = {
  kind: "paymentHash",
  paymentHash: MAINNET_INVOICE_HASH,
} as const

const storedAttempt = (
  overrides: Partial<CustodialSendAttempt> = {},
): CustodialSendAttempt => ({
  idempotencyKey: OTHER_KEY,
  finder: { kind: "user", recipientWalletId: "wallet-alice", username: "Alice" },
  sendingWalletId: "wallet-btc",
  request: { entered: "SAT:500", settlement: "BTC:500" },
  firstSentAtMs: NOW_MS - 10 * 60 * 1000,
  lastSentAtMs: NOW_MS - 10 * 60 * 1000,
  lookBackFromSec: 1_799_999_000,
  knownTransactionIds: [],
  ...overrides,
})

const paymentFound: FoundPayment = {
  transactionId: "tx-earlier",
  status: "SUCCESS",
  createdAt: 1_799_999_500,
}

/** The attempt's own payment, as the history ties it to the attempt. */
const FOUND: LedgerLookup = { status: "found", payment: paymentFound, isOwn: true }
/** A payment to the destination the history doesn't tie to the attempt. */
const FOUND_THERE: LedgerLookup = { status: "found", payment: paymentFound, isOwn: false }
const NOT_FOUND: LedgerLookup = { status: "notFound" }
const UNREADABLE: LedgerLookup = { status: "unreadable" }

type FakeStore = SendAttemptStore & {
  held: Map<string, CustodialSendAttempt>
  pending: Map<string, CustodialSendAttempt>
}

const fakeStore = (
  entries: [string, CustodialSendAttempt][] = [],
  pendingEntries: [string, CustodialSendAttempt][] = [],
): FakeStore => {
  const held = new Map(entries)
  const pending = new Map(
    pendingEntries.map(([destination, attempt]) => [
      `${destination}\n${attempt.idempotencyKey}`,
      attempt,
    ]),
  )
  return {
    held,
    pending,
    pendingTo: (destination) =>
      [...pending.entries()]
        .filter(([key]) => key.startsWith(`${destination}\n`))
        .map(([, attempt]) => attempt),
    holdPending: jest.fn(async (destination, attempt) => {
      pending.set(`${destination}\n${attempt.idempotencyKey}`, attempt)
    }),
    settlePending: jest.fn(async (destination, idempotencyKey) => {
      pending.delete(`${destination}\n${idempotencyKey}`)
    }),
    isRead: jest.fn(async () => true),
    get: (destination) => held.get(destination),
    writeAhead: jest.fn(async (destination, attempt) => {
      held.set(destination, attempt)
      return true
    }),
    settle: jest.fn(async (destination, idempotencyKey) => {
      if (held.get(destination)?.idempotencyKey === idempotencyKey) {
        held.delete(destination)
      }
    }),
  }
}

const depsWith = (store: FakeStore, overrides: Partial<GuardDeps> = {}): GuardDeps => ({
  accountId: async () => "account-1",
  network: async () => "mainnet",
  knownTransactions: () => ({ ids: ["tx-known"], newestCreatedAtSec: 1_799_990_000 }),
  lookUp: jest.fn(async () => NOT_FOUND),
  storeFor: () => store,
  serverNowMs: () => SERVER_NOW_MS,
  nowMs: () => NOW_MS,
  wait: jest.fn(async () => undefined),
  isIdempotencyConflict: (err) => err === CONFLICT,
  turns: createDestinationTurns(),
  ...overrides,
})

const sendAnswering = (answer: SendAnswer = SendAnswer.WentOut) => {
  const send = jest.fn(async () => ({ answer }))
  return { send, answerOf: ({ answer: given }: { answer: SendAnswer }) => given }
}

describe("guardSendWith, a first send to a destination", () => {
  it("stores the attempt before it goes out, with what finds it and the times that bound the look", async () => {
    const store = fakeStore()
    const { send, answerOf } = sendAnswering(SendAnswer.Unknown)
    const guard = guardSendWith(depsWith(store))

    const guarded = await guard({ attempt: attemptTo(), send, answerOf })

    expect(guarded).toEqual({ kind: "sent", result: { answer: SendAnswer.Unknown } })
    expect(store.writeAhead).toHaveBeenCalledWith("user:alice", {
      idempotencyKey: KEY,
      finder: { kind: "user", recipientWalletId: "wallet-alice", username: "Alice" },
      sendingWalletId: "wallet-btc",
      request: { entered: "SAT:1000", settlement: "BTC:1000" },
      firstSentAtMs: NOW_MS,
      lastSentAtMs: NOW_MS,
      lookBackFromSec: Math.floor(SERVER_NOW_MS / 1000) - LOOK_BACK_MARGIN_SEC,
      knownTransactionIds: ["tx-known"],
    })
    const [writeOrder] = (store.writeAhead as jest.Mock).mock.invocationCallOrder
    expect(writeOrder).toBeLessThan(send.mock.invocationCallOrder[0])
  })

  it.each([
    ["went out", SendAnswer.WentOut],
    ["did not go out", SendAnswer.DidNotGoOut],
  ])("takes the attempt back once the send answers that it %s", async (_, answer) => {
    const store = fakeStore()
    const { send, answerOf } = sendAnswering(answer)

    await guardSendWith(depsWith(store))({ attempt: attemptTo(), send, answerOf })

    expect(store.held.size).toBe(0)
  })

  it("keeps the attempt when the send's answer says nothing of its money", async () => {
    const store = fakeStore()
    const { send, answerOf } = sendAnswering(SendAnswer.Unknown)

    await guardSendWith(depsWith(store))({ attempt: attemptTo(), send, answerOf })

    expect(store.held.get("user:alice")?.idempotencyKey).toBe(KEY)
  })

  it("keeps the attempt and rethrows when the send throws", async () => {
    const store = fakeStore()
    const deps = depsWith(store)
    const send = jest.fn().mockRejectedValue(new Error("network died"))

    await expect(
      guardSendWith(deps)({
        attempt: attemptTo(),
        send,
        answerOf: () => SendAnswer.Unknown,
      }),
    ).rejects.toThrow("network died")

    expect(store.held.get("user:alice")?.idempotencyKey).toBe(KEY)
    expect(deps.lookUp).not.toHaveBeenCalled()
  })

  const notStartedCases: [string, (store: FakeStore) => Partial<GuardDeps>][] = [
    ["the account can't be read", () => ({ accountId: async () => undefined })],
    [
      "what an earlier launch kept isn't read back",
      (store) => {
        ;(store.isRead as jest.Mock).mockResolvedValue(false)
        return {}
      },
    ],
    [
      "its attempt can't be stored",
      (store) => {
        ;(store.writeAhead as jest.Mock).mockResolvedValue(false)
        return {}
      },
    ],
  ]

  it.each(notStartedCases)("does not send when %s", async (_, arrange) => {
    const store = fakeStore()
    const { send, answerOf } = sendAnswering()

    const guarded = await guardSendWith(depsWith(store, arrange(store)))({
      attempt: attemptTo(),
      send,
      answerOf,
    })

    expect(guarded).toEqual({ kind: "notStarted" })
    expect(send).not.toHaveBeenCalled()
  })

  it("finds an invoice's send by its payment hash", async () => {
    const store = fakeStore()
    const { send, answerOf } = sendAnswering(SendAnswer.Unknown)

    await guardSendWith(depsWith(store))({
      attempt: attemptTo({
        destination: MAINNET_INVOICE,
        target: { kind: "invoice", paymentRequest: MAINNET_INVOICE },
      }),
      send,
      answerOf,
    })

    expect(store.held.get(`to:${MAINNET_INVOICE}`)?.finder).toEqual({
      kind: "paymentHash",
      paymentHash: MAINNET_INVOICE_HASH,
    })
  })

  it.each([
    ["the network is unknown", { network: async () => undefined }],
    ["the invoice doesn't decode for it", { network: async () => "signet" as const }],
  ])(
    "does not send to an invoice when %s, as its send could never be found",
    async (_, deps) => {
      const store = fakeStore()
      const { send, answerOf } = sendAnswering()

      const guarded = await guardSendWith(depsWith(store, deps))({
        attempt: attemptTo({
          destination: MAINNET_INVOICE,
          target: { kind: "invoice", paymentRequest: MAINNET_INVOICE },
        }),
        send,
        answerOf,
      })

      expect(guarded).toEqual({ kind: "notStarted" })
      expect(send).not.toHaveBeenCalled()
    },
  )

  it("finds an address's send among the sends to it", async () => {
    const store = fakeStore()
    const { send, answerOf } = sendAnswering(SendAnswer.Unknown)

    await guardSendWith(depsWith(store))({
      attempt: attemptTo({
        destination: "BC1QADDRESS",
        target: { kind: "address", address: "BC1QADDRESS" },
      }),
      send,
      answerOf,
    })

    expect(store.held.get("to:bc1qaddress")?.finder).toEqual({
      kind: "address",
      address: "BC1QADDRESS",
    })
  })

  it.each([
    [
      "the newest known transaction, without the server's clock",
      { serverNowMs: () => undefined },
      1_799_990_000,
    ],
    [
      "a day back on the phone's clock, with neither",
      { serverNowMs: () => undefined, knownTransactions: () => ({ ids: [] }) },
      Math.floor(NOW_MS / 1000) - LOOK_BACK_WITHOUT_CLOCK_SEC,
    ],
  ])("looks back from %s", async (_, deps, expected) => {
    const store = fakeStore()
    const { send, answerOf } = sendAnswering(SendAnswer.Unknown)

    await guardSendWith(depsWith(store, deps))({ attempt: attemptTo(), send, answerOf })

    expect(store.held.get("user:alice")?.lookBackFromSec).toBe(expected)
  })
})

describe("guardSendWith, a send after an earlier attempt to the destination", () => {
  const withEarlier = (earlier: Partial<CustodialSendAttempt> = {}) =>
    fakeStore([["user:alice", storedAttempt(earlier)]])
  /** An earlier attempt found by its payment hash, whose payment found is its own. */
  const withExactEarlier = (earlier: Partial<CustodialSendAttempt> = {}) =>
    fakeStore([
      [INVOICE_DESTINATION, storedAttempt({ finder: BY_PAYMENT_HASH, ...earlier })],
    ])

  it("reports the earlier payment of the same request as this send, sending nothing", async () => {
    const store = withExactEarlier({
      request: { entered: "SAT:1000", settlement: "BTC:1000" },
    })
    const { send, answerOf } = sendAnswering()

    const guarded = await guardSendWith(
      depsWith(store, { lookUp: jest.fn(async () => FOUND) }),
    )({ attempt: toInvoice(), send, answerOf })

    expect(guarded).toEqual({ kind: "foundThisSend", payment: paymentFound })
    expect(send).not.toHaveBeenCalled()
    expect(store.held.size).toBe(0)
  })

  it.each([
    [
      "the amount entered, from another wallet",
      { entered: "SAT:1000", settlement: "USD:65" },
    ],
    ["the amount that leaves the wallet", { entered: "USD:65", settlement: "BTC:1000" }],
  ])("counts a match on %s as the same request", async (_, request) => {
    const store = withExactEarlier({ request })
    const { send, answerOf } = sendAnswering()

    const guarded = await guardSendWith(
      depsWith(store, { lookUp: jest.fn(async () => FOUND) }),
    )({ attempt: toInvoice(), send, answerOf })

    expect(guarded.kind).toBe("foundThisSend")
  })

  it("reports an earlier payment for another amount, sending nothing, and lets the next send go", async () => {
    const store = withExactEarlier()
    const lookUp = jest.fn(async () => FOUND)
    const { send, answerOf } = sendAnswering(SendAnswer.Unknown)
    const guard = guardSendWith(depsWith(store, { lookUp }))

    const first = await guard({ attempt: toInvoice(), send, answerOf })
    const second = await guard({ attempt: toInvoice(), send, answerOf })

    expect(first).toEqual({ kind: "foundEarlierPayment", payment: paymentFound })
    expect(second.kind).toBe("sent")
    expect(send).toHaveBeenCalledTimes(1)
    expect(lookUp).toHaveBeenCalledTimes(1)
  })

  /** A Blink user takes other payments too, so a payment found there that the history
   *  doesn't tie to the attempt is, past the wait, never told as the attempt's: the
   *  sender checks their history, and the next send is theirs to make. */
  it.each([
    {
      which: "the same amount",
      request: { entered: "SAT:1000", settlement: "BTC:1000" },
    },
    { which: "another amount", request: { entered: "SAT:500", settlement: "BTC:500" } },
  ])(
    "sends the sender to their history over an untied payment found at a Blink user, for $which",
    async ({ request }) => {
      const store = withEarlier({ request })
      const lookUp = jest.fn(async () => FOUND_THERE)
      const { send, answerOf } = sendAnswering(SendAnswer.Unknown)
      const guard = guardSendWith(depsWith(store, { lookUp }))

      const first = await guard({ attempt: attemptTo(), send, answerOf })
      const second = await guard({ attempt: attemptTo(), send, answerOf })

      expect(first).toEqual({ kind: "foundPaymentThere" })
      expect(second.kind).toBe("sent")
      expect(send).toHaveBeenCalledTimes(1)
    },
  )

  it.each([
    ["has landed", FOUND_THERE],
    [
      "is still on its way",
      { status: "found", payment: { ...paymentFound, status: "PENDING" }, isOwn: false },
    ],
  ] as [string, LedgerLookup][])(
    "keeps an attempt to a Blink user that could still land over another payment there that %s",
    async (_, lookup) => {
      const store = withEarlier({ lastSentAtMs: NOW_MS - RULE_OUT_AFTER_MS + 1 })
      const { send, answerOf } = sendAnswering()

      const guarded = await guardSendWith(
        depsWith(store, { lookUp: jest.fn(async () => lookup) }),
      )({ attempt: attemptTo(), send, answerOf })

      expect(guarded).toEqual({ kind: "mayStillLand" })
      expect(send).not.toHaveBeenCalled()
      expect(store.held.get("user:alice")?.idempotencyKey).toBe(OTHER_KEY)
      expect(store.pendingTo("user:alice")).toEqual([])
    },
  )

  it("holds the send while an earlier attempt not found yet may still land", async () => {
    const store = withEarlier({ lastSentAtMs: NOW_MS - RULE_OUT_AFTER_MS + 1 })
    const { send, answerOf } = sendAnswering()

    const guarded = await guardSendWith(depsWith(store))({
      attempt: attemptTo(),
      send,
      answerOf,
    })

    expect(guarded).toEqual({ kind: "mayStillLand" })
    expect(send).not.toHaveBeenCalled()
    expect(store.held.get("user:alice")?.idempotencyKey).toBe(OTHER_KEY)
  })

  it("rules an earlier attempt out once it is missing past the wait, and sends", async () => {
    const store = withEarlier({ lastSentAtMs: NOW_MS - RULE_OUT_AFTER_MS })
    const { send, answerOf } = sendAnswering(SendAnswer.Unknown)

    const guarded = await guardSendWith(depsWith(store))({
      attempt: attemptTo(),
      send,
      answerOf,
    })

    expect(guarded.kind).toBe("sent")
    expect(store.settle).toHaveBeenCalledWith("user:alice", OTHER_KEY)
    expect(store.held.get("user:alice")?.idempotencyKey).toBe(KEY)
  })

  it("sends nothing over a history that can't be read, and keeps the earlier attempt", async () => {
    const store = withEarlier()
    const { send, answerOf } = sendAnswering()

    const guarded = await guardSendWith(
      depsWith(store, { lookUp: jest.fn(async () => UNREADABLE) }),
    )({ attempt: attemptTo(), send, answerOf })

    expect(guarded).toEqual({ kind: "historyUnreadable" })
    expect(send).not.toHaveBeenCalled()
    expect(store.held.get("user:alice")?.idempotencyKey).toBe(OTHER_KEY)
  })

  it("lets a retry under the attempt's own key through without a look", async () => {
    const earlier = storedAttempt({
      idempotencyKey: KEY,
      firstSentAtMs: NOW_MS - RETRY_UNDER_KEY_WINDOW_MS + 1,
    })
    const store = fakeStore([["user:alice", earlier]])
    const deps = depsWith(store)
    const { send, answerOf } = sendAnswering(SendAnswer.Unknown)

    const guarded = await guardSendWith(deps)({ attempt: attemptTo(), send, answerOf })

    expect(guarded.kind).toBe("sent")
    expect(deps.lookUp).not.toHaveBeenCalled()
    expect(store.held.get("user:alice")).toEqual({ ...earlier, lastSentAtMs: NOW_MS })
  })

  it("looks first for a retry under a key the backend has stopped refusing", async () => {
    const store = fakeStore([
      [
        "user:alice",
        storedAttempt({
          idempotencyKey: KEY,
          firstSentAtMs: NOW_MS - RETRY_UNDER_KEY_WINDOW_MS,
          lastSentAtMs: NOW_MS - RETRY_UNDER_KEY_WINDOW_MS,
        }),
      ],
    ])
    const deps = depsWith(store)
    const { send, answerOf } = sendAnswering(SendAnswer.Unknown)

    await guardSendWith(deps)({ attempt: attemptTo(), send, answerOf })

    expect(deps.lookUp).toHaveBeenCalledTimes(1)
  })

  it("takes a username in any case for the same destination", async () => {
    const store = withEarlier()
    const deps = depsWith(store)
    const { send, answerOf } = sendAnswering()

    await guardSendWith(deps)({
      attempt: attemptTo({
        destination: "ALICE",
        target: { ...TO_ALICE, username: "ALICE" },
      }),
      send,
      answerOf,
    })

    expect(deps.lookUp).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: OTHER_KEY }),
    )
  })

  it("never looks at an attempt to another destination", async () => {
    const store = withEarlier()
    const deps = depsWith(store)
    const { send, answerOf } = sendAnswering(SendAnswer.Unknown)

    await guardSendWith(deps)({
      attempt: attemptTo({
        destination: "bob",
        target: { kind: "user", recipientWalletId: "wallet-bob", username: "bob" },
      }),
      send,
      answerOf,
    })

    expect(deps.lookUp).not.toHaveBeenCalled()
    expect(send).toHaveBeenCalledTimes(1)
  })

  it("stores its own attempt only once a ruled-out earlier one is taken back", async () => {
    const store = fakeStore([
      ["user:alice", storedAttempt({ lastSentAtMs: NOW_MS - RULE_OUT_AFTER_MS })],
    ])
    let storeTakenBack: () => void = () => undefined
    store.settle = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          storeTakenBack = resolve
        }),
    )
    const { send, answerOf } = sendAnswering(SendAnswer.Unknown)

    const guarded = guardSendWith(depsWith(store))({
      attempt: attemptTo(),
      send,
      answerOf,
    })
    await flush()

    expect(store.settle).toHaveBeenCalledWith("user:alice", OTHER_KEY)
    expect(store.writeAhead).not.toHaveBeenCalled()
    storeTakenBack()
    await guarded
    expect(store.writeAhead).toHaveBeenCalled()
  })
})

describe("guardSendWith, an earlier payment that landed past the hold", () => {
  /** Last tried right at the end of the hold. */
  const PAST_THE_HOLD = NOW_MS - HELD_AFTER_LANDING_MS
  const SAME_REQUEST = { entered: "SAT:1000", settlement: "BTC:1000" }

  const withEarlier = (earlier: Partial<CustodialSendAttempt>) =>
    fakeStore([["user:alice", storedAttempt(earlier)]])
  const withExactEarlier = (earlier: Partial<CustodialSendAttempt>) =>
    fakeStore([
      [INVOICE_DESTINATION, storedAttempt({ finder: BY_PAYMENT_HASH, ...earlier })],
    ])

  it.each([
    { which: "the same amount", request: SAME_REQUEST },
    { which: "another amount", request: { entered: "SAT:500", settlement: "BTC:500" } },
  ])(
    "lets the send go out, for $which, and takes the earlier attempt back",
    async ({ request }) => {
      const store = withEarlier({ request, lastSentAtMs: PAST_THE_HOLD })
      const { send, answerOf } = sendAnswering(SendAnswer.Unknown)

      const guarded = await guardSendWith(
        depsWith(store, { lookUp: jest.fn(async () => FOUND) }),
      )({ attempt: attemptTo(), send, answerOf })

      expect(guarded.kind).toBe("sent")
      expect(send).toHaveBeenCalledTimes(1)
      expect(store.settle).toHaveBeenCalledWith("user:alice", OTHER_KEY)
      expect(store.held.get("user:alice")?.idempotencyKey).toBe(KEY)
    },
  )

  it("still shows a payment that landed a moment before the hold ends as this send's", async () => {
    const store = withExactEarlier({
      request: SAME_REQUEST,
      lastSentAtMs: PAST_THE_HOLD + 1,
    })
    const { send, answerOf } = sendAnswering()

    const guarded = await guardSendWith(
      depsWith(store, { lookUp: jest.fn(async () => FOUND) }),
    )({ attempt: toInvoice(), send, answerOf })

    expect(guarded).toEqual({ kind: "foundThisSend", payment: paymentFound })
    expect(send).not.toHaveBeenCalled()
  })

  it("counts the hold from the attempt's latest try, not its first", async () => {
    const store = withExactEarlier({
      request: SAME_REQUEST,
      firstSentAtMs: PAST_THE_HOLD - 1,
      lastSentAtMs: NOW_MS - RULE_OUT_AFTER_MS,
    })
    const { send, answerOf } = sendAnswering()

    const guarded = await guardSendWith(
      depsWith(store, { lookUp: jest.fn(async () => FOUND) }),
    )({ attempt: toInvoice(), send, answerOf })

    expect(guarded.kind).toBe("foundThisSend")
    expect(send).not.toHaveBeenCalled()
  })

  it("still sends nothing over a history that can't be read", async () => {
    const store = withEarlier({ lastSentAtMs: PAST_THE_HOLD })
    const { send, answerOf } = sendAnswering()

    const guarded = await guardSendWith(
      depsWith(store, { lookUp: jest.fn(async () => UNREADABLE) }),
    )({ attempt: attemptTo(), send, answerOf })

    expect(guarded).toEqual({ kind: "historyUnreadable" })
    expect(send).not.toHaveBeenCalled()
  })

  it("lets the same send go out once the hold has run out, whatever screen was up meanwhile", async () => {
    const clock = { nowMs: NOW_MS }
    const store = fakeStore()
    const lookUp = jest.fn(async () => FOUND)
    const guard = guardSendWith(depsWith(store, { nowMs: () => clock.nowMs, lookUp }))
    const lost = sendAnswering(SendAnswer.Unknown)
    await guard({ attempt: attemptTo(), ...lost })

    clock.nowMs += HELD_AFTER_LANDING_MS
    const again = sendAnswering(SendAnswer.WentOut)
    const guarded = await guard({
      attempt: attemptTo({ idempotencyKey: OTHER_KEY }),
      ...again,
    })

    expect(guarded.kind).toBe("sent")
    expect(again.send).toHaveBeenCalledTimes(1)
    expect(lookUp).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: KEY }))
  })
})

/** A send whose answer comes back only when the test says so. */
const heldSend = () => {
  let answer: (given: SendAnswer) => void = () => undefined
  const send = jest.fn(
    () =>
      new Promise<{ answer: SendAnswer }>((resolve) => {
        answer = (given) => resolve({ answer: given })
      }),
  )
  return { send, answer: (given: SendAnswer) => answer(given) }
}

const flush = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve)
  })

describe("guardSendWith, sends to one destination at once", () => {
  const answerOf = ({ answer }: { answer: SendAnswer }) => answer

  const settle = () =>
    new Promise<void>((resolve) => {
      setImmediate(resolve)
    })

  const otherSend = (overrides: Partial<SendAttempt> = {}) =>
    attemptTo({
      idempotencyKey: OTHER_KEY,
      request: { entered: "SAT:2000", settlement: "BTC:2000" },
      ...overrides,
    })

  it("never lets a second send to the destination go out while the first owns it", async () => {
    const store = fakeStore()
    const deps = depsWith(store)
    const guard = guardSendWith(deps)
    const first = heldSend()
    const second = sendAnswering(SendAnswer.WentOut)

    /** Both asked for at once, before either has stored its attempt: without turns,
     *  both would read an empty destination and both go out. */
    const firstGuarded = guard({ attempt: attemptTo(), send: first.send, answerOf })
    const secondGuarded = guard({ attempt: otherSend(), ...second })
    await settle()

    expect(first.send).toHaveBeenCalledTimes(1)
    expect(second.send).not.toHaveBeenCalled()

    first.answer(SendAnswer.Unknown)
    await firstGuarded
    expect(await secondGuarded).toEqual({ kind: "mayStillLand" })
    expect(second.send).not.toHaveBeenCalled()
  })

  it("lets the second go only once the first has answered, reading what it left", async () => {
    const store = fakeStore()
    const guard = guardSendWith(depsWith(store))
    const first = heldSend()
    const second = sendAnswering(SendAnswer.Unknown)

    const firstGuarded = guard({ attempt: attemptTo(), send: first.send, answerOf })
    const secondGuarded = guard({ attempt: otherSend(), ...second })
    await settle()
    expect(second.send).not.toHaveBeenCalled()
    first.answer(SendAnswer.WentOut)
    await firstGuarded

    expect((await secondGuarded).kind).toBe("sent")
    expect(second.send).toHaveBeenCalledTimes(1)
    expect(store.held.get("user:alice")?.idempotencyKey).toBe(OTHER_KEY)
  })

  it("joins a repeat of a send still running instead of sending it again", async () => {
    const store = fakeStore()
    const guard = guardSendWith(depsWith(store))
    const first = heldSend()
    const repeat = sendAnswering(SendAnswer.WentOut)

    const firstGuarded = guard({ attempt: attemptTo(), send: first.send, answerOf })
    const repeated = guard({ attempt: attemptTo(), ...repeat })
    await settle()
    first.answer(SendAnswer.WentOut)

    expect(await repeated).toBe(await firstGuarded)
    expect(repeat.send).not.toHaveBeenCalled()
  })

  it("never makes a send to another destination wait", async () => {
    const store = fakeStore()
    const guard = guardSendWith(depsWith(store))
    const first = heldSend()
    const toBob = sendAnswering(SendAnswer.Unknown)

    guard({ attempt: attemptTo(), send: first.send, answerOf })
    await settle()
    await guard({
      attempt: otherSend({
        destination: "bob",
        target: { kind: "user", recipientWalletId: "wallet-bob", username: "bob" },
      }),
      ...toBob,
    })

    expect(toBob.send).toHaveBeenCalledTimes(1)
    first.answer(SendAnswer.Unknown)
  })
})

describe("guardSendWith, a send answered with a 409", () => {
  it("reports its own payment once a look finds it", async () => {
    const store = fakeStore()
    const lookUp = jest
      .fn<Promise<LedgerLookup>, [CustodialSendAttempt]>()
      .mockResolvedValueOnce(NOT_FOUND)
      .mockResolvedValueOnce(FOUND)
    const deps = depsWith(store, { lookUp })
    const send = jest.fn().mockRejectedValue(CONFLICT)

    const guarded = await guardSendWith(deps)({
      attempt: toInvoice(),
      send,
      answerOf: () => SendAnswer.Unknown,
    })

    expect(guarded).toEqual({ kind: "foundThisSend", payment: paymentFound })
    expect(lookUp).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: KEY }))
    expect(deps.wait).toHaveBeenCalledWith(CONFLICT_LOOK_DELAY_MS)
    expect(store.held.size).toBe(0)
  })

  /** A payment there the history doesn't tie to the attempt is never its outcome while
   *  it could still be landing behind it: it stays held, and nothing is told as paid. */
  it.each([
    ["has landed", FOUND_THERE],
    [
      "is still on its way",
      { status: "found", payment: { ...paymentFound, status: "PENDING" }, isOwn: false },
    ],
  ] as [string, LedgerLookup][])(
    "keeps the attempt to a Blink user whose 409 turns up an untied payment there that %s",
    async (_, lookup) => {
      const store = fakeStore()
      const deps = depsWith(store, { lookUp: jest.fn(async () => lookup) })

      const guarded = await guardSendWith(deps)({
        attempt: attemptTo(),
        send: jest.fn().mockRejectedValue(CONFLICT),
        answerOf: () => SendAnswer.Unknown,
      })

      expect(guarded).toEqual({ kind: "mayStillLand" })
      expect(store.held.get("user:alice")?.idempotencyKey).toBe(KEY)
      expect(store.pendingTo("user:alice")).toEqual([])
    },
  )

  it("rethrows the 409 and keeps the attempt when no look finds its payment", async () => {
    const store = fakeStore()
    const deps = depsWith(store)
    const send = jest.fn().mockRejectedValue(CONFLICT)

    await expect(
      guardSendWith(deps)({
        attempt: attemptTo(),
        send,
        answerOf: () => SendAnswer.Unknown,
      }),
    ).rejects.toBe(CONFLICT)

    expect(deps.lookUp).toHaveBeenCalledTimes(CONFLICT_LOOKS)
    expect(deps.wait).toHaveBeenCalledTimes(CONFLICT_LOOKS - 1)
    expect(store.held.get("user:alice")?.idempotencyKey).toBe(KEY)
  })
})

describe("guardSendWith, an outcome told once its attempt is taken back", () => {
  const sameRequestEarlier = (): [string, CustodialSendAttempt] => [
    "user:alice",
    storedAttempt({ request: { entered: "SAT:1000", settlement: "BTC:1000" } }),
  ]

  it.each([
    {
      path: "a send that answered",
      stored: [],
      lookUp: NOT_FOUND,
      send: () => Promise.resolve({ answer: SendAnswer.WentOut }),
      attempt: attemptTo(),
    },
    {
      path: "an earlier payment of the same request",
      stored: [sameRequestEarlier()],
      lookUp: FOUND,
      send: () => Promise.resolve({ answer: SendAnswer.WentOut }),
      attempt: attemptTo(),
    },
    {
      path: "a 409 whose payment a look finds",
      stored: [],
      lookUp: FOUND,
      send: () => Promise.reject(CONFLICT),
      attempt: toInvoice(),
    },
  ])(
    "waits for that to be stored after $path, so an app closed on the outcome leaves no attempt",
    async ({ stored, lookUp, send, attempt }) => {
      const store = fakeStore(stored)
      let storeTakenBack: () => void = () => undefined
      store.settle = jest.fn(
        () =>
          new Promise<void>((resolve) => {
            storeTakenBack = resolve
          }),
      )
      const told = jest.fn()

      const guarded = guardSendWith(
        depsWith(store, { lookUp: jest.fn(async () => lookUp) }),
      )({
        attempt,
        send,
        answerOf: ({ answer }: { answer: SendAnswer }) => answer,
      }).then(told)
      await flush()

      expect(store.settle).toHaveBeenCalled()
      expect(told).not.toHaveBeenCalled()
      storeTakenBack()
      await guarded
      expect(told).toHaveBeenCalled()
    },
  )
})

describe("paymentHashOf", () => {
  it("reads an invoice's payment hash for its network", () => {
    expect(paymentHashOf(MAINNET_INVOICE, "mainnet")).toBe(MAINNET_INVOICE_HASH)
  })

  it("answers nothing for what doesn't decode, instead of throwing", () => {
    expect(paymentHashOf("LNURL1notaninvoice", "mainnet")).toBeUndefined()
  })
})

/** #4504: a payment can't be taken back. While a send to a destination is still on its
 *  way, another for the same amount is a second payment the sender most likely did not
 *  mean, so it waits until the first has settled or failed. */
describe("guardSendWith, no second payment while the first is on its way", () => {
  const answerOf = ({ answer }: { answer: SendAnswer }) => answer
  const sameRequest = { entered: "SAT:1000", settlement: "BTC:1000" }
  const pendingSend = (overrides: Partial<CustodialSendAttempt> = {}) =>
    storedAttempt({
      request: sameRequest,
      ...overrides,
    })
  /** A payment there on its way that the history doesn't tie to the attempt. */
  const stillPending: LedgerLookup = {
    status: "found",
    payment: { ...paymentFound, status: "PENDING" },
    isOwn: false,
  }
  /** The attempt's own payment, still on its way. */
  const ownStillPending: LedgerLookup = { ...stillPending, isOwn: true }

  it("keeps a send answered as pending, apart from the attempt it takes back", async () => {
    const store = fakeStore()
    const { send } = sendAnswering(SendAnswer.Pending)

    await guardSendWith(depsWith(store))({ attempt: attemptTo(), send, answerOf })

    expect(store.held.size).toBe(0)
    expect(store.pendingTo("user:alice")).toEqual([
      expect.objectContaining({
        idempotencyKey: KEY,
        request: sameRequest,
      }),
    ])
  })

  it("refuses the same request while that send is still pending, sending nothing", async () => {
    const store = fakeStore([], [["user:alice", pendingSend()]])
    const deps = depsWith(store, { lookUp: jest.fn(async () => stillPending) })
    const { send } = sendAnswering()

    const guarded = await guardSendWith(deps)({ attempt: attemptTo(), send, answerOf })

    /** A Blink user takes other payments too: the one on its way is not shown as its. */
    expect(guarded).toEqual({ kind: "earlierPaymentPending" })
    expect(send).not.toHaveBeenCalled()
    expect(store.pending.size).toBe(1)
  })

  it("shows a pending invoice send its own payment while refusing the same request", async () => {
    const store = fakeStore(
      [],
      [[INVOICE_DESTINATION, pendingSend({ finder: BY_PAYMENT_HASH })]],
    )
    const deps = depsWith(store, { lookUp: jest.fn(async () => ownStillPending) })
    const { send } = sendAnswering()

    const guarded = await guardSendWith(deps)({ attempt: toInvoice(), send, answerOf })

    expect(guarded).toEqual({
      kind: "earlierPaymentPending",
      payment: { ...paymentFound, status: "PENDING" },
    })
  })

  /** To a Blink user, an untied payment there that settled, or this one missing from the
   *  history, never releases a pending send that could still be landing. */
  it.each([
    ["only another payment there has settled", FOUND_THERE],
    ["it is missing from the history", NOT_FOUND],
  ])(
    "keeps a pending send to a Blink user that could still land while %s",
    async (_, lookup) => {
      const store = fakeStore(
        [],
        [["user:alice", pendingSend({ lastSentAtMs: NOW_MS - RULE_OUT_AFTER_MS + 1 })]],
      )
      const deps = depsWith(store, { lookUp: jest.fn(async () => lookup) })
      const { send } = sendAnswering()

      const guarded = await guardSendWith(deps)({ attempt: attemptTo(), send, answerOf })

      expect(guarded).toEqual({ kind: "earlierPaymentPending" })
      expect(send).not.toHaveBeenCalled()
      expect(store.pending.size).toBe(1)
    },
  )

  it("refuses the same amount from the other wallet too", async () => {
    const store = fakeStore([], [["user:alice", pendingSend()]])
    const deps = depsWith(store, { lookUp: jest.fn(async () => stillPending) })
    const { send } = sendAnswering()

    const guarded = await guardSendWith(deps)({
      attempt: attemptTo({
        sendingWalletId: "wallet-usd",
        request: { entered: "SAT:1000", settlement: "USD:70" },
      }),
      send,
      answerOf,
    })

    expect(guarded.kind).toBe("earlierPaymentPending")
    expect(send).not.toHaveBeenCalled()
  })

  it.each([
    ["settled", FOUND],
    ["failed and was given back", NOT_FOUND],
  ])("sends the same request once that send has %s", async (_, lookup) => {
    const store = fakeStore([], [["user:alice", pendingSend()]])
    const deps = depsWith(store, { lookUp: jest.fn(async () => lookup) })
    const { send } = sendAnswering()

    const guarded = await guardSendWith(deps)({ attempt: attemptTo(), send, answerOf })

    expect(guarded.kind).toBe("sent")
    expect(send).toHaveBeenCalledTimes(1)
    expect(store.pending.size).toBe(0)
  })

  it("sends nothing while the history can't say, and keeps the pending send", async () => {
    const store = fakeStore([], [["user:alice", pendingSend()]])
    const deps = depsWith(store, { lookUp: jest.fn(async () => UNREADABLE) })
    const { send } = sendAnswering()

    const guarded = await guardSendWith(deps)({ attempt: attemptTo(), send, answerOf })

    expect(guarded).toEqual({ kind: "historyUnreadable" })
    expect(send).not.toHaveBeenCalled()
    expect(store.pending.size).toBe(1)
  })

  it("leaves a send for another amount alone, without asking about it", async () => {
    const store = fakeStore(
      [],
      [
        [
          "user:alice",
          pendingSend({ request: { entered: "SAT:500", settlement: "BTC:500" } }),
        ],
      ],
    )
    const deps = depsWith(store)
    const { send } = sendAnswering()

    const guarded = await guardSendWith(deps)({ attempt: attemptTo(), send, answerOf })

    expect(guarded.kind).toBe("sent")
    expect(deps.lookUp).not.toHaveBeenCalled()
  })

  it("refuses the same request under another key while the first is still running", async () => {
    const store = fakeStore()
    const guard = guardSendWith(depsWith(store))
    const first = heldSend()
    const second = sendAnswering()

    const firstGuarded = guard({ attempt: attemptTo(), send: first.send, answerOf })
    await flush()
    const secondGuarded = await guard({
      attempt: attemptTo({ idempotencyKey: OTHER_KEY }),
      ...second,
    })
    first.answer(SendAnswer.WentOut)
    await firstGuarded

    expect(secondGuarded).toEqual({ kind: "earlierPaymentPending" })
    expect(second.send).not.toHaveBeenCalled()
  })

  it("keeps a lost attempt found still pending, for the next send of it to wait for", async () => {
    const store = fakeStore([["user:alice", storedAttempt({ request: sameRequest })]])
    const deps = depsWith(store, { lookUp: jest.fn(async () => stillPending) })
    const { send } = sendAnswering()

    const guarded = await guardSendWith(deps)({ attempt: attemptTo(), send, answerOf })

    expect(guarded).toEqual({ kind: "earlierPaymentPending" })
    expect(store.held.size).toBe(0)
    expect(store.pendingTo("user:alice")).toEqual([
      expect.objectContaining({ idempotencyKey: OTHER_KEY }),
    ])
    /** A Blink user takes other payments too: the one found may not be this attempt's. */
    expect(store.pendingTo("user:alice")[0].pendingTransactionId).toBeUndefined()
  })

  it("keeps a lost invoice attempt found still pending with its own payment's id", async () => {
    const store = fakeStore([
      [
        INVOICE_DESTINATION,
        storedAttempt({
          request: sameRequest,
          finder: { kind: "paymentHash", paymentHash: MAINNET_INVOICE_HASH },
        }),
      ],
    ])
    const deps = depsWith(store, { lookUp: jest.fn(async () => ownStillPending) })
    const { send } = sendAnswering()

    await guardSendWith(deps)({ attempt: toInvoice(), send, answerOf })

    expect(store.pendingTo(INVOICE_DESTINATION)).toEqual([
      expect.objectContaining({ pendingTransactionId: "tx-earlier" }),
    ])
  })

  it("refuses the same request over a lost attempt found still pending past the landing hold", async () => {
    const longAgo = NOW_MS - HELD_AFTER_LANDING_MS
    const store = fakeStore([
      [
        "user:alice",
        storedAttempt({
          request: sameRequest,
          firstSentAtMs: longAgo,
          lastSentAtMs: longAgo,
        }),
      ],
    ])
    const deps = depsWith(store, { lookUp: jest.fn(async () => stillPending) })
    const { send } = sendAnswering()

    const guarded = await guardSendWith(deps)({ attempt: attemptTo(), send, answerOf })

    expect(guarded).toEqual({ kind: "earlierPaymentPending" })
    expect(send).not.toHaveBeenCalled()
    expect(store.pendingTo("user:alice")).toHaveLength(1)
  })

  it("sends another amount over a lost attempt found still pending past the landing hold", async () => {
    const longAgo = NOW_MS - HELD_AFTER_LANDING_MS
    const store = fakeStore([
      ["user:alice", storedAttempt({ firstSentAtMs: longAgo, lastSentAtMs: longAgo })],
    ])
    const deps = depsWith(store, { lookUp: jest.fn(async () => stillPending) })
    const { send } = sendAnswering()

    const guarded = await guardSendWith(deps)({ attempt: attemptTo(), send, answerOf })

    expect(guarded.kind).toBe("sent")
    expect(store.pendingTo("user:alice")).toHaveLength(1)
  })

  it("keeps an invoice send whose 409 turns up its payment still pending", async () => {
    const store = fakeStore()
    const deps = depsWith(store, { lookUp: jest.fn(async () => ownStillPending) })
    const send = jest.fn().mockRejectedValue(CONFLICT)

    const guarded = await guardSendWith(deps)({
      attempt: toInvoice(),
      send,
      answerOf: () => SendAnswer.Unknown,
    })

    expect(guarded.kind).toBe("foundThisSend")
    expect(store.pendingTo(INVOICE_DESTINATION)).toEqual([
      expect.objectContaining({ pendingTransactionId: "tx-earlier" }),
    ])
  })
})

/**
 * An address or a Blink user takes other payments too, so a lost or pending send there is
 * never bound to, settled by, released by or told as paid by another payment there; only
 * the one send there for its amount is its own. Driven through the real ledger lookup,
 * against the history the backend answers with.
 */
describe("guardSendWith, sends to an address or a Blink user over the real ledger lookup", () => {
  const ADDRESS = "bc1qaddress"
  const ADDRESS_DESTINATION = `to:${destinationKeyOf(ADDRESS)}`
  const sameRequest = { entered: "SAT:1000", settlement: "BTC:1000" }
  const answerOf = ({ answer }: { answer: SendAnswer }) => answer
  const toAddress = (overrides: Partial<SendAttempt> = {}) =>
    attemptTo({
      destination: ADDRESS,
      target: { kind: "address", address: ADDRESS },
      ...overrides,
    })
  const lostToAddress = (overrides: Partial<CustodialSendAttempt> = {}) =>
    storedAttempt({
      finder: { kind: "address", address: ADDRESS },
      request: sameRequest,
      knownTransactionIds: [],
      ...overrides,
    })

  /** Sats no attempt here asks for. */
  const ANOTHER_AMOUNT = 700
  const ONCHAIN_FEE = 150
  /** A send of the wallet's to the address, after the attempt went out: the history counts
   *  its fee into the amount that left the wallet. */
  const sendTx = (id: string, status: TxStatus, sats = ANOTHER_AMOUNT) => ({
    __typename: "Transaction" as const,
    id,
    status,
    direction: TxDirection.Send,
    createdAt: 1_799_999_500,
    settlementAmount: -(sats + ONCHAIN_FEE),
    settlementFee: ONCHAIN_FEE,
    settlementCurrency: WalletCurrency.Btc,
    initiationVia: { __typename: "InitiationViaOnChain" as const },
  })
  /** A send of the wallet's to Alice, stamped after an attempt made now went out. */
  const sendToAliceTx = (id: string, status: TxStatus, sats = ANOTHER_AMOUNT) => ({
    ...sendTx(id, status),
    createdAt: 1_800_000_000,
    settlementAmount: -sats,
    settlementFee: 0,
    initiationVia: {
      __typename: "InitiationViaIntraLedger" as const,
      counterPartyWalletId: "wallet-alice",
      counterPartyUsername: "alice",
    },
  })
  type HistoryTx = ReturnType<typeof sendTx> | ReturnType<typeof sendToAliceTx>
  /** The backend's history of sends, newest first, as it stands now: the address's, and
   *  the wallet's. */
  let history: HistoryTx[] = []
  const connectionOf = () => ({
    pageInfo: { hasNextPage: false, endCursor: null },
    edges: history.map((node) => ({ node })),
  })
  const client = {
    query: jest.fn(async () => ({
      data: {
        me: {
          defaultAccount: {
            walletById: { transactionsByAddress: connectionOf() },
            transactions: connectionOf(),
          },
        },
      },
    })),
  } as unknown as ApolloClient<object>
  const clock = { nowMs: NOW_MS }
  beforeEach(() => {
    clock.nowMs = NOW_MS
  })
  const overLedger = (store: FakeStore) =>
    guardSendWith(
      depsWith(store, {
        lookUp: (attempt) => lookUpSendAttempt(client, attempt),
        nowMs: () => clock.nowMs,
      }),
    )
  const THIRD_KEY = "33333333-3333-4333-8333-333333333333"
  /** What finds a send to the attempt's target, as its stored attempt keeps it. */
  const storedFinderOf = ({ target }: SendAttempt): CustodialSendAttempt["finder"] =>
    target.kind === "address"
      ? { kind: "address", address: target.address }
      : target.kind === "user"
        ? {
            kind: "user",
            recipientWalletId: target.recipientWalletId,
            username: target.username,
          }
        : BY_PAYMENT_HASH

  it("binds no other payment's id to a lost send, and waits for its own to settle", async () => {
    const store = fakeStore([[ADDRESS_DESTINATION, lostToAddress()]])
    const guard = overLedger(store)

    /** Another amount sent since, still on its way and newest. */
    history = [sendTx("tx-b", TxStatus.Pending), sendTx("tx-a", TxStatus.Pending)]
    const first = sendAnswering()
    const found = await guard({ attempt: toAddress(), ...first })
    expect(found).toEqual({ kind: "earlierPaymentPending" })
    expect(store.pendingTo(ADDRESS_DESTINATION)).toEqual([
      expect.not.objectContaining({ pendingTransactionId: expect.anything() }),
    ])

    /** The other amount lands first: this send is still on its way. */
    history = [sendTx("tx-b", TxStatus.Success), sendTx("tx-a", TxStatus.Pending)]
    const again = sendAnswering()
    const held = await guard({
      attempt: toAddress({ idempotencyKey: OTHER_KEY }),
      ...again,
    })
    expect(held.kind).toBe("earlierPaymentPending")
    expect(again.send).not.toHaveBeenCalled()

    /** Both landed: the same request goes out again. */
    history = [sendTx("tx-b", TxStatus.Success), sendTx("tx-a", TxStatus.Success)]
    const later = sendAnswering()
    const sent = await guard({
      attempt: toAddress({ idempotencyKey: THIRD_KEY }),
      ...later,
    })
    expect(sent.kind).toBe("sent")
    expect(later.send).toHaveBeenCalledTimes(1)
  })

  it("holds the same request past the wait while any send there is still on its way", async () => {
    const store = fakeStore([[ADDRESS_DESTINATION, lostToAddress()]])
    history = [sendTx("tx-b", TxStatus.Success), sendTx("tx-a", TxStatus.Pending)]
    const { send } = sendAnswering()

    const guarded = await overLedger(store)({ attempt: toAddress(), send, answerOf })

    expect(guarded).toEqual({ kind: "earlierPaymentPending" })
    expect(store.pendingTo(ADDRESS_DESTINATION)).toHaveLength(1)
    expect(send).not.toHaveBeenCalled()
  })

  it.each([
    ["settles", TxStatus.Success],
    ["fails", TxStatus.Failure],
  ])(
    "keeps a lost send that could still land while only another payment there is on its way, and after it %s",
    async (_, settledAs) => {
      const store = fakeStore([
        [ADDRESS_DESTINATION, lostToAddress({ lastSentAtMs: NOW_MS - 60_000 })],
      ])
      const guard = overLedger(store)

      /** Only another payment there, still on its way: this send is not in the history. */
      history = [sendTx("tx-b", TxStatus.Pending)]
      const first = sendAnswering()
      const whileOnItsWay = await guard({
        attempt: toAddress({ idempotencyKey: KEY }),
        ...first,
      })
      expect(whileOnItsWay).toEqual({ kind: "mayStillLand" })
      expect(store.held.get(ADDRESS_DESTINATION)?.idempotencyKey).toBe(OTHER_KEY)
      expect(store.pendingTo(ADDRESS_DESTINATION)).toEqual([])

      /** The other payment ends while this send is still missing, within the wait. */
      history = [sendTx("tx-b", settledAs)]
      const again = sendAnswering()
      const afterItEnds = await guard({
        attempt: toAddress({ idempotencyKey: THIRD_KEY }),
        ...again,
      })
      expect(afterItEnds).toEqual({ kind: "mayStillLand" })
      expect(store.held.get(ADDRESS_DESTINATION)?.idempotencyKey).toBe(OTHER_KEY)

      expect(first.send).not.toHaveBeenCalled()
      expect(again.send).not.toHaveBeenCalled()
    },
  )

  it("tells a lost send ruled out only once it could no longer land, never as paid by another payment there", async () => {
    const store = fakeStore([
      [ADDRESS_DESTINATION, lostToAddress({ lastSentAtMs: NOW_MS - 60_000 })],
    ])
    const guard = overLedger(store)
    history = [sendTx("tx-b", TxStatus.Success)]

    clock.nowMs = NOW_MS - 60_000 + RULE_OUT_AFTER_MS
    const told = sendAnswering()
    const pastTheWait = await guard({ attempt: toAddress(), ...told })
    expect(pastTheWait).toEqual({ kind: "foundPaymentThere" })
    expect(told.send).not.toHaveBeenCalled()

    const next = sendAnswering()
    const sent = await guard({
      attempt: toAddress({ idempotencyKey: THIRD_KEY }),
      ...next,
    })
    expect(sent.kind).toBe("sent")
    expect(next.send).toHaveBeenCalledTimes(1)
  })

  it("keeps a send answered pending that could still land while it is missing and another payment there settled", async () => {
    const store = fakeStore(
      [],
      [
        [
          ADDRESS_DESTINATION,
          lostToAddress({
            lastSentAtMs: NOW_MS - 60_000,
          }),
        ],
      ],
    )
    const guard = overLedger(store)
    history = [sendTx("tx-b", TxStatus.Success)]

    const early = sendAnswering()
    const held = await guard({ attempt: toAddress(), ...early })
    expect(held).toEqual({ kind: "earlierPaymentPending" })
    expect(early.send).not.toHaveBeenCalled()
    expect(store.pendingTo(ADDRESS_DESTINATION)).toHaveLength(1)

    clock.nowMs = NOW_MS - 60_000 + RULE_OUT_AFTER_MS
    const later = sendAnswering()
    const sent = await guard({
      attempt: toAddress({ idempotencyKey: THIRD_KEY }),
      ...later,
    })
    expect(sent.kind).toBe("sent")
    expect(later.send).toHaveBeenCalledTimes(1)
  })

  const conflictCases = [
    {
      to: "an address",
      attempt: () => toAddress(),
      destination: ADDRESS_DESTINATION,
      landed: () => ({ ...sendTx("tx-b", TxStatus.Success), createdAt: 1_800_000_000 }),
    },
    {
      to: "a Blink user",
      attempt: () => attemptTo(),
      destination: "user:alice",
      landed: () => sendToAliceTx("tx-b", TxStatus.Success),
    },
  ]
  conflictCases.forEach(({ to, attempt, destination, landed }) => {
    it(`never takes another payment there that landed for a 409's own, to ${to}, and keeps it held`, async () => {
      const store = fakeStore()
      const guard = overLedger(store)
      history = [landed()]

      const conflicted = await guard({
        attempt: attempt(),
        send: jest.fn().mockRejectedValue(CONFLICT),
        answerOf: () => SendAnswer.Unknown,
      })
      expect(conflicted).toEqual({ kind: "mayStillLand" })
      expect(store.held.get(destination)?.idempotencyKey).toBe(KEY)
      expect(store.pendingTo(destination)).toEqual([])

      /** The next send under another key, within the wait, finds it still held. */
      const next = sendAnswering()
      const held = await guard({
        attempt: { ...attempt(), idempotencyKey: THIRD_KEY },
        ...next,
      })
      expect(held).toEqual({ kind: "mayStillLand" })
      expect(next.send).not.toHaveBeenCalled()
    })
  })

  it("keeps a lost send while only another payment there has landed and it could still land", async () => {
    const store = fakeStore([
      [ADDRESS_DESTINATION, lostToAddress({ lastSentAtMs: NOW_MS - 60_000 })],
    ])
    history = [sendTx("tx-b", TxStatus.Success)]
    const { send } = sendAnswering()

    const guarded = await overLedger(store)({ attempt: toAddress(), send, answerOf })

    expect(guarded).toEqual({ kind: "mayStillLand" })
    expect(store.held.get(ADDRESS_DESTINATION)?.idempotencyKey).toBe(OTHER_KEY)
    expect(store.pendingTo(ADDRESS_DESTINATION)).toEqual([])
    expect(send).not.toHaveBeenCalled()
  })

  /** A retry under its key answered 409, after the network dropped a payment the backend
   *  made: the one send there for its amount is its own. */
  conflictCases.forEach(({ to, attempt, destination }) => {
    it(`reports a retry to ${to} answered 409 as sent once the one send there for its amount shows`, async () => {
      const store = fakeStore([
        [
          destination,
          { ...lostToAddress(), idempotencyKey: KEY, finder: storedFinderOf(attempt()) },
        ],
      ])
      history = [
        to === "an address"
          ? sendTx("tx-own", TxStatus.Success, 1_000)
          : sendToAliceTx("tx-own", TxStatus.Success, 1_000),
        to === "an address"
          ? sendTx("tx-other", TxStatus.Pending)
          : sendToAliceTx("tx-other", TxStatus.Pending),
      ]

      const retried = await overLedger(store)({
        attempt: attempt(),
        send: jest.fn().mockRejectedValue(CONFLICT),
        answerOf: () => SendAnswer.Unknown,
      })

      expect(retried).toEqual({
        kind: "foundThisSend",
        payment: expect.objectContaining({ transactionId: "tx-own", status: "SUCCESS" }),
      })
      expect(store.held.size).toBe(0)
    })
  })

  it("tells a lost send to a Blink user found as the one send there for its amount, even while it could still land", async () => {
    const store = fakeStore([
      [
        "user:alice",
        storedAttempt({ request: sameRequest, lastSentAtMs: NOW_MS - 60_000 }),
      ],
    ])
    history = [sendToAliceTx("tx-own", TxStatus.Success, 1_000)]
    const { send } = sendAnswering()

    const guarded = await overLedger(store)({
      attempt: attemptTo({ request: { entered: "SAT:2000", settlement: "BTC:2000" } }),
      send,
      answerOf,
    })

    expect(guarded).toEqual({
      kind: "foundEarlierPayment",
      payment: expect.objectContaining({ transactionId: "tx-own" }),
    })
    expect(send).not.toHaveBeenCalled()
  })

  it("never ties a payment to a send to a Blink user with two sends there for its amount", async () => {
    const store = fakeStore([["user:alice", storedAttempt({ request: sameRequest })]])
    history = [
      sendToAliceTx("tx-a", TxStatus.Success, 1_000),
      sendToAliceTx("tx-b", TxStatus.Success, 1_000),
    ]
    const { send } = sendAnswering()

    const guarded = await overLedger(store)({ attempt: attemptTo(), send, answerOf })

    expect(guarded).toEqual({ kind: "foundPaymentThere" })
    expect(send).not.toHaveBeenCalled()
  })

  it("measures a retry answered 409 from its tries before, so it is told once it could no longer land", async () => {
    const triedAtMs = NOW_MS - RULE_OUT_AFTER_MS + 60_000
    const store = fakeStore([
      [
        "user:alice",
        storedAttempt({
          idempotencyKey: KEY,
          request: sameRequest,
          firstSentAtMs: triedAtMs,
          lastSentAtMs: triedAtMs,
        }),
      ],
    ])
    const guard = overLedger(store)
    /** Two sends there for its amount: which one is its own can't be told. */
    history = [
      sendToAliceTx("tx-a", TxStatus.Success, 1_000),
      sendToAliceTx("tx-b", TxStatus.Success, 1_000),
    ]
    const retry = () =>
      guard({
        attempt: attemptTo(),
        send: jest.fn().mockRejectedValue(CONFLICT),
        answerOf: () => SendAnswer.Unknown,
      })

    expect(await retry()).toEqual({ kind: "mayStillLand" })
    expect(store.held.get("user:alice")?.lastSentAtMs).toBe(triedAtMs)

    clock.nowMs = triedAtMs + RULE_OUT_AFTER_MS
    expect(await retry()).toEqual({ kind: "foundPaymentThere" })
    expect(store.held.size).toBe(0)
  })

  it("counts a retry that threw as a try that could still land", async () => {
    const triedAtMs = NOW_MS - 60_000
    const store = fakeStore([
      [
        "user:alice",
        storedAttempt({
          idempotencyKey: KEY,
          request: sameRequest,
          firstSentAtMs: triedAtMs,
          lastSentAtMs: triedAtMs,
        }),
      ],
    ])
    const lost = new Error("Network request failed")

    await expect(
      overLedger(store)({
        attempt: attemptTo(),
        send: jest.fn().mockRejectedValue(lost),
        answerOf: () => SendAnswer.Unknown,
      }),
    ).rejects.toBe(lost)

    expect(store.held.get("user:alice")?.lastSentAtMs).toBe(NOW_MS)
  })

  /** The backend answers an on-chain send as gone out once it is queued for payout; the
   *  history keeps it pending until it confirms. */
  describe("a send to an address answered as gone out", () => {
    /** A send of the wallet's to the address, stamped after one made now went out. */
    const sentSince = (id: string, status: TxStatus, sats: number) => ({
      ...sendTx(id, status, sats),
      createdAt: 1_800_000_000,
    })

    it("holds the same request back until its payment confirms, showing that payment", async () => {
      const store = fakeStore()
      const guard = overLedger(store)
      history = []
      const first = sendAnswering(SendAnswer.WentOut)

      expect((await guard({ attempt: toAddress(), ...first })).kind).toBe("sent")
      expect(store.held.size).toBe(0)
      expect(store.pendingTo(ADDRESS_DESTINATION)).toEqual([
        expect.objectContaining({ idempotencyKey: KEY, request: sameRequest }),
      ])

      /** Scanned again while it is unconfirmed, from the Dollar wallet too. */
      history = [sentSince("tx-own", TxStatus.Pending, 1_000)]
      const again = sendAnswering()
      const refused = await guard({
        attempt: toAddress({ idempotencyKey: OTHER_KEY }),
        ...again,
      })
      expect(refused).toEqual({
        kind: "earlierPaymentPending",
        payment: expect.objectContaining({ transactionId: "tx-own", status: "PENDING" }),
      })
      const fromDollar = await guard({
        attempt: toAddress({
          idempotencyKey: OTHER_KEY,
          sendingWalletId: "wallet-usd",
          request: { entered: "SAT:1000", settlement: "USD:70" },
        }),
        ...again,
      })
      expect(fromDollar.kind).toBe("earlierPaymentPending")
      expect(again.send).not.toHaveBeenCalled()

      /** Another amount to the address goes out meanwhile. */
      const other = sendAnswering(SendAnswer.WentOut)
      const otherAmount = await guard({
        attempt: toAddress({
          idempotencyKey: THIRD_KEY,
          request: { entered: "SAT:2000", settlement: "BTC:2000" },
        }),
        ...other,
      })
      expect(otherAmount.kind).toBe("sent")

      /** Confirmed: the same request goes out again. */
      history = [
        sentSince("tx-other", TxStatus.Pending, 2_000),
        sentSince("tx-own", TxStatus.Success, 1_000),
      ]
      const later = sendAnswering()
      const sent = await guard({
        attempt: toAddress({ idempotencyKey: "44444444-4444-4444-8444-444444444444" }),
        ...later,
      })
      expect(sent.kind).toBe("sent")
      expect(later.send).toHaveBeenCalledTimes(1)
    })

    it("still holds it back after the app is closed and opened again", async () => {
      /** The device's storage, as JSON between launches. */
      let kept = "{}"
      const storage: SendAttemptStorage = {
        load: async () => new Map(Object.entries(JSON.parse(kept))),
        save: async (_, attempts) => {
          kept = JSON.stringify(Object.fromEntries(attempts))
        },
      }
      const launch = (accountKey: string) =>
        guardSendWith(
          depsWith(fakeStore(), {
            storeFor: () => sendAttemptStoreFor(accountKey, storage),
            lookUp: (attempt) => lookUpSendAttempt(client, attempt),
            turns: createDestinationTurns(),
          }),
        )
      history = []
      await launch("relaunch-first")({
        attempt: toAddress(),
        ...sendAnswering(SendAnswer.WentOut),
      })

      history = [sentSince("tx-own", TxStatus.Pending, 1_000)]
      const again = sendAnswering()
      const refused = await launch("relaunch-second")({
        attempt: toAddress({ idempotencyKey: OTHER_KEY }),
        ...again,
      })

      expect(refused).toEqual({
        kind: "earlierPaymentPending",
        payment: expect.objectContaining({ transactionId: "tx-own" }),
      })
      expect(again.send).not.toHaveBeenCalled()
    })

    it.each([
      ["a Blink user", () => attemptTo(), "user:alice"],
      ["an invoice", () => toInvoice(), INVOICE_DESTINATION],
    ] as const)(
      "holds nothing for a send to %s answered as gone out",
      async (_, attempt, destination) => {
        const store = fakeStore()
        const { send } = sendAnswering(SendAnswer.WentOut)

        await overLedger(store)({ attempt: attempt(), send, answerOf })

        expect(store.pendingTo(destination)).toEqual([])
        expect(store.held.size).toBe(0)
      },
    )
  })

  it("never settles a kept send by another payment when its own is missing from the history", async () => {
    const store = fakeStore(
      [],
      [
        [
          ADDRESS_DESTINATION,
          lostToAddress({
            pendingTransactionId: "tx-a",
          }),
        ],
      ],
    )
    history = [sendTx("tx-b", TxStatus.Success)]
    const { send } = sendAnswering()

    const guarded = await overLedger(store)({ attempt: toAddress(), send, answerOf })

    expect(guarded).toEqual({ kind: "historyUnreadable" })
    expect(store.pendingTo(ADDRESS_DESTINATION)).toHaveLength(1)
    expect(send).not.toHaveBeenCalled()
  })
})
