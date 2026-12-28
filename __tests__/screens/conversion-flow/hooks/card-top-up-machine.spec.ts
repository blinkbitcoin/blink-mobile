import {
  CardCollateralDepositIntentStatus,
  CardCollateralLateCreditStatus,
  TxStatus,
} from "@app/graphql/generated"
import {
  CARD_TOP_UP_RULE_OUT_MS,
  onDepositCreated,
  onDepositStatus,
  onDepositUnread,
  onKeptUnreadable,
  onOutcomeShown,
  onPaymentAnswer,
  onSwipe,
  onWalletRecord,
  TopUpContext,
  TopUpState,
} from "@app/screens/conversion-flow/hooks/card-top-up-machine"
import { CardTopUpAttempt } from "@app/screens/conversion-flow/hooks/card-transfer-attempt"

const NOW = Date.parse("2026-12-11T12:00:00Z")
const PAYABLE_UNTIL = "2026-12-11T13:00:00Z"
const EXPIRED_AT = "2026-12-11T11:00:00Z"
const LONG_AGO = NOW - CARD_TOP_UP_RULE_OUT_MS - 1
const JUST_NOW = NOW - 1000

const attempt = (overrides: Partial<CardTopUpAttempt> = {}): CardTopUpAttempt => ({
  intentId: "intent-0",
  destination: "lnbc-kept",
  amountSats: 21420,
  expiresAt: PAYABLE_UNTIL,
  walletId: "btc-wallet",
  sentAtMs: LONG_AGO,
  ...overrides,
})
const paid = (overrides: Partial<CardTopUpAttempt> = {}) =>
  attempt({ paidAs: "done", isOutcomeShown: true, ...overrides })

const state = (
  current: CardTopUpAttempt | null,
  withSupport: CardTopUpAttempt | null = null,
): TopUpState => ({ current, withSupport })

const ctx = (overrides: Partial<TopUpContext> = {}): TopUpContext => ({
  request: { walletId: "btc-wallet", amountSats: 21420 },
  nowMs: NOW,
  ...overrides,
})
const anotherAmount = ctx({ request: { walletId: "btc-wallet", amountSats: 5000 } })
const goAheadFor = (intentId: string) =>
  ctx({ acknowledgement: { kind: "failedDeposit", intentId } })

const { Consumed, Processing, Failed, Pending, Expired } =
  CardCollateralDepositIntentStatus
const Late = CardCollateralLateCreditStatus
const beforeMove = (
  status: CardCollateralDepositIntentStatus | undefined,
  lateCredits: CardCollateralLateCreditStatus[] = [],
) => ({ status, lateCredits, isAfterPayment: false })
const afterPayment = (
  status: CardCollateralDepositIntentStatus | undefined,
  lateCredits: CardCollateralLateCreditStatus[] = [],
) => ({ status, lateCredits, isAfterPayment: true })
const askedAbout = (intentId: string, pendingAmountSats = 21420) => ({
  kind: "ask",
  acknowledgement: { kind: "failedDeposit", intentId },
  pendingAmountSats,
})

