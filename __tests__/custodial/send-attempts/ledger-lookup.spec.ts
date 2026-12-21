import { it } from "@jest/globals"
import { ApolloClient } from "@apollo/client"
import {
  LOOKUP_MAX_PAGES,
  LOOKUP_PAGE_SIZE,
  lookUpSendAttempt,
} from "@app/custodial/send-attempts/ledger-lookup"
import type { CustodialSendAttempt } from "@app/custodial/send-attempts/storage"
import {
  SendAttemptByPaymentHashDocument,
  SendAttemptsFromWalletDocument,
  SendAttemptsToAddressDocument,
  TxDirection,
  TxStatus,
  WalletCurrency,
} from "@app/graphql/generated"

const LOOK_BACK_FROM = 1_800_000_000

type Tx = {
  __typename: "Transaction"
  id: string
  status: TxStatus
  direction: TxDirection
  createdAt: number
  settlementAmount: number
  settlementFee: number
  settlementCurrency: WalletCurrency
  initiationVia:
    | {
        __typename: "InitiationViaIntraLedger"
        counterPartyWalletId?: string | null
        counterPartyUsername?: string | null
      }
    | { __typename: "InitiationViaLn" }
    | { __typename: "InitiationViaOnChain" }
}

const tx = (overrides: Partial<Tx> = {}): Tx => ({
  __typename: "Transaction",
  id: "tx-1",
  status: TxStatus.Success,
  direction: TxDirection.Send,
  createdAt: LOOK_BACK_FROM + 60,
  /** For an amount no attempt here asks for, unless a test says otherwise. */
  settlementAmount: -700,
  settlementFee: 0,
  settlementCurrency: WalletCurrency.Btc,
  initiationVia: { __typename: "InitiationViaOnChain" },
  ...overrides,
})

const toAlice = (overrides: Partial<Tx> = {}): Tx =>
  tx({
    initiationVia: {
      __typename: "InitiationViaIntraLedger",
      counterPartyWalletId: "wallet-alice",
      counterPartyUsername: "alice",
    },
    ...overrides,
  })

const attemptFinding = (
  finder: CustodialSendAttempt["finder"],
  overrides: Partial<CustodialSendAttempt> = {},
): CustodialSendAttempt => ({
  idempotencyKey: "key-1",
  finder,
  sendingWalletId: "wallet-btc",
  request: { entered: "SAT:1000", settlement: "BTC:1000" },
  firstSentAtMs: 1_800_000_000_000,
  lastSentAtMs: 1_800_000_000_000,
  lookBackFromSec: LOOK_BACK_FROM,
  knownTransactionIds: ["tx-known"],
  ...overrides,
})

const BY_HASH = attemptFinding({ kind: "paymentHash", paymentHash: "hash-1" })
const TO_ADDRESS = attemptFinding({ kind: "address", address: "bc1qaddress" })
const TO_ALICE = attemptFinding({
  kind: "user",
  recipientWalletId: "wallet-alice",
  username: "Alice",
})

const clientAnswering = (query: jest.Mock) =>
  ({ query }) as unknown as ApolloClient<object>

const hashAnswer = (transactions: Tx[] | null) => ({
  data: {
    me: { defaultAccount: { walletById: { transactionsByPaymentHash: transactions } } },
  },
})

const connection = (
  transactions: Tx[],
  { hasNextPage = false, endCursor = "cursor-1" } = {},
) => ({
  pageInfo: { hasNextPage, endCursor },
  edges: transactions.map((node) => ({ node })),
})

const addressAnswer = (transactions: Tx[], pageInfo = {}) => ({
  data: {
    me: {
      defaultAccount: {
        walletById: { transactionsByAddress: connection(transactions, pageInfo) },
      },
    },
  },
})

const walletAnswer = (transactions: Tx[], pageInfo = {}) => ({
  data: { me: { defaultAccount: { transactions: connection(transactions, pageInfo) } } },
})

