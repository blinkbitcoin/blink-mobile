import { ApolloClient, gql } from "@apollo/client"
import {
  SendAttemptByPaymentHashDocument,
  SendAttemptByPaymentHashQuery,
  SendAttemptByPaymentHashQueryVariables,
  SendAttemptsFromWalletDocument,
  SendAttemptsFromWalletQuery,
  SendAttemptsFromWalletQueryVariables,
  SendAttemptsToAddressDocument,
  SendAttemptsToAddressQuery,
  SendAttemptsToAddressQueryVariables,
  SendAttemptTransactionFragment,
  TxDirection,
  TxStatus,
} from "@app/graphql/generated"
import type { FoundPayment, SendAttemptRequest } from "@app/types/send-attempt"

import type { AttemptFinder, CustodialSendAttempt } from "./storage"

gql`
  fragment SendAttemptTransaction on Transaction {
    id
    status
    direction
    createdAt
    settlementAmount
    settlementFee
    settlementCurrency
    initiationVia {
      ... on InitiationViaIntraLedger {
        counterPartyWalletId
        counterPartyUsername
      }
    }
  }

  query sendAttemptByPaymentHash($walletId: WalletId!, $paymentHash: PaymentHash!) {
    me {
      id
      defaultAccount {
        id
        walletById(walletId: $walletId) {
          id
          transactionsByPaymentHash(paymentHash: $paymentHash) {
            ...SendAttemptTransaction
          }
        }
      }
    }
  }

  query sendAttemptsToAddress(
    $walletId: WalletId!
    $address: OnChainAddress!
    $first: Int
    $after: String
  ) {
    me {
      id
      defaultAccount {
        id
        walletById(walletId: $walletId) {
          id
          transactionsByAddress(address: $address, first: $first, after: $after) {
            pageInfo {
              hasNextPage
              endCursor
            }
            edges {
              node {
                ...SendAttemptTransaction
              }
            }
          }
        }
      }
    }
  }

  query sendAttemptsFromWallet($walletIds: [WalletId!], $first: Int, $after: String) {
    me {
      id
      defaultAccount {
        id
        transactions(first: $first, after: $after, walletIds: $walletIds) {
          pageInfo {
            hasNextPage
            endCursor
          }
          edges {
            node {
              ...SendAttemptTransaction
            }
          }
        }
      }
    }
  }
`

/**
 * What the wallet's history says of an attempt: its payment found, read to before the
 * attempt without it, or not readable (a request that failed, or more sends since the
 * attempt than a look reads). A payment found is the attempt's own (`isOwn`) only when
 * the history ties it to the attempt; otherwise it is a payment to the destination that
 * may be another one.
 */
export type LedgerLookup =
  | { status: "found"; payment: FoundPayment; isOwn: boolean }
  | { status: "notFound" }
  | { status: "unreadable" }

/** How many transactions a page asks for, and how many pages a look reads at most. */
export const LOOKUP_PAGE_SIZE = 50
export const LOOKUP_MAX_PAGES = 4

const NOT_FOUND: LedgerLookup = { status: "notFound" }
const UNREADABLE: LedgerLookup = { status: "unreadable" }

type Page = {
  transactions: ReadonlyArray<SendAttemptTransactionFragment>
  hasNextPage: boolean
  endCursor?: string | null
}

type Connection = {
  pageInfo: { hasNextPage: boolean; endCursor?: string | null }
  edges?: ReadonlyArray<{ node: SendAttemptTransactionFragment }> | null
}

const pageOf = (connection: Connection | null | undefined): Page | undefined => {
  if (!connection) return undefined
  return {
    transactions: (connection.edges ?? []).map(({ node }) => node),
    hasNextPage: connection.pageInfo.hasNextPage,
    endCursor: connection.pageInfo.endCursor,
  }
}

const isOutgoing = (tx: SendAttemptTransactionFragment): boolean =>
  tx.direction === TxDirection.Send

/** Made after the attempt first went out: stamped no earlier than it could be, and none
 *  of what the account already held then. */