describe("card top-up machine", () => {
  describe("onSwipe", () => {
    it("starts a new deposit with nothing kept", () => {
      expect(onSwipe(state(null), ctx())).toEqual({
        state: state(null),
        step: { kind: "create" },
      })
    })

    it("pays the kept invoice again on a retry of the same move, kept with the time it goes out", () => {
      const resent = attempt({ sentAtMs: NOW })
      expect(onSwipe(state(attempt()), ctx())).toEqual({
        state: state(resent),
        step: { kind: "pay", attempt: resent, isResent: true },
      })
    })

    it("asks blink-card about the kept deposit before another amount", () => {
      expect(onSwipe(state(attempt()), anotherAmount).step).toEqual({
        kind: "readDeposit",
        attempt: attempt(),
        isAfterPayment: false,
      })
    })

    it("asks blink-card about the kept deposit before the same move from another wallet", () => {
      const fromDollar = ctx({ request: { walletId: "usd-wallet", amountSats: 21420 } })
      expect(onSwipe(state(attempt()), fromDollar).step.kind).toBe("readDeposit")
    })

    it("asks blink-card about a kept deposit whose invoice can't be paid anymore", () => {
      const expired = attempt({ expiresAt: EXPIRED_AT })
      expect(onSwipe(state(expired), ctx()).step.kind).toBe("readDeposit")
    })

    const unseenOutcomes = [
      paid({ isOutcomeShown: false }),
      paid({ paidAs: "onItsWay", isOutcomeShown: false }),
    ]
    unseenOutcomes.forEach((unseen) =>
      it(`asks blink-card about a paid deposit whose ${unseen.paidAs} outcome wasn't seen before telling it`, () => {
        expect(onSwipe(state(unseen), ctx())).toEqual({
          state: state(unseen),
          step: { kind: "readDeposit", attempt: unseen, isAfterPayment: false },
        })
      }),
    )

    it("asks blink-card about a paid deposit the member saw before anything more moves", () => {
      expect(onSwipe(state(paid()), ctx()).step).toEqual({
        kind: "readDeposit",
        attempt: paid(),
        isAfterPayment: false,
      })
    })

    it("asks the member before a new deposit while one is with support", () => {
      const failed = attempt({ amountSats: 5000 })
      expect(onSwipe(state(null, failed), ctx())).toEqual({
        state: state(null, failed),
        step: {
          kind: "ask",
          acknowledgement: { kind: "failedDeposit", intentId: "intent-0" },
          pendingAmountSats: 5000,
        },
      })
    })

    it("starts a new deposit on the member's go-ahead for the one with support", () => {
      const failed = attempt()
      expect(onSwipe(state(null, failed), goAheadFor("intent-0")).step).toEqual({
        kind: "create",
      })
    })

    it("asks again when the go-ahead was for another deposit", () => {
      expect(onSwipe(state(null, attempt()), goAheadFor("intent-9")).step.kind).toBe(
        "ask",
      )
    })
  })

  describe("onKeptUnreadable", () => {
    it("asks the member before a move replaces what can't be read", () => {
      expect(onKeptUnreadable(state(null), ctx())).toEqual({
        state: state(null),
        step: { kind: "ask", acknowledgement: { kind: "unreadable" } },
      })
    })

    it("goes on as the swipe on the member's go-ahead", () => {
      const goAhead = ctx({ acknowledgement: { kind: "unreadable" } })
      expect(onKeptUnreadable(state(null), goAhead).step).toEqual({ kind: "create" })
    })
  })

  describe("onDepositStatus, read before a move", () => {
    it("forgets a deposit never known paid that blink-card credited, and tells it went through", () => {
      expect(onDepositStatus(state(attempt()), beforeMove(Consumed), ctx())).toEqual({
        state: state(null),
        step: { kind: "tell", message: { kind: "arrived" } },
      })
    })

    it("forgets a paid deposit blink-card credited, and goes on with the move", () => {
      expect(onDepositStatus(state(paid()), beforeMove(Consumed), ctx())).toEqual({
        state: state(null),
        step: { kind: "create" },
      })
    })

    it("tells a paid deposit the member never saw went through once blink-card credited it", () => {
      const unseen = paid({ paidAs: "onItsWay", isOutcomeShown: false })
      expect(onDepositStatus(state(unseen), beforeMove(Consumed), ctx())).toEqual({
        state: state(null),
        step: { kind: "tell", message: { kind: "arrived" } },
      })
    })

    it("keeps a deposit blink-card is crediting, and the member tries again later", () => {
      expect(onDepositStatus(state(attempt()), beforeMove(Processing), ctx())).toEqual({
        state: state(attempt()),
        step: { kind: "tell", message: { kind: "pending" } },
      })
    })

    it("keeps an unseen paid deposit blink-card is crediting unseen, telling it's still being confirmed", () => {
      const unseen = paid({ isOutcomeShown: false })
      expect(onDepositStatus(state(unseen), beforeMove(Processing), ctx())).toEqual({
        state: state(unseen),
        step: { kind: "tell", message: { kind: "pending" } },
      })
    })

    /** The member left while the wallet paid, and blink-card then couldn't credit it. */
    it("asks the member about an unseen paid deposit blink-card couldn't credit, never telling it arrived", () => {
      const unseen = paid({ isOutcomeShown: false })
      expect(onDepositStatus(state(unseen), beforeMove(Failed), ctx())).toEqual({
        state: state(null, unseen),
        step: askedAbout("intent-0"),
      })
    })

    it("lets the one with support go once the deposit sent on its go-ahead reads paid", () => {
      const failed = attempt({ intentId: "intent-f" })
      const sent = attempt({ intentId: "intent-1" })
      expect(
        onDepositStatus(state(sent, failed), beforeMove(Processing), ctx()).state,
      ).toEqual(state(sent))
      expect(onDepositStatus(state(sent, failed), beforeMove(Consumed), ctx())).toEqual({
        state: state(null),
        step: { kind: "tell", message: { kind: "arrived" } },
      })
    })

    it("keeps one it couldn't credit with support, and asks the member", () => {
      expect(onDepositStatus(state(paid()), beforeMove(Failed), ctx())).toEqual({
        state: state(null, paid()),
        step: {
          kind: "ask",
          acknowledgement: { kind: "failedDeposit", intentId: "intent-0" },
          pendingAmountSats: 21420,
        },
      })
    })

    it("starts a new deposit for a failed one on the member's go-ahead for it", () => {
      expect(
        onDepositStatus(state(attempt()), beforeMove(Failed), goAheadFor("intent-0")),
      ).toEqual({ state: state(null, attempt()), step: { kind: "create" } })
    })

    it("keeps a paid deposit still waiting for its payment, and the member tries again later", () => {
      expect(onDepositStatus(state(paid()), beforeMove(Pending), ctx()).step).toEqual({
        kind: "tell",
        message: { kind: "pending" },
      })
    })

    it("keeps an unseen paid deposit still waiting for its payment unseen, telling it's still being confirmed", () => {
      const unseen = paid({ isOutcomeShown: false })
      expect(onDepositStatus(state(unseen), beforeMove(Pending), ctx())).toEqual({
        state: state(unseen),
        step: { kind: "tell", message: { kind: "pending" } },
      })
    })

    it("asks the wallet about a paid deposit that expired with no payment credited after", () => {
      expect(onDepositStatus(state(paid()), beforeMove(Expired), ctx())).toEqual({
        state: state(paid()),
        step: { kind: "readWallet", attempt: paid() },
      })
    })

    it("asks the member about a paid deposit blink-card doesn't have", () => {
      expect(onDepositStatus(state(paid()), beforeMove(undefined), ctx())).toEqual({
        state: state(null, paid()),
        step: askedAbout("intent-0"),
      })
    })

    it("starts a new deposit for a paid one blink-card doesn't have on the member's go-ahead for it", () => {
      expect(
        onDepositStatus(state(paid()), beforeMove(undefined), goAheadFor("intent-0"))
          .step,
      ).toEqual({ kind: "create" })
    })

    const waitingOrUnknown = [Pending, Expired, undefined]
    waitingOrUnknown.forEach((status) =>
      it(`asks the wallet about an unpaid deposit that reads ${status ?? "unknown"}`, () => {
        expect(onDepositStatus(state(attempt()), beforeMove(status), ctx())).toEqual({
          state: state(attempt()),
          step: { kind: "readWallet", attempt: attempt() },
        })
      }),
    )
  })

  describe("onDepositStatus for a deposit that stopped waiting, by the payments after it", () => {
    it("keeps a paid deposit whose late payment is being credited, and the member tries again later", () => {
      const unseen = paid({ isOutcomeShown: false })
      expect(
        onDepositStatus(state(unseen), beforeMove(Expired, [Late.Crediting]), ctx()),
      ).toEqual({
        state: state(unseen),
        step: { kind: "tell", message: { kind: "pending" } },
      })
    })

    it("keeps one whose late payment blink-card couldn't credit with support, and asks the member", () => {
      expect(
        onDepositStatus(state(paid()), beforeMove(Expired, [Late.Failed]), ctx()),
      ).toEqual({ state: state(null, paid()), step: askedAbout("intent-0") })
    })

    it("reads a failed late payment over one being credited", () => {
      const lateCredits = [Late.Crediting, Late.Failed]
      expect(
        onDepositStatus(state(paid()), beforeMove(Expired, lateCredits), ctx()).step,
      ).toEqual(askedAbout("intent-0"))
    })

    it("goes on with the move once the late payment of a paid deposit the member saw is credited", () => {
      expect(
        onDepositStatus(state(paid()), beforeMove(Expired, [Late.Credited]), ctx()),
      ).toEqual({ state: state(null), step: { kind: "create" } })
    })

    it("tells a deposit never known paid went through once its late payment is credited", () => {
      expect(
        onDepositStatus(state(attempt()), beforeMove(Expired, [Late.Credited]), ctx()),
      ).toEqual({
        state: state(null),
        step: { kind: "tell", message: { kind: "arrived" } },
      })
    })

    it("asks the member about a paid deposit whose late payment reads what this build doesn't know", () => {
      const unknown = "REFUNDED" as CardCollateralLateCreditStatus
      expect(
        onDepositStatus(state(paid()), beforeMove(Expired, [unknown]), ctx()).step,
      ).toEqual(askedAbout("intent-0"))
    })

    it("ends an already paid invoice as done once its late payment is credited", () => {
      expect(
        onDepositStatus(state(attempt()), afterPayment(Expired, [Late.Credited]), ctx())
          .step,
      ).toEqual({ kind: "succeed", outcome: "done" })
    })

    it("asks the member about an already paid invoice whose late payment couldn't be credited", () => {
      expect(
        onDepositStatus(state(attempt()), afterPayment(Expired, [Late.Failed]), ctx())
          .step.kind,
      ).toBe("ask")
    })
  })

  describe("onDepositStatus, read right after a payment or an invoice already paid", () => {
    it("ends the move as done when blink-card credited it, kept as paid and not seen", () => {
      expect(onDepositStatus(state(attempt()), afterPayment(Consumed), ctx())).toEqual({
        state: state(attempt({ paidAs: "done", isOutcomeShown: false })),
        step: { kind: "succeed", outcome: "done" },
      })
    })

    const notYetCredited = [Processing, Pending, Expired, undefined]
    notYetCredited.forEach((status) =>
      it(`ends the move on its way when it reads ${status ?? "unknown"}`, () => {
        expect(onDepositStatus(state(attempt()), afterPayment(status), ctx())).toEqual({
          state: state(attempt({ paidAs: "onItsWay", isOutcomeShown: false })),
          step: { kind: "succeed", outcome: "onItsWay" },
        })
      }),
    )

    it("asks the member when blink-card couldn't credit it", () => {
      expect(
        onDepositStatus(state(attempt()), afterPayment(Failed), ctx()).step.kind,
      ).toBe("ask")
    })
  })

  describe("onWalletRecord", () => {
    it("keeps a deposit the wallet paid moments ago as paid and unseen, still being confirmed", () => {
      const recent = attempt({ sentAtMs: JUST_NOW })
      expect(onWalletRecord(state(recent), TxStatus.Success, ctx())).toEqual({
        state: state(
          paid({ sentAtMs: JUST_NOW, paidAs: "onItsWay", isOutcomeShown: false }),
        ),
        step: { kind: "tell", message: { kind: "pending" } },
      })
    })

    it("keeps how a paid deposit was paid when the wallet's record shows it settled", () => {
      const onItsWay = paid({ paidAs: "onItsWay", sentAtMs: JUST_NOW })
      expect(onWalletRecord(state(onItsWay), TxStatus.Success, ctx()).state).toEqual(
        state(onItsWay),
      )
    })

    it("lets the one with support go once the wallet paid the deposit sent on its go-ahead", () => {
      const failed = attempt({ intentId: "intent-f" })
      const recent = attempt({ sentAtMs: JUST_NOW })
      expect(
        onWalletRecord(state(recent, failed), TxStatus.Success, ctx()).state,
      ).toEqual(
        state(paid({ sentAtMs: JUST_NOW, paidAs: "onItsWay", isOutcomeShown: false })),
      )
    })

    it("keeps a deposit the wallet paid long ago that blink-card has no credit for with support, and asks the member", () => {
      expect(onWalletRecord(state(paid()), TxStatus.Success, ctx())).toEqual({
        state: state(null, paid()),
        step: askedAbout("intent-0"),
      })
    })

    it("keeps a deposit never known paid that the wallet paid long ago with support, and asks the member", () => {
      expect(onWalletRecord(state(attempt()), TxStatus.Success, ctx())).toEqual({
        state: state(null, attempt()),
        step: askedAbout("intent-0"),
      })
    })

    it("starts a new deposit past one the wallet paid long ago on the member's go-ahead for it", () => {
      expect(
        onWalletRecord(state(paid()), TxStatus.Success, goAheadFor("intent-0")).step,
      ).toEqual({ kind: "create" })
    })

    it("keeps one whose payment is on its way, and the member tries again later", () => {
      expect(onWalletRecord(state(attempt()), TxStatus.Pending, ctx())).toEqual({
        state: state(attempt()),
        step: { kind: "tell", message: { kind: "pending" } },
      })
    })

    it("keeps one sent too recently to rule out, and the member tries again later", () => {
      const recent = attempt({ sentAtMs: JUST_NOW })
      expect(onWalletRecord(state(recent), undefined, ctx()).step).toEqual({
        kind: "tell",
        message: { kind: "pending" },
      })
    })

    it("reads a send time ahead of the phone's clock as recent", () => {
      const ahead = attempt({ sentAtMs: NOW + 1000 })
      expect(onWalletRecord(state(ahead), undefined, ctx()).step.kind).toBe("tell")
    })

    it("forgets one nothing left the wallet for, and goes on with the move", () => {
      expect(onWalletRecord(state(attempt()), undefined, ctx())).toEqual({
        state: state(null),
        step: { kind: "create" },
      })
    })

    it("asks about the one with support once the kept one is ruled out", () => {
      const failed = attempt({ intentId: "intent-f", amountSats: 5000 })
      expect(onWalletRecord(state(attempt(), failed), undefined, ctx()).step).toEqual({
        kind: "ask",
        acknowledgement: { kind: "failedDeposit", intentId: "intent-f" },
        pendingAmountSats: 5000,
      })
    })
  })

  describe("onDepositCreated", () => {
    it("keeps the new deposit as the current one before paying it", () => {
      const created = attempt({ intentId: "intent-1", sentAtMs: NOW })
      const failed = attempt({ intentId: "intent-f" })
      expect(onDepositCreated(state(null, failed), created)).toEqual({
        state: state(created, failed),
        step: { kind: "pay", attempt: created, isResent: false },
      })
    })
  })

  describe("onPaymentAnswer", () => {
    it("keeps a deposit the wallet paid as paid and on its way, and asks blink-card whether it credited it", () => {
      const paidOnItsWay = attempt({ paidAs: "onItsWay", isOutcomeShown: false })
      expect(
        onPaymentAnswer(state(attempt()), { kind: "paid", outcome: "done" }, false),
      ).toEqual({
        state: state(paidOnItsWay),
        step: { kind: "readDeposit", attempt: paidOnItsWay, isAfterPayment: true },
      })
    })

    it("ends a payment still on its way in the wallet as on its way, without asking blink-card", () => {
      expect(
        onPaymentAnswer(state(attempt()), { kind: "paid", outcome: "onItsWay" }, false),
      ).toEqual({
        state: state(attempt({ paidAs: "onItsWay", isOutcomeShown: false })),
        step: { kind: "succeed", outcome: "onItsWay" },
      })
    })

    it("lets the one with support go once the deposit sent on its go-ahead is paid", () => {
      const failed = attempt({ intentId: "intent-f" })
      const sent = attempt({ intentId: "intent-1" })
      expect(
        onPaymentAnswer(state(sent, failed), { kind: "paid", outcome: "onItsWay" }, false)
          .state,
      ).toEqual(
        state(
          attempt({ intentId: "intent-1", paidAs: "onItsWay", isOutcomeShown: false }),
        ),
      )
    })

    it("asks blink-card about an invoice that came back already paid", () => {
      expect(onPaymentAnswer(state(attempt()), { kind: "alreadyPaid" }, true)).toEqual({
        state: state(attempt()),
        step: { kind: "readDeposit", attempt: attempt(), isAfterPayment: true },
      })
    })

    it("forgets a first send answered unpaid, keeping the one with support", () => {
      const failed = attempt({ intentId: "intent-f" })
      expect(
        onPaymentAnswer(
          state(attempt(), failed),
          { kind: "unpaid", failure: "No route" },
          false,
        ),
      ).toEqual({
        state: state(null, failed),
        step: { kind: "tell", message: { kind: "failure", text: "No route" } },
      })
    })

    it("keeps a resend answered unpaid, since the first send may still land", () => {
      expect(onPaymentAnswer(state(attempt()), { kind: "unpaid" }, true)).toEqual({
        state: state(attempt()),
        step: { kind: "tell", message: { kind: "error" } },
      })
    })

    it("keeps a payment without an answer, telling its failure", () => {
      expect(
        onPaymentAnswer(
          state(attempt()),
          { kind: "noAnswer", isGivenUp: false, failure: "Network request failed" },
          false,
        ),
      ).toEqual({
        state: state(attempt()),
        step: {
          kind: "tell",
          message: { kind: "failure", text: "Network request failed" },
        },
      })
    })

    it("keeps one given up at its deadline, as still being confirmed", () => {
      expect(
        onPaymentAnswer(state(attempt()), { kind: "noAnswer", isGivenUp: true }, false)
          .step,
      ).toEqual({ kind: "tell", message: { kind: "pending" } })
    })
  })

  describe("onDepositUnread", () => {
    it("ends a payment blink-card couldn't be asked about as on its way, kept as paid and not seen", () => {
      const sent = attempt({ intentId: "intent-1" })
      const failed = attempt({ intentId: "intent-f" })
      expect(onDepositUnread(state(sent, failed))).toEqual({
        state: state(
          attempt({ intentId: "intent-1", paidAs: "onItsWay", isOutcomeShown: false }),
        ),
        step: { kind: "succeed", outcome: "onItsWay" },
      })
    })
  })

  /** The member left the confirmation before the success screen, swiped again while the
   *  deposit was being credited and was told to try again in a few minutes. */
  describe("a swipe told to try again later, followed after the deposit settles", () => {
    const leftBeforeSuccess = paid({ isOutcomeShown: false })

    it("tells the deposit arrived rather than sending another one", () => {
      const reminded = onDepositStatus(
        state(leftBeforeSuccess),
        beforeMove(Processing),
        ctx(),
      )
      expect(reminded.step).toEqual({ kind: "tell", message: { kind: "pending" } })

      const retried = onSwipe(reminded.state, ctx())
      expect(retried.step).toEqual({
        kind: "readDeposit",
        attempt: leftBeforeSuccess,
        isAfterPayment: false,
      })
      expect(onDepositStatus(retried.state, beforeMove(Consumed), ctx())).toEqual({
        state: state(null),
        step: { kind: "tell", message: { kind: "arrived" } },
      })
    })

    it("tells it arrived after a reminder from the wallet's record too", () => {
      const recent = attempt({ sentAtMs: JUST_NOW })
      const reminded = onWalletRecord(state(recent), TxStatus.Success, ctx())
      expect(reminded.step).toEqual({ kind: "tell", message: { kind: "pending" } })

      const retried = onSwipe(reminded.state, ctx())
      expect(retried.step.kind).toBe("readDeposit")
      expect(onDepositStatus(retried.state, beforeMove(Consumed), ctx()).step).toEqual({
        kind: "tell",
        message: { kind: "arrived" },
      })
    })
  })

  describe("onOutcomeShown", () => {
    it("keeps that the member saw a paid deposit", () => {
      const unseen = paid({ isOutcomeShown: false })
      expect(onOutcomeShown(state(unseen), "intent-0")).toEqual(state(paid()))
    })

    it("leaves a deposit kept since, of another move, as it is", () => {
      const unseen = paid({ isOutcomeShown: false })
      expect(onOutcomeShown(state(unseen), "intent-9")).toEqual(state(unseen))
    })

    it("leaves an unpaid deposit as it is", () => {
      expect(onOutcomeShown(state(attempt()), "intent-0")).toEqual(state(attempt()))
    })

    it("leaves nothing kept as it is", () => {
      expect(onOutcomeShown(state(null), "intent-0")).toEqual(state(null))
    })
  })

  describe("with nothing current, as when what's kept changed meanwhile", () => {
    it("goes on as the swipe after a deposit read", () => {
      expect(onDepositStatus(state(null), beforeMove(Consumed), ctx()).step).toEqual({
        kind: "create",
      })
    })

    it("goes on as the swipe after a wallet read", () => {
      expect(onWalletRecord(state(null), TxStatus.Success, ctx()).step).toEqual({
        kind: "create",
      })
    })

    it("ends a paid move as paid", () => {
      expect(
        onPaymentAnswer(state(null), { kind: "paid", outcome: "done" }, false),
      ).toEqual({
        state: state(null),
        step: { kind: "succeed", outcome: "done" },
      })
      expect(onPaymentAnswer(state(null), { kind: "alreadyPaid" }, true).step).toEqual({
        kind: "succeed",
        outcome: "done",
      })
    })
  })
})