describe("lookUpSendAttempt, an invoice by its payment hash", () => {
  it("asks the attempt's wallet for the hash, never a cached copy", async () => {
    const query = jest.fn().mockResolvedValue(hashAnswer([]))

    await lookUpSendAttempt(clientAnswering(query), BY_HASH)

    expect(query).toHaveBeenCalledWith({
      query: SendAttemptByPaymentHashDocument,
      variables: { walletId: "wallet-btc", paymentHash: "hash-1" },
      fetchPolicy: "no-cache",
    })
  })

  it("finds the payment that went out over one still on its way", async () => {
    const query = jest
      .fn()
      .mockResolvedValue(
        hashAnswer([
          tx({ id: "tx-pending", status: TxStatus.Pending }),
          tx({ id: "tx-paid", status: TxStatus.Success }),
        ]),
      )

    expect(await lookUpSendAttempt(clientAnswering(query), BY_HASH)).toEqual({
      status: "found",
      payment: {
        transactionId: "tx-paid",
        status: "SUCCESS",
        createdAt: LOOK_BACK_FROM + 60,
      },
      isOwn: true,
    })
  })

  it("finds a payment still on its way", async () => {
    const query = jest
      .fn()
      .mockResolvedValue(hashAnswer([tx({ id: "tx-pending", status: TxStatus.Pending })]))

    const lookup = await lookUpSendAttempt(clientAnswering(query), BY_HASH)

    expect(lookup).toEqual(
      expect.objectContaining({
        payment: expect.objectContaining({
          transactionId: "tx-pending",
          status: "PENDING",
        }),
      }),
    )
  })

  it.each([
    ["a payment that failed and was given back", tx({ status: TxStatus.Failure })],
    ["a payment received", tx({ direction: TxDirection.Receive })],
  ])("finds nothing in %s", async (_, given) => {
    const query = jest.fn().mockResolvedValue(hashAnswer([given]))

    expect(await lookUpSendAttempt(clientAnswering(query), BY_HASH)).toEqual({
      status: "notFound",
    })
  })

  it("can't read a history that answers nothing", async () => {
    const query = jest.fn().mockResolvedValue(hashAnswer(null))

    expect(await lookUpSendAttempt(clientAnswering(query), BY_HASH)).toEqual({
      status: "unreadable",
    })
  })

  it("can't read a history whose request fails", async () => {
    const query = jest.fn().mockRejectedValue(new Error("Network request failed"))

    expect(await lookUpSendAttempt(clientAnswering(query), BY_HASH)).toEqual({
      status: "unreadable",
    })
  })
})

describe("lookUpSendAttempt, a bitcoin address among the sends to it", () => {
  it("asks for the wallet's sends to the address, newest first", async () => {
    const query = jest.fn().mockResolvedValue(addressAnswer([]))

    await lookUpSendAttempt(clientAnswering(query), TO_ADDRESS)

    expect(query).toHaveBeenCalledWith({
      query: SendAttemptsToAddressDocument,
      variables: {
        walletId: "wallet-btc",
        address: "bc1qaddress",
        first: LOOKUP_PAGE_SIZE,
        after: undefined,
      },
      fetchPolicy: "no-cache",
    })
  })

  it("finds a send to it made since the attempt", async () => {
    const query = jest.fn().mockResolvedValue(addressAnswer([tx({ id: "tx-new" })]))

    const lookup = await lookUpSendAttempt(clientAnswering(query), TO_ADDRESS)

    expect(lookup).toEqual(
      expect.objectContaining({
        payment: expect.objectContaining({ transactionId: "tx-new" }),
      }),
    )
  })

  it.each([
    ["one the account already held", tx({ id: "tx-known" })],
    ["one made before the attempt", tx({ createdAt: LOOK_BACK_FROM - 1 })],
  ])("passes over %s", async (_, given) => {
    const query = jest.fn().mockResolvedValue(addressAnswer([given]))

    expect(await lookUpSendAttempt(clientAnswering(query), TO_ADDRESS)).toEqual({
      status: "notFound",
    })
  })

  it("reads on while a page still reaches no further back than the attempt", async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce(
        addressAnswer([tx({ id: "tx-recent", direction: TxDirection.Receive })], {
          hasNextPage: true,
          endCursor: "page-1",
        }),
      )
      .mockResolvedValueOnce(addressAnswer([tx({ id: "tx-paid" })]))

    const lookup = await lookUpSendAttempt(clientAnswering(query), TO_ADDRESS)

    expect(query).toHaveBeenLastCalledWith(
      expect.objectContaining({
        variables: expect.objectContaining({ after: "page-1" }),
      }),
    )
    expect(lookup).toEqual(
      expect.objectContaining({
        payment: expect.objectContaining({ transactionId: "tx-paid" }),
      }),
    )
  })

  it("stops once a page reaches back before the attempt", async () => {
    const query = jest.fn().mockResolvedValue(
      addressAnswer([tx({ createdAt: LOOK_BACK_FROM - 10, id: "tx-old" })], {
        hasNextPage: true,
      }),
    )

    expect(await lookUpSendAttempt(clientAnswering(query), TO_ADDRESS)).toEqual({
      status: "notFound",
    })
    expect(query).toHaveBeenCalledTimes(1)
  })

  it("stops at the end of a history with no cursor to read on from", async () => {
    const query = jest
      .fn()
      .mockResolvedValue(addressAnswer([], { hasNextPage: true, endCursor: null }))

    expect(await lookUpSendAttempt(clientAnswering(query), TO_ADDRESS)).toEqual({
      status: "notFound",
    })
  })

  it("can't read a history with more sends since the attempt than a look reads", async () => {
    const query = jest
      .fn()
      .mockResolvedValue(
        addressAnswer([tx({ direction: TxDirection.Receive })], { hasNextPage: true }),
      )

    expect(await lookUpSendAttempt(clientAnswering(query), TO_ADDRESS)).toEqual({
      status: "unreadable",
    })
    expect(query).toHaveBeenCalledTimes(LOOKUP_MAX_PAGES)
  })

  it("can't read a page that answers nothing", async () => {
    const query = jest.fn().mockResolvedValue({ data: { me: null } })

    expect(await lookUpSendAttempt(clientAnswering(query), TO_ADDRESS)).toEqual({
      status: "unreadable",
    })
  })

  it("reads a page with no edges as empty", async () => {
    const query = jest.fn().mockResolvedValue({
      data: {
        me: {
          defaultAccount: {
            walletById: {
              transactionsByAddress: { pageInfo: { hasNextPage: false }, edges: null },
            },
          },
        },
      },
    })

    expect(await lookUpSendAttempt(clientAnswering(query), TO_ADDRESS)).toEqual({
      status: "notFound",
    })
  })
})

