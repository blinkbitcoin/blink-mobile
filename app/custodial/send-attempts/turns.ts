import type { SendAttemptRequest } from "@app/types/send-attempt"

/** The send a turn is for: its idempotency key, with what it was asked for when known. */
export type SameSend = string | { key: string; request: SendAttemptRequest }

/**
 * Runs one guarded send per account and destination at a time.
 *
 * Each send reads what the one before it left, stores its own attempt, and only then goes
 * out. Two at once could both read that nothing is held before either stores anything,
 * and both go out under different keys, which no backend dedupe stops: a sender who left
 * review while a send was in flight can start another to the same destination. So a send
 * waits for every earlier one to its destination to finish, however it finished.
 *
 * A repeat of a send still queued or running (`sameSendKey`, its idempotency key: the same
 * send asked again before the first answered) joins it and answers with its outcome,
 * rather than going out again.
 *
 * What each send queued or running was asked for is kept too, when it is given with its
 * key: a send for the same amount under another key is no repeat, and is refused rather
 * than queued (`requestsUnderWay`).
 */
export type DestinationTurns = {
  <T>(destinationKey: string, sameSend: SameSend, run: () => Promise<T>): Promise<T>
  /** Whether the send under `sameSendKey` is queued or running: a repeat of it joins it. */
  isRunning: (destinationKey: string, sameSendKey: string) => boolean
  /** What every send to the destination still queued or running was asked for. */
  requestsUnderWay: (destinationKey: string) => ReadonlyArray<SendAttemptRequest>
}

const noop = () => undefined

export const createDestinationTurns = (): DestinationTurns => {
  /** The end of the queue to each destination: settles once its last send has finished. */
  const queues = new Map<string, Promise<void>>()
  /** Each send queued or running, by destination and key: what a repeat of it joins. */
  const running = new Map<string, Promise<unknown>>()
  /** What each send queued or running was asked for, by destination and key. */
  const requests = new Map<string, Map<string, SendAttemptRequest>>()

  const take = <T>(
    destinationKey: string,
    sameSend: SameSend,
    run: () => Promise<T>,
  ): Promise<T> => {
    const sameSendKey = typeof sameSend === "string" ? sameSend : sameSend.key
    const request = typeof sameSend === "string" ? undefined : sameSend.request
    const sendKey = `${destinationKey}\n${sameSendKey}`
    const joined = running.get(sendKey)
    if (joined) return joined as Promise<T>

    const turn = queues.get(destinationKey) ?? Promise.resolve()
    const result = turn.then(run)
    const finished = result.then(noop, noop)
    queues.set(destinationKey, finished)
    running.set(sendKey, result)
    const toDestination = requests.get(destinationKey) ?? new Map()
    requests.set(destinationKey, toDestination)
    if (request) toDestination.set(sameSendKey, request)
    /** A repeat joins rather than replacing it, so the send is still the one held. */
    finished.then(() => {
      if (queues.get(destinationKey) === finished) queues.delete(destinationKey)
      running.delete(sendKey)
      toDestination.delete(sameSendKey)
      if (toDestination.size === 0 && requests.get(destinationKey) === toDestination) {
        requests.delete(destinationKey)
      }
    })
    return result
  }

  return Object.assign(take, {
    isRunning: (destinationKey: string, sameSendKey: string) =>
      running.has(`${destinationKey}\n${sameSendKey}`),
    requestsUnderWay: (destinationKey: string) => [
      ...(requests.get(destinationKey)?.values() ?? []),
    ],
  })
}

/** The turns every custodial send of this app launch takes. */
export const destinationTurns = createDestinationTurns()
