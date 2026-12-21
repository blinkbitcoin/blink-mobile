import { createDestinationTurns } from "@app/custodial/send-attempts/turns"

/** A promise the test settles when it chooses. */
const deferred = <T>() => {
  let resolve: (value: T) => void = () => undefined
  let reject: (reason: unknown) => void = () => undefined
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** The send under `key`, for an amount no other send in these tests asks for. */
const sendUnder = (key: string) => ({
  key,
  request: { entered: `SAT:${key}`, settlement: `BTC:${key}` },
})

const settle = () =>
  new Promise<void>((resolve) => {
    setImmediate(resolve)
  })

describe("createDestinationTurns", () => {
  it("runs sends to one destination one after another", async () => {
    const turns = createDestinationTurns()
    const first = deferred<string>()
    const second = jest.fn(async () => "second")

    const firstResult = turns(
      "account\nuser:alice",
      sendUnder("key-1"),
      () => first.promise,
    )
    const secondResult = turns("account\nuser:alice", sendUnder("key-2"), second)
    await settle()
    expect(second).not.toHaveBeenCalled()

    first.resolve("first")
    expect(await firstResult).toBe("first")
    expect(await secondResult).toBe("second")
    expect(second).toHaveBeenCalledTimes(1)
  })

  it("keeps a newcomer waiting behind the send that took over from a finished one", async () => {
    const turns = createDestinationTurns()
    const first = deferred<string>()
    const second = deferred<string>()
    const third = jest.fn(async () => "third")

    turns("account\nuser:alice", sendUnder("key-1"), () => first.promise)
    const secondResult = turns(
      "account\nuser:alice",
      sendUnder("key-2"),
      () => second.promise,
    )
    first.resolve("first")
    await settle()
    const thirdResult = turns("account\nuser:alice", sendUnder("key-3"), third)
    await settle()
    expect(third).not.toHaveBeenCalled()

    second.resolve("second")
    await secondResult
    expect(await thirdResult).toBe("third")
  })

  it("lets the next send run after one that failed", async () => {
    const turns = createDestinationTurns()
    const first = deferred<string>()

    const firstResult = turns(
      "account\nuser:alice",
      sendUnder("key-1"),
      () => first.promise,
    )
    const secondResult = turns(
      "account\nuser:alice",
      sendUnder("key-2"),
      async () => "second",
    )
    first.reject(new Error("network died"))

    await expect(firstResult).rejects.toThrow("network died")
    expect(await secondResult).toBe("second")
  })

  it("joins a repeat of a send still running, and runs it again once that one is done", async () => {
    const turns = createDestinationTurns()
    const first = deferred<string>()
    const repeat = jest.fn(async () => "repeat")

    const firstResult = turns(
      "account\nuser:alice",
      sendUnder("key-1"),
      () => first.promise,
    )
    const joined = turns("account\nuser:alice", sendUnder("key-1"), repeat)
    first.resolve("first")

    expect(await joined).toBe("first")
    expect(repeat).not.toHaveBeenCalled()
    await firstResult
    await settle()
    expect(await turns("account\nuser:alice", sendUnder("key-1"), repeat)).toBe("repeat")
  })

  it("never makes a send to another destination, or another account's, wait", async () => {
    const turns = createDestinationTurns()
    const first = deferred<string>()
    const toBob = jest.fn(async () => "bob")
    const fromOtherAccount = jest.fn(async () => "other account")

    turns("account\nuser:alice", sendUnder("key-1"), () => first.promise)
    await turns("account\nuser:bob", sendUnder("key-2"), toBob)
    await turns("other-account\nuser:alice", sendUnder("key-3"), fromOtherAccount)

    expect(toBob).toHaveBeenCalled()
    expect(fromOtherAccount).toHaveBeenCalled()
    first.resolve("first")
  })
})

describe("createDestinationTurns, what the sends under way were asked for", () => {
  const request = { entered: "SAT:1000", settlement: "BTC:1000" }

  it("names each send queued or running, until it is done", async () => {
    const turns = createDestinationTurns()
    const first = deferred<string>()

    const running = turns(
      "account\nto:bc1q",
      { key: "key-1", request },
      () => first.promise,
    )
    const queued = turns(
      "account\nto:bc1q",
      { key: "key-2", request: { entered: "SAT:2000", settlement: "BTC:2000" } },
      async () => "second",
    )

    expect(turns.isRunning("account\nto:bc1q", "key-1")).toBe(true)
    expect(turns.isRunning("account\nto:bc1q", "key-3")).toBe(false)
    expect(turns.requestsUnderWay("account\nto:bc1q")).toEqual([
      request,
      { entered: "SAT:2000", settlement: "BTC:2000" },
    ])
    expect(turns.requestsUnderWay("account\nto:other")).toEqual([])

    first.resolve("first")
    await running
    await queued
    await settle()

    expect(turns.requestsUnderWay("account\nto:bc1q")).toEqual([])
    expect(turns.isRunning("account\nto:bc1q", "key-1")).toBe(false)
  })

  it("names a send once, however often a repeat of it joins", async () => {
    const turns = createDestinationTurns()
    const first = deferred<string>()

    turns("account\nto:bc1q", { key: "key-1", request }, () => first.promise)
    turns("account\nto:bc1q", { key: "key-1", request }, () => first.promise)

    expect(turns.requestsUnderWay("account\nto:bc1q")).toEqual([request])
    first.resolve("done")
  })
})
