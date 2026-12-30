import { it } from "@jest/globals"

import { CardCollateralDepositIntentStatus, WalletCurrency } from "@app/graphql/generated"
import type { CardDepositIntent } from "@app/hooks/use-card-deposit-intent"
import {
  CardDepositEvent,
  CardDepositState,
  DepositRail,
  RailState,
  arrivedOutcome,
  cardDepositReducer,
  creditedRail,
  followedIntentId,
  initialCardDepositState,
  nextRailToMint,
  payableIntent,
} from "@app/screens/receive-bitcoin-screen/payment/card-deposit-machine"
import { DisplayCurrency } from "@app/types/amounts"

const { Invoice, Address } = DepositRail
const NOW = Date.parse("2026-12-11T12:00:00Z")
const IN_AN_HOUR = new Date(NOW + 60 * 60 * 1000).toISOString()

const intent = (intentId: string, expiresAt = IN_AN_HOUR): CardDepositIntent => ({
  intentId,
  method: "LIGHTNING" as CardDepositIntent["method"],
  destination: `dest-${intentId}`,
  expiresAt,
})

const amount = (sats: number) => ({
  unitOfAccountAmount: {
    amount: sats / 10,
    currency: DisplayCurrency,
    currencyCode: "USD",
  },
  settlementAmount: {
    amount: sats,
    currency: WalletCurrency.Btc,
    currencyCode: WalletCurrency.Btc,
  },
})

const run = (state: CardDepositState, ...events: CardDepositEvent[]): CardDepositState =>
  events.reduce(cardDepositReducer, state)

const withRails = (
  rails: Partial<Record<DepositRail, RailState>>,
  overrides: Partial<CardDepositState> = {},
): CardDepositState => ({
  ...initialCardDepositState,
  amountSats: 100,
  requestedAmount: amount(100),
  ...overrides,
  rails: { ...initialCardDepositState.rails, ...rails },
})

const open = (id: string, expiresAt?: string): RailState => ({
  kind: "open",
  intent: intent(id, expiresAt),
})

/** A read sent at `sentAtMs`, or a regular look with none. */
type Read = { sentAtMs?: number; creditedSats?: number }

const status = (
  rail: DepositRail,
  intentId: string,
  { value, sentAtMs, creditedSats }: Read & { value: string },
): CardDepositEvent => ({
  type: "STATUS_READ",
  rail,
  intentId,
  status: value,
  sentAtMs,
  creditedSats,
})