const isMadeSince =
  (attempt: CustodialSendAttempt) =>
  (tx: SendAttemptTransactionFragment): boolean => {
    const isLateEnough = tx.createdAt >= attempt.lookBackFromSec
    const wasKnown = attempt.knownTransactionIds.includes(tx.id)
    return isLateEnough && !wasKnown
  }

const isToUser =
  ({ recipientWalletId, username }: { recipientWalletId: string; username: string }) =>
  (tx: SendAttemptTransactionFragment): boolean => {
    const via = tx.initiationVia
    if (via?.__typename !== "InitiationViaIntraLedger") return false
    const isToWallet = via.counterPartyWalletId === recipientWalletId
    const isToUsername =
      via.counterPartyUsername?.toLowerCase() === username.toLowerCase()
    return isToWallet || isToUsername
  }

/**
 * Whether an attempt's finder alone ties what it finds to it: an invoice is paid once, so
 * a send found by its payment hash is its own. An address or a Blink user takes other
 * payments too.
 */
export const isFoundExactly = (attempt: CustodialSendAttempt): boolean =>
  attempt.finder.kind === "paymentHash"

/** Whether a send left the wallet for the amount the attempt was asked for. The history's
 *  settlement amount is signed and counts the fee in, so the fee is taken back out. */
const isForRequest =
  ({ settlement }: SendAttemptRequest) =>
  (tx: SendAttemptTransactionFragment): boolean => {
    const [currency, amount] = settlement.split(":")
    const sentAmount = Math.abs(tx.settlementAmount) - Math.abs(tx.settlementFee)
    return tx.settlementCurrency === currency && sentAmount === Number(amount)
  }

/**
 * The sends that are the attempt's own, when the history can tell: the one kept as its
 * transaction; every one found by its payment hash; or, to an address or a Blink user,
 * the only send there since it went out for the amount it was asked for. With none or
 * several for that amount, which one is its own can't be told.
 */
const ownSendsAmong = (
  attempt: CustodialSendAttempt,
  sends: ReadonlyArray<SendAttemptTransactionFragment>,
): ReadonlyArray<SendAttemptTransactionFragment> | undefined => {
  const ownId = attempt.pendingTransactionId
  if (ownId) return sends.filter((tx) => tx.id === ownId)
  if (isFoundExactly(attempt)) return sends
  const forRequest = sends.filter(isForRequest(attempt.request))
  return forRequest.length === 1 ? forRequest : undefined
}

const foundOf = (tx: SendAttemptTransactionFragment, isOwn: boolean): LedgerLookup => ({
  status: "found",
  payment: {
    transactionId: tx.id,
    status: tx.status === TxStatus.Success ? "SUCCESS" : "PENDING",
    createdAt: tx.createdAt,
  },
  isOwn,
})

/**
 * The attempt's payment among its sends. Only a send that went out or is on its way
 * paid, one that failed was given back; of its own, the one that went out wins over one
 * still on its way. A send kept with its own transaction is read from that one alone:
 * missing from the history, it is no sign it settled. With none of them its own, a send
 * there still on its way stands for it, since it may be this one; failing that, one that
 * landed, which may be another.
 */
const foundAmong = (
  attempt: CustodialSendAttempt,
  transactions: ReadonlyArray<SendAttemptTransactionFragment>,
): LedgerLookup => {
  const sends = transactions.filter(isOutgoing)
  const own = ownSendsAmong(attempt, sends)
  if (attempt.pendingTransactionId && !own?.length) return UNREADABLE
  if (own) {
    const paid =
      own.find((tx) => tx.status === TxStatus.Success) ??
      own.find((tx) => tx.status === TxStatus.Pending)
    return paid ? foundOf(paid, true) : NOT_FOUND
  }
  const there =
    sends.find((tx) => tx.status === TxStatus.Pending) ??
    sends.find((tx) => tx.status === TxStatus.Success)
  return there ? foundOf(there, false) : NOT_FOUND
}

/**
 * Reads pages newest first until one reaches back before the attempt, or the history
 * ends. Past the most it reads, the attempt's payment could still be further back, so the
 * history is not readable for it.
 */