describe("lookUpSendAttempt, a Blink user among the wallet's sends", () => {
  it("asks for the sending wallet's transactions, newest first", async () => {
    const query = jest.fn().mockResolvedValue(walletAnswer([]))

    await lookUpSendAttempt(clientAnswering(query), TO_ALICE)

    expect(query).toHaveBeenCalledWith({
      query: SendAttemptsFromWalletDocument,
      variables: { walletIds: ["wallet-btc"], first: LOOKUP_PAGE_SIZE, after: undefined },
      fetchPolicy: "no-cache",
    })
  })

  it.each([
    [
      "their wallet",
      toAlice({
        initiationVia: {
          __typename: "InitiationViaIntraLedger",
          counterPartyWalletId: "wallet-alice",
          counterPartyUsername: null,
        },
      }),
    ],
    [
      "their username, in any case",
      toAlice({
        initiationVia: {
          __typename: "InitiationViaIntraLedger",
          counterPartyWalletId: "wallet-alice-usd",
          counterPartyUsername: "ALICE",
        },
      }),
    ],
  ])("finds a send to %s made since the attempt", async (_, given) => {
    const query = jest.fn().mockResolvedValue(walletAnswer([given]))

    expect((await lookUpSendAttempt(clientAnswering(query), TO_ALICE)).status).toBe(
      "found",
    )
  })

  it.each([
    [
      "a send to someone else",
      toAlice({
        initiationVia: {
          __typename: "InitiationViaIntraLedger",
          counterPartyWalletId: "wallet-bob",
          counterPartyUsername: "bob",
        },
      }),
    ],
    [
      "a send that went out over Lightning",
      tx({ initiationVia: { __typename: "InitiationViaLn" } }),
    ],
    ["a send to them the account already held", toAlice({ id: "tx-known" })],
    [
      "a send to them made before the attempt",
      toAlice({ createdAt: LOOK_BACK_FROM - 1 }),
    ],
  ])("passes over %s", async (_, given) => {
    const query = jest.fn().mockResolvedValue(walletAnswer([given]))

    expect(await lookUpSendAttempt(clientAnswering(query), TO_ALICE)).toEqual({
      status: "notFound",
    })
  })
})

/** An address or a Blink user takes other payments too. A later one for another amount
 *  that landed first must not read as the pending send having landed. */