describe("the card deposit machine", () => {
  describe("AMOUNT_SET", () => {
    it("queues the invoice alone while the invoice's page is shown", () => {
      const next = run(initialCardDepositState, {
        type: "AMOUNT_SET",
        amount: amount(100),
      })

      expect(next.amountSats).toBe(100)
      expect(next.requestedAmount).toEqual(amount(100))
      expect(next.rails[Invoice].kind).toBe("queued")
      expect(next.rails[Address].kind).toBe("idle")
    })

    it("queues both while the address's page is shown", () => {
      const next = run(
        initialCardDepositState,
        { type: "PAGE_SHOWN", rail: Address },
        { type: "AMOUNT_SET", amount: amount(100) },
      )

      expect(next.rails[Invoice].kind).toBe("queued")
      expect(next.rails[Address].kind).toBe("queued")
    })

    it("mints no address for an amount set after leaving the address's page", () => {
      const next = run(
        initialCardDepositState,
        { type: "PAGE_SHOWN", rail: Address },
        { type: "PAGE_SHOWN", rail: Invoice },
        { type: "AMOUNT_SET", amount: amount(100) },
        { type: "AMOUNT_SET", amount: amount(200) },
      )

      expect(next.rails[Address].kind).toBe("idle")
      expect(next.isAddressWanted).toBe(false)
    })

    it("leaves both idle for no amount", () => {
      const next = run(initialCardDepositState, { type: "AMOUNT_SET", amount: amount(0) })

      expect(next.rails[Invoice].kind).toBe("idle")
      expect(next.rails[Address].kind).toBe("idle")
    })

    it("queues a deposit already minted again for a new amount", () => {
      const next = run(withRails({ [Invoice]: open("ln-1") }), {
        type: "AMOUNT_SET",
        amount: amount(200),
      })

      expect(next.rails[Invoice].kind).toBe("queued")
    })

    it("is ignored once a payment arrived", () => {
      const arrived = withRails(
        { [Invoice]: { kind: "crediting", intent: intent("ln-1") } },
        { hasPaymentArrived: true },
      )

      expect(run(arrived, { type: "AMOUNT_SET", amount: amount(200) })).toBe(arrived)
    })
  })

  describe("PAGE_SHOWN", () => {
    it("queues the address once its page opens for an amount", () => {
      const next = run(withRails({ [Invoice]: open("ln-1") }), {
        type: "PAGE_SHOWN",
        rail: Address,
      })

      expect(next.visibleRail).toBe(Address)
      expect(next.rails[Address].kind).toBe("queued")
    })

    it("only notes the page before an amount is set", () => {
      const next = run(initialCardDepositState, { type: "PAGE_SHOWN", rail: Address })

      expect(next.isAddressWanted).toBe(true)
      expect(next.rails[Address].kind).toBe("idle")
    })

    it("keeps an address already minted when its page opens again", () => {
      const state = withRails({ [Address]: open("oc-1") }, { isAddressWanted: true })

      const next = run(state, { type: "PAGE_SHOWN", rail: Address })

      expect(next.rails[Address]).toEqual(open("oc-1"))
    })

    it("mints no address once a payment arrived", () => {
      const arrived = withRails(
        { [Invoice]: { kind: "crediting", intent: intent("ln-1") } },
        { hasPaymentArrived: true },
      )

      const next = run(arrived, { type: "PAGE_SHOWN", rail: Address })

      expect(next.rails[Address].kind).toBe("idle")
    })
  })

  describe("MINT_STARTED and MINT_ANSWERED", () => {
    const minting = (mintId = 1) => withRails({ [Invoice]: { kind: "minting", mintId } })

    it("starts only a queued rail", () => {
      const queued = withRails({ [Invoice]: { kind: "queued" } })

      expect(
        run(queued, { type: "MINT_STARTED", rail: Invoice, mintId: 3 }).rails[Invoice],
      ).toEqual({ kind: "minting", mintId: 3 })
      expect(run(minting(), { type: "MINT_STARTED", rail: Invoice, mintId: 4 })).toEqual(
        minting(),
      )
    })

    it("opens the deposit blink-card minted", () => {
      const next = run(minting(), {
        type: "MINT_ANSWERED",
        answeredAtMs: NOW,
        rail: Invoice,
        mintId: 1,
        intent: intent("ln-1"),
      })

      expect(next.rails[Invoice]).toEqual(open("ln-1"))
    })

    it("waits the time blink-card names, at least a second, and 30 s when it names none", () => {
      const waitFor = (retryAfterSeconds?: number) =>
        run(minting(), {
          type: "MINT_ANSWERED",
          answeredAtMs: NOW,
          rail: Invoice,
          mintId: 1,
          error: { code: "RATE_LIMIT_EXCEEDED", message: "Wait", retryAfterSeconds },
        })

      expect(waitFor(12).mintCooldownUntilMs).toBe(NOW + 12_000)
      expect(waitFor(0).mintCooldownUntilMs).toBe(NOW + 1_000)
      expect(waitFor(undefined).mintCooldownUntilMs).toBe(NOW + 30_000)
      expect(waitFor(12).rails[Invoice]).toEqual({ kind: "queued" })
      expect(nextRailToMint(waitFor(12))).toBeUndefined()
    })

    it("keeps any other refusal", () => {
      const error = { code: "UNEXPECTED", message: "Refused" }

      const next = run(minting(), {
        type: "MINT_ANSWERED",
        answeredAtMs: NOW,
        rail: Invoice,
        mintId: 1,
        error,
      })

      expect(next.rails[Invoice]).toEqual({ kind: "refused", error })
    })

    it("drops the answer of an earlier mint", () => {
      const next = run(minting(2), {
        type: "MINT_ANSWERED",
        answeredAtMs: NOW,
        rail: Invoice,
        mintId: 1,
        intent: intent("ln-old"),
      })

      expect(next).toEqual(minting(2))
    })

    /** The first mint still takes the account's turn to mint, so a second one would
     *  be refused, or leave two deposits waiting. */
    it("mints the new amount only once the mint for the earlier one answers", () => {
      const started = run(
        withRails({ [Invoice]: { kind: "queued" } }),
        { type: "MINT_STARTED", rail: Invoice, mintId: 1 },
        { type: "AMOUNT_SET", amount: amount(200) },
      )

      expect(started.rails[Invoice]).toEqual({ kind: "queued" })
      expect(nextRailToMint(started)).toBeUndefined()
      expect(run(started, { type: "MINT_STARTED", rail: Invoice, mintId: 2 })).toEqual(
        started,
      )

      const answered = run(started, {
        type: "MINT_ANSWERED",
        answeredAtMs: NOW,
        rail: Invoice,
        mintId: 1,
        intent: intent("ln-old"),
      })

      expect(answered.rails[Invoice]).toEqual({ kind: "queued" })
      expect(nextRailToMint(answered)).toBe(Invoice)
      expect(
        run(answered, { type: "MINT_STARTED", rail: Invoice, mintId: 2 }).rails[Invoice],
      ).toEqual({ kind: "minting", mintId: 2 })
    })

    describe("while another rail's mint is in flight", () => {
      const invoiceMinting = () =>
        run(withRails({ [Invoice]: { kind: "queued" } }), {
          type: "MINT_STARTED",
          rail: Invoice,
          mintId: 1,
        })
      const invoiceAnswered = {
        type: "MINT_ANSWERED",
        answeredAtMs: NOW,
        rail: Invoice,
        mintId: 1,
        intent: intent("ln-1"),
      } as const

      it("queues the address its page opens, and mints it once the invoice answers", () => {
        const opened = run(invoiceMinting(), { type: "PAGE_SHOWN", rail: Address })

        expect(opened.rails[Address]).toEqual({ kind: "queued" })
        expect(nextRailToMint(opened)).toBeUndefined()
        expect(nextRailToMint(run(opened, invoiceAnswered))).toBe(Address)
      })

      it("queues a rail asked to mint again without minting it yet", () => {
        const refused: RailState = {
          kind: "refused",
          error: { code: "UNEXPECTED", message: "Refused" },
        }
        const askedAgain = run(
          withRails(
            { [Invoice]: { kind: "queued" }, [Address]: refused },
            { isAddressWanted: true },
          ),
          { type: "MINT_STARTED", rail: Invoice, mintId: 1 },
          { type: "MINT_AGAIN", rail: Address },
        )

        expect(askedAgain.rails[Address]).toEqual({ kind: "queued" })
        expect(nextRailToMint(askedAgain)).toBeUndefined()
      })

      it("mints nothing more once a payment arrives, and gives the turn back on the answer", () => {
        const crediting = run(
          withRails(
            { [Invoice]: open("ln-1"), [Address]: { kind: "queued" } },
            { isAddressWanted: true },
          ),
          { type: "MINT_STARTED", rail: Address, mintId: 2 },
          status(Invoice, "ln-1", {
            value: CardCollateralDepositIntentStatus.Processing,
          }),
        )

        expect(crediting.rails[Address]).toEqual({ kind: "idle" })
        expect(crediting.mintInFlightId).toBe(2)

        const answered = run(crediting, {
          type: "MINT_ANSWERED",
          answeredAtMs: NOW,
          rail: Address,
          mintId: 2,
          intent: intent("oc-1"),
        })

        expect(answered.mintInFlightId).toBeUndefined()
        expect(answered.rails[Address]).toEqual({ kind: "idle" })
        expect(nextRailToMint(answered)).toBeUndefined()
      })
    })

    it("gives the turn back when the mint in flight is refused", () => {
      const refused = run(
        withRails({ [Invoice]: { kind: "queued" } }),
        { type: "MINT_STARTED", rail: Invoice, mintId: 1 },
        {
          type: "MINT_ANSWERED",
          answeredAtMs: NOW,
          rail: Invoice,
          mintId: 1,
          error: { code: "UNEXPECTED", message: "Refused" },
        },
      )

      expect(refused.mintInFlightId).toBeUndefined()
    })

    it("drops a deposit minted after a payment arrived", () => {
      const state = withRails(
        {
          [Invoice]: { kind: "crediting", intent: intent("ln-1") },
          [Address]: { kind: "minting", mintId: 5 },
        },
        { hasPaymentArrived: true },
      )

      const next = run(state, {
        type: "MINT_ANSWERED",
        answeredAtMs: NOW,
        rail: Address,
        mintId: 5,
        intent: intent("oc-1"),
      })

      expect(next.rails[Address].kind).toBe("idle")
    })
  })

  /** blink-card asks the whole account to wait between two deposits. */
  describe("the account's wait after RATE_LIMIT_EXCEEDED", () => {
    const rateLimited = (mintId = 1, retryAfterSeconds = 20): CardDepositEvent => ({
      type: "MINT_ANSWERED",
      answeredAtMs: NOW,
      rail: Invoice,
      mintId,
      error: { code: "RATE_LIMIT_EXCEEDED", message: "Wait", retryAfterSeconds },
    })
    const waiting = () =>
      run(
        withRails({ [Invoice]: { kind: "queued" } }),
        { type: "MINT_STARTED", rail: Invoice, mintId: 1 },
        rateLimited(),
      )
    const UNTIL = NOW + 20_000

    it("mints nothing on an amount edit before it's over, and keeps the wait", () => {
      const edited = run(waiting(), { type: "AMOUNT_SET", amount: amount(200) })

      expect(edited.mintCooldownUntilMs).toBe(UNTIL)
      expect(edited.rails[Invoice]).toEqual({ kind: "queued" })
      expect(nextRailToMint(edited)).toBeUndefined()
    })

    it("mints nothing for the address page opened before it's over", () => {
      const opened = run(waiting(), { type: "PAGE_SHOWN", rail: Address })

      expect(opened.rails[Address]).toEqual({ kind: "queued" })
      expect(nextRailToMint(opened)).toBeUndefined()
    })

    it("mints the page the member sees first once it's over", () => {
      const opened = run(
        waiting(),
        { type: "PAGE_SHOWN", rail: Address },
        { type: "COOLDOWN_ENDED", untilMs: UNTIL },
      )

      expect(opened.mintCooldownUntilMs).toBeUndefined()
      expect(nextRailToMint(opened)).toBe(Address)
      expect(nextRailToMint(run(opened, { type: "PAGE_SHOWN", rail: Invoice }))).toBe(
        Invoice,
      )
    })

    it("is kept by the end of an earlier, shorter wait", () => {
      const longer = run(
        waiting(),
        { type: "MINT_STARTED", rail: Invoice, mintId: 2 },
        { type: "COOLDOWN_ENDED", untilMs: NOW + 5_000 },
      )

      expect(longer.mintCooldownUntilMs).toBe(UNTIL)
    })

    it("is never shortened by a later answer naming less", () => {
      const state = run(waiting(), rateLimited(9, 1))

      expect(state.mintCooldownUntilMs).toBe(UNTIL)
    })

    it("holds from the answer of a mint for an amount changed since too", () => {
      const started = run(
        withRails({ [Invoice]: { kind: "queued" } }),
        { type: "MINT_STARTED", rail: Invoice, mintId: 1 },
        { type: "AMOUNT_SET", amount: amount(200) },
        rateLimited(1),
      )

      expect(started.mintCooldownUntilMs).toBe(UNTIL)
      expect(started.rails[Invoice]).toEqual({ kind: "queued" })
      expect(nextRailToMint(started)).toBeUndefined()
    })

    it("leaves a rail no longer wanted idle", () => {
      const cleared = run(
        withRails({ [Invoice]: { kind: "queued" } }, { amountSats: 0 }),
        { type: "MINT_STARTED", rail: Invoice, mintId: 1 },
        rateLimited(),
      )

      expect(cleared.rails[Invoice]).toEqual({ kind: "idle" })
    })
  })

  describe("STATUS_READ", () => {
    it("keeps an open deposit open while it waits", () => {
      const state = withRails({ [Invoice]: open("ln-1") })

      expect(
        run(state, status(Invoice, "ln-1", { value: "PENDING" })).rails[Invoice],
      ).toEqual(open("ln-1"))
    })

    it.each([
      ["PROCESSING", "crediting"],
      ["CONSUMED", "credited"],
      ["FAILED", "creditFailed"],
      ["SOMETHING_NEW", "creditFailed"],
    ])("reads %s as a payment that arrived (%s), closing both rails", (value, kind) => {
      const state = withRails({
        [Invoice]: open("ln-1"),
        [Address]: { kind: "queued" },
      })

      const next = run(state, status(Invoice, "ln-1", { value }))

      expect(next.rails[Invoice].kind).toBe(kind)
      expect(next.hasPaymentArrived).toBe(true)
      expect(next.rails[Address].kind).toBe("idle")
    })

    it("reads EXPIRED as an expiry blink-card confirmed", () => {
      const state = withRails({ [Address]: open("oc-1") })

      expect(
        run(state, status(Address, "oc-1", { value: "EXPIRED" })).rails[Address],
      ).toEqual({
        kind: "expired",
        intent: intent("oc-1"),
        isConfirmed: true,
      })
    })

    it("never moves a payment back to waiting", () => {
      const crediting = withRails(
        { [Invoice]: { kind: "crediting", intent: intent("ln-1") } },
        { hasPaymentArrived: true },
      )

      expect(
        run(crediting, status(Invoice, "ln-1", { value: "PENDING" })).rails[Invoice].kind,
      ).toBe("crediting")
    })

    it("reads an expiry after crediting as a credit that failed", () => {
      const crediting = withRails(
        { [Address]: { kind: "crediting", intent: intent("oc-1") } },
        { hasPaymentArrived: true },
      )

      expect(
        run(crediting, status(Address, "oc-1", { value: "EXPIRED" })).rails[Address].kind,
      ).toBe("creditFailed")
    })

    it("keeps a credited deposit credited, whatever comes after", () => {
      const credited = withRails(
        { [Invoice]: { kind: "credited", intent: intent("ln-1"), creditedSats: 100 } },
        { hasPaymentArrived: true },
      )

      for (const value of ["FAILED", "EXPIRED", "PROCESSING", "SOMETHING_NEW"]) {
        expect(
          run(credited, status(Invoice, "ln-1", { value })).rails[Invoice].kind,
        ).toBe("credited")
      }
    })

    it("keeps the sats blink-card credited", () => {
      const state = withRails({ [Invoice]: open("ln-1") })

      const next = run(
        state,
        status(Invoice, "ln-1", { value: "CONSUMED", creditedSats: 99 }),
      )

      expect(creditedRail(next)?.creditedSats).toBe(99)
    })

    it("confirms a counted-down expiry only with a read at or after its end", () => {
      const expiresAt = new Date(NOW).toISOString()
      const expired = withRails({
        [Invoice]: {
          kind: "expired",
          intent: intent("ln-1", expiresAt),
          isConfirmed: false,
        },
      })

      const early = run(
        expired,
        status(Invoice, "ln-1", { value: "PENDING", sentAtMs: NOW - 1 }),
      )
      const atEnd = run(
        expired,
        status(Invoice, "ln-1", { value: "PENDING", sentAtMs: NOW }),
      )
      const regularLook = run(expired, status(Invoice, "ln-1", { value: "PENDING" }))

      expect(early.rails[Invoice]).toMatchObject({ kind: "expired", isConfirmed: false })
      expect(atEnd.rails[Invoice]).toMatchObject({ kind: "expired", isConfirmed: true })
      expect(regularLook.rails[Invoice]).toMatchObject({
        kind: "expired",
        isConfirmed: false,
      })
    })

    it("shows a payment that landed just as the invoice ran out", () => {
      const expired = withRails({
        [Invoice]: { kind: "expired", intent: intent("ln-1"), isConfirmed: false },
      })

      expect(
        run(expired, status(Invoice, "ln-1", { value: "CONSUMED" })).rails[Invoice].kind,
      ).toBe("credited")
    })

    it("ignores a read about another deposit, or a rail holding none", () => {
      const state = withRails({ [Invoice]: open("ln-2") })

      expect(run(state, status(Invoice, "ln-1", { value: "CONSUMED" }))).toBe(state)
      expect(run(state, status(Address, "oc-1", { value: "CONSUMED" }))).toBe(state)
    })
  })

  describe("COUNTDOWN_ENDED", () => {
    it("expires the open invoice, waiting for blink-card's read", () => {
      const state = withRails({ [Invoice]: open("ln-1") })

      expect(
        run(state, { type: "COUNTDOWN_ENDED", rail: Invoice, intentId: "ln-1" }).rails[
          Invoice
        ],
      ).toEqual({ kind: "expired", intent: intent("ln-1"), isConfirmed: false })
    })

    it("ignores another deposit's countdown", () => {
      const state = withRails({ [Invoice]: open("ln-2") })

      expect(
        run(state, { type: "COUNTDOWN_ENDED", rail: Invoice, intentId: "ln-1" }),
      ).toBe(state)
    })
  })

  describe("MINT_AGAIN", () => {
    it.each<[string, RailState]>([
      ["a confirmed expiry", { kind: "expired", intent: intent("x"), isConfirmed: true }],
      [
        "a refused mint",
        { kind: "refused", error: { code: "UNEXPECTED", message: "x" } },
      ],
    ])("queues %s again for the same amount", (_, rail) => {
      const state = withRails({ [Address]: rail }, { isAddressWanted: true })

      expect(run(state, { type: "MINT_AGAIN", rail: Address }).rails[Address].kind).toBe(
        "queued",
      )
    })

    it.each<[string, RailState, Partial<CardDepositState>]>([
      [
        "an expiry blink-card hasn't confirmed",
        { kind: "expired", intent: intent("x"), isConfirmed: false },
        {},
      ],
      [
        "too many waiting top-ups",
        {
          kind: "refused",
          error: { code: "TOO_MANY_PENDING_DEPOSIT_INTENTS", message: "x" },
        },
        {},
      ],
      [
        "a payment that arrived",
        { kind: "refused", error: { code: "UNEXPECTED", message: "x" } },
        { hasPaymentArrived: true },
      ],
      ["an open deposit", open("x"), {}],
    ])("leaves %s as it is", (_, rail, overrides) => {
      const state = withRails({ [Invoice]: rail }, overrides)

      expect(run(state, { type: "MINT_AGAIN", rail: Invoice })).toBe(state)
    })
  })

  describe("what the screen reads", () => {
    it("mints one rail at a time, the page shown first", () => {
      const both = withRails(
        { [Invoice]: { kind: "queued" }, [Address]: { kind: "queued" } },
        { visibleRail: Address },
      )
      const oneMinting = withRails({
        [Invoice]: { kind: "minting", mintId: 1 },
        [Address]: { kind: "queued" },
      })

      expect(nextRailToMint(both)).toBe(Address)
      expect(nextRailToMint(oneMinting)).toBeUndefined()
      expect(nextRailToMint(withRails({ [Address]: { kind: "queued" } }))).toBe(Address)
    })

    it("hands out only an open deposit, and nothing once a payment arrived", () => {
      const state = withRails({ [Invoice]: open("ln-1"), [Address]: open("oc-1") })

      expect(payableIntent(state, Invoice)?.intentId).toBe("ln-1")
      expect(
        payableIntent({ ...state, hasPaymentArrived: true }, Address),
      ).toBeUndefined()
      expect(
        payableIntent(
          withRails({
            [Invoice]: { kind: "expired", intent: intent("x"), isConfirmed: true },
          }),
          Invoice,
        ),
      ).toBeUndefined()
    })

    it("follows a deposit until it is settled for good", () => {
      expect(followedIntentId(withRails({ [Invoice]: open("ln-1") }), Invoice)).toBe(
        "ln-1",
      )
      expect(
        followedIntentId(
          withRails({ [Invoice]: { kind: "crediting", intent: intent("ln-1") } }),
          Invoice,
        ),
      ).toBe("ln-1")
      expect(
        followedIntentId(
          withRails({
            [Invoice]: { kind: "credited", intent: intent("ln-1"), creditedSats: 1 },
          }),
          Invoice,
        ),
      ).toBeUndefined()
    })

    it("names the outcome on both pages: credited, else crediting, else failed", () => {
      const arrived = (rails: Partial<Record<DepositRail, RailState>>) =>
        arrivedOutcome(withRails(rails, { hasPaymentArrived: true }))

      expect(arrivedOutcome(withRails({}))).toBeUndefined()
      expect(
        arrived({
          [Invoice]: { kind: "creditFailed", intent: intent("a") },
          [Address]: { kind: "credited", intent: intent("b"), creditedSats: 1 },
        }),
      ).toBe("credited")
      expect(
        arrived({
          [Invoice]: { kind: "creditFailed", intent: intent("a") },
          [Address]: { kind: "crediting", intent: intent("b") },
        }),
      ).toBe("crediting")
      expect(arrived({ [Invoice]: { kind: "creditFailed", intent: intent("a") } })).toBe(
        "creditFailed",
      )
    })
  })

  it("compares a read's time with the deposit's end, not the device's countdown", () => {
    const state = withRails({
      [Invoice]: {
        kind: "expired",
        intent: intent("ln-1", new Date(NOW + 1000).toISOString()),
        isConfirmed: false,
      },
    })

    const next = run(
      state,
      status(Invoice, "ln-1", { value: CardCollateralDepositIntentStatus.Pending }),
    )

    expect(next.rails[Invoice]).toMatchObject({ isConfirmed: false })
  })
})