const readSince = async (
  attempt: CustodialSendAttempt,
  fetchPage: (after: string | undefined) => Promise<Page | undefined>,
  matches: (tx: SendAttemptTransactionFragment) => boolean,
): Promise<LedgerLookup> => {
  const candidates: SendAttemptTransactionFragment[] = []
  let after: string | undefined
  for (let read = 0; read < LOOKUP_MAX_PAGES; read += 1) {
    const page = await fetchPage(after)
    if (!page) return UNREADABLE
    candidates.push(...page.transactions.filter(matches))
    const oldest = page.transactions[page.transactions.length - 1]
    const reachesBefore =
      oldest !== undefined && oldest.createdAt < attempt.lookBackFromSec
    /** The history ends where there is no next page, or no cursor to read it from. */
    const nextCursor = page.hasNextPage ? page.endCursor : undefined
    if (reachesBefore || !nextCursor) return foundAmong(attempt, candidates)
    after = nextCursor
  }
  return UNREADABLE
}

const lookByPaymentHash = async (
  client: ApolloClient<object>,
  attempt: CustodialSendAttempt,
  paymentHash: string,
): Promise<LedgerLookup> => {
  const { data } = await client.query<
    SendAttemptByPaymentHashQuery,
    SendAttemptByPaymentHashQueryVariables
  >({
    query: SendAttemptByPaymentHashDocument,
    variables: { walletId: attempt.sendingWalletId, paymentHash },
    fetchPolicy: "no-cache",
  })
  const transactions = data?.me?.defaultAccount?.walletById?.transactionsByPaymentHash
  if (!transactions) return UNREADABLE
  return foundAmong(attempt, transactions)
}

const lookByAddress = (
  client: ApolloClient<object>,
  attempt: CustodialSendAttempt,
  address: string,
): Promise<LedgerLookup> =>
  readSince(
    attempt,
    async (after) => {
      const { data } = await client.query<
        SendAttemptsToAddressQuery,
        SendAttemptsToAddressQueryVariables
      >({
        query: SendAttemptsToAddressDocument,
        variables: {
          walletId: attempt.sendingWalletId,
          address,
          first: LOOKUP_PAGE_SIZE,
          after,
        },
        fetchPolicy: "no-cache",
      })
      return pageOf(data?.me?.defaultAccount?.walletById?.transactionsByAddress)
    },
    isMadeSince(attempt),
  )

const lookByUser = (
  client: ApolloClient<object>,
  attempt: CustodialSendAttempt,
  user: { recipientWalletId: string; username: string },
): Promise<LedgerLookup> => {
  const isNew = isMadeSince(attempt)
  const isToRecipient = isToUser(user)
  return readSince(
    attempt,
    async (after) => {
      const { data } = await client.query<
        SendAttemptsFromWalletQuery,
        SendAttemptsFromWalletQueryVariables
      >({
        query: SendAttemptsFromWalletDocument,
        variables: {
          walletIds: [attempt.sendingWalletId],
          first: LOOKUP_PAGE_SIZE,
          after,
        },
        fetchPolicy: "no-cache",
      })
      return pageOf(data?.me?.defaultAccount?.transactions)
    },
    (tx) => isNew(tx) && isToRecipient(tx),
  )
}

const lookFor = (
  client: ApolloClient<object>,
  attempt: CustodialSendAttempt,
  finder: AttemptFinder,
): Promise<LedgerLookup> => {
  switch (finder.kind) {
    case "paymentHash":
      return lookByPaymentHash(client, attempt, finder.paymentHash)
    case "address":
      return lookByAddress(client, attempt, finder.address)
    case "user":
      return lookByUser(client, attempt, finder)
  }
}

/**
 * Looks for an attempt's payment in the history of the wallet it left from, never a
 * cached copy. A request that fails is no answer, so the history reads as not readable.
 */
export const lookUpSendAttempt = (
  client: ApolloClient<object>,
  attempt: CustodialSendAttempt,
): Promise<LedgerLookup> =>
  lookFor(client, attempt, attempt.finder).catch(() => UNREADABLE)