describe("lookUpSendAttempt, a send kept as pending", () => {
  const PENDING_TO_ADDRESS = attemptFinding({ kind: "address", address: "bc1qaddress" })
  const laterSettled = tx({ id: "tx-later", status: TxStatus.Success })
  /** Its own payment, once the history showed it; on its way. */
  const ownPending = tx({ id: "tx-own", status: TxStatus.Pending })

  it("stays pending while another send to the address has landed", async () => {
    const query = jest.fn().mockResolvedValue(addressAnswer([laterSettled, ownPending]))

    const lookup = await lookUpSendAttempt(clientAnswering(query), PENDING_TO_ADDRESS)

    expect(lookup).toEqual({
      status: "found",
      payment: expect.objectContaining({ transactionId: "tx-own", status: "PENDING" }),
      isOwn: false,
    })
  })

  it("reads its own transaction once its id is known", async () => {
    const query = jest
      .fn()
      .mockResolvedValue(
        addressAnswer([tx({ id: "tx-other", status: TxStatus.Pending }), ownPending]),
      )

    const lookup = await lookUpSendAttempt(clientAnswering(query), {
      ...PENDING_TO_ADDRESS,
      pendingTransactionId: "tx-own",
    })

    expect(lookup).toEqual({
      status: "found",
      payment: expect.objectContaining({ transactionId: "tx-own", status: "PENDING" }),
      isOwn: true,
    })
  })

  it("is settled once its own transaction has, whatever else is on its way", async () => {
    const query = jest
      .fn()
      .mockResolvedValue(
        addressAnswer([
          tx({ id: "tx-other", status: TxStatus.Pending }),
          tx({ id: "tx-own", status: TxStatus.Success }),
        ]),
      )

    const lookup = await lookUpSendAttempt(clientAnswering(query), {
      ...PENDING_TO_ADDRESS,
      pendingTransactionId: "tx-own",
    })

    expect(lookup).toEqual({
      status: "found",
      payment: expect.objectContaining({ transactionId: "tx-own", status: "SUCCESS" }),
      isOwn: true,
    })
  })

  it("can't read a send kept with its own transaction while that one is missing, though another landed", async () => {
    const query = jest.fn().mockResolvedValue(addressAnswer([laterSettled]))

    const lookup = await lookUpSendAttempt(clientAnswering(query), {
      ...PENDING_TO_ADDRESS,
      pendingTransactionId: "tx-own",
    })

    expect(lookup).toEqual({ status: "unreadable" })
  })

  it("is given back once its own transaction failed, though another landed", async () => {
    const query = jest
      .fn()
      .mockResolvedValue(
        addressAnswer([laterSettled, tx({ id: "tx-own", status: TxStatus.Failure })]),
      )

    const lookup = await lookUpSendAttempt(clientAnswering(query), {
      ...PENDING_TO_ADDRESS,
      pendingTransactionId: "tx-own",
    })

    expect(lookup).toEqual({ status: "notFound" })
  })

  it("stays pending while another send to the same Blink user has landed", async () => {
    const query = jest
      .fn()
      .mockResolvedValue(
        walletAnswer([
          toAlice({ id: "tx-later", status: TxStatus.Success }),
          toAlice({ id: "tx-own", status: TxStatus.Pending }),
        ]),
      )

    const lookup = await lookUpSendAttempt(clientAnswering(query), TO_ALICE)

    expect(lookup).toEqual({
      status: "found",
      payment: expect.objectContaining({ transactionId: "tx-own", status: "PENDING" }),
      isOwn: false,
    })
  })
})

/** A lost send to an address or a Blink user that no send there ties to may be any send
 *  there since, so one still on its way stands for it over one that landed. */
describe("lookUpSendAttempt, a lost send to an address or a Blink user", () => {
  it("takes a send to the address still on its way over one that landed", async () => {
    const query = jest
      .fn()
      .mockResolvedValue(
        addressAnswer([
          tx({ id: "tx-later", status: TxStatus.Success }),
          tx({ id: "tx-own", status: TxStatus.Pending }),
        ]),
      )

    expect(await lookUpSendAttempt(clientAnswering(query), TO_ADDRESS)).toEqual({
      status: "found",
      payment: expect.objectContaining({ transactionId: "tx-own", status: "PENDING" }),
      isOwn: false,
    })
  })

  it("takes a send to the Blink user still on its way over one that landed", async () => {
    const query = jest
      .fn()
      .mockResolvedValue(
        walletAnswer([
          toAlice({ id: "tx-later", status: TxStatus.Success }),
          toAlice({ id: "tx-own", status: TxStatus.Pending }),
        ]),
      )

    expect(await lookUpSendAttempt(clientAnswering(query), TO_ALICE)).toEqual({
      status: "found",
      payment: expect.objectContaining({ transactionId: "tx-own", status: "PENDING" }),
      isOwn: false,
    })
  })
})

/** To an address or a Blink user, the one send there since the attempt went out for the
 *  amount it was asked for is its own; with none or several, which one can't be told. */
describe("lookUpSendAttempt, the one send there for the attempt's amount", () => {
  /** 1,000 sats as they left the wallet: the history counts an on-chain fee in. */
  const forTheAmount = (overrides: Partial<Tx> = {}) =>
    tx({ settlementAmount: -1_150, settlementFee: 150, ...overrides })

  it("takes it for the attempt's own over another send to the address on its way", async () => {
    const query = jest
      .fn()
      .mockResolvedValue(
        addressAnswer([
          tx({ id: "tx-other", status: TxStatus.Pending }),
          forTheAmount({ id: "tx-own" }),
        ]),
      )

    expect(await lookUpSendAttempt(clientAnswering(query), TO_ADDRESS)).toEqual({
      status: "found",
      payment: expect.objectContaining({ transactionId: "tx-own", status: "SUCCESS" }),
      isOwn: true,
    })
  })

  it("takes the one send to the Blink user for the amount for the attempt's own", async () => {
    const query = jest
      .fn()
      .mockResolvedValue(
        walletAnswer([
          toAlice({ id: "tx-other" }),
          toAlice({ id: "tx-own", status: TxStatus.Pending, settlementAmount: -1_000 }),
        ]),
      )

    expect(await lookUpSendAttempt(clientAnswering(query), TO_ALICE)).toEqual({
      status: "found",
      payment: expect.objectContaining({ transactionId: "tx-own", status: "PENDING" }),
      isOwn: true,
    })
  })

  it("reads a Dollar send's amount in cents", async () => {
    const query = jest.fn().mockResolvedValue(
      addressAnswer([
        forTheAmount({
          id: "tx-own",
          settlementAmount: -70,
          settlementFee: 5,
          settlementCurrency: WalletCurrency.Usd,
        }),
      ]),
    )

    const lookup = await lookUpSendAttempt(clientAnswering(query), {
      ...TO_ADDRESS,
      request: { entered: "USD:65", settlement: "USD:65" },
    })

    expect(lookup).toEqual(expect.objectContaining({ isOwn: true }))
  })

  it.each([
    [
      "two sends there for the amount",
      [
        forTheAmount({ id: "tx-a" }),
        forTheAmount({ id: "tx-b", status: TxStatus.Pending }),
      ],
      "tx-b",
    ],
    [
      "a send for the same number of cents",
      [forTheAmount({ id: "tx-a", settlementCurrency: WalletCurrency.Usd })],
      "tx-a",
    ],
    [
      "a send for the amount without its fee",
      [tx({ id: "tx-a", settlementAmount: -1_000, settlementFee: 150 })],
      "tx-a",
    ],
  ])("ties nothing to the attempt over %s", async (_, sends, expectedId) => {
    const query = jest.fn().mockResolvedValue(addressAnswer(sends))

    expect(await lookUpSendAttempt(clientAnswering(query), TO_ADDRESS)).toEqual({
      status: "found",
      payment: expect.objectContaining({ transactionId: expectedId }),
      isOwn: false,
    })
  })

  it("counts no send the account already held when the attempt went out", async () => {
    const query = jest
      .fn()
      .mockResolvedValue(addressAnswer([forTheAmount({ id: "tx-known" })]))

    expect(await lookUpSendAttempt(clientAnswering(query), TO_ADDRESS)).toEqual({
      status: "notFound",
    })
  })

  it("reads the attempt as given back once its own send failed, whatever else landed there", async () => {
    const query = jest
      .fn()
      .mockResolvedValue(
        addressAnswer([
          tx({ id: "tx-other" }),
          forTheAmount({ id: "tx-own", status: TxStatus.Failure }),
        ]),
      )

    expect(await lookUpSendAttempt(clientAnswering(query), TO_ADDRESS)).toEqual({
      status: "notFound",
    })
  })
})
