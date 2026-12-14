import { GraphQLError } from "graphql"
import { ApolloError } from "@apollo/client"
import { it } from "@jest/globals"
import { renderHook, act } from "@testing-library/react-native"

import { ShippingAddressInput } from "@app/graphql/generated"
import {
  ReplaceCardOutcome,
  ReplaceCardResult,
  useReplaceCard,
} from "@app/screens/card-screen/replace-card-screens/hooks/use-replace-card"
import { CancelOpenReplacementOutcome } from "@app/screens/card-screen/replace-card-screens/hooks/use-cancel-open-replacement"
import { Issue, IssueType } from "@app/screens/card-screen/replace-card-screens/steps"

const mockMutate = jest.fn()
jest.mock("@app/graphql/generated", () => ({
  ...jest.requireActual("@app/graphql/generated"),
  useCardReplaceMutation: () => [mockMutate, { loading: false }],
}))

const mockCancelOpen = jest.fn()
jest.mock(
  "@app/screens/card-screen/replace-card-screens/hooks/use-cancel-open-replacement",
  () => ({
    ...jest.requireActual(
      "@app/screens/card-screen/replace-card-screens/hooks/use-cancel-open-replacement",
    ),
    useCancelOpenReplacement: () => ({
      cancelOpenReplacement: mockCancelOpen,
      loading: false,
    }),
  }),
)

jest.mock("@app/graphql/utils", () => ({
  getErrorMessages: (errors: { message: string }[]) =>
    errors.map((e) => e.message).join(", "),
}))

jest.mock("@app/utils/toast", () => ({
  toastShow: jest.fn(),
}))

jest.mock("@app/i18n/i18n-react", () => ({
  useI18nContext: () => ({
    LL: {
      CardFlow: {
        ReplaceCard: {
          errors: {
            replaceFailed: () => "Failed to replace card. Please try again.",
            alreadyRequested: () => "You already asked to replace this card.",
            paymentInProgress: () => "Still going through.",
          },
        },
      },
    },
  }),
}))

import { toastShow } from "@app/utils/toast"

const shippingAddress: ShippingAddressInput = {
  line1: "123 Main Street",
  line2: "",
  city: "New York",
  region: "NY",
  postalCode: "10001",
  countryCode: "US",
  phoneNumber: "+15555550100",
}

const alreadyRequested = () =>
  new GraphQLError("A replacement is already requested", {
    extensions: { code: "REPLACEMENT_ALREADY_REQUESTED" },
  })

const replace = async (issue: IssueType = Issue.Lost) => {
  const { result } = renderHook(() => useReplaceCard())
  let outcome: ReplaceCardResult | undefined
  await act(async () => {
    outcome = await result.current.replaceCard({
      cardId: "card-123",
      issue,
      shippingAddress,
    })
  })
  return outcome
}

describe("useReplaceCard", () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it.each([
    [Issue.Lost, "LOST"],
    [Issue.Stolen, "STOLEN"],
    [Issue.Damaged, "DAMAGED"],
  ])(
    "sends a %s card's request with its reason, address and courier",
    async (issue, reason) => {
      mockMutate.mockResolvedValue({ data: { cardReplace: { id: "r-1" } } })

      const outcome = await replace(issue)

      expect(outcome).toEqual({
        outcome: ReplaceCardOutcome.Requested,
        replacementId: "r-1",
      })
      expect(mockMutate).toHaveBeenCalledWith({
        variables: {
          input: {
            cardId: "card-123",
            reason,
            shippingAddress,
            deliveryOption: "COURIER",
          },
        },
      })
      expect(toastShow).not.toHaveBeenCalled()
    },
  )

  it("sends a virtual card's request without an address or a delivery", async () => {
    mockMutate.mockResolvedValue({ data: { cardReplace: { id: "r-1" } } })
    const { result } = renderHook(() => useReplaceCard())

    let outcome: ReplaceCardResult | undefined
    await act(async () => {
      outcome = await result.current.replaceCard({
        cardId: "card-123",
        issue: Issue.Lost,
      })
    })

    expect(outcome).toEqual({
      outcome: ReplaceCardOutcome.Requested,
      replacementId: "r-1",
    })
    expect(mockMutate).toHaveBeenCalledWith({
      variables: { input: { cardId: "card-123", reason: "LOST" } },
    })
  })

  it("shows the server's message when the request is refused", async () => {
    mockMutate.mockResolvedValue({ data: null, errors: [{ message: "Some error" }] })

    const outcome = await replace()

    expect(outcome?.outcome).toBe(ReplaceCardOutcome.Failed)
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Some error" }),
    )
  })

  describe("a card with a request already open", () => {
    const refusedAsRequested = { data: null, errors: [alreadyRequested()] }
    const requestedAgain = { data: { cardReplace: { id: "r-2" } } }

    it("cancels the one left unpaid and asks again with the new choices", async () => {
      mockMutate
        .mockResolvedValueOnce(refusedAsRequested)
        .mockResolvedValueOnce(requestedAgain)
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.Cleared)

      const outcome = await replace()

      expect(outcome).toEqual({
        outcome: ReplaceCardOutcome.Requested,
        replacementId: "r-2",
      })
      expect(mockCancelOpen).toHaveBeenCalledWith("card-123")
      expect(mockMutate).toHaveBeenCalledTimes(2)
      expect(toastShow).not.toHaveBeenCalled()
    })

    it("reads the refusal when it arrives as a thrown error", async () => {
      mockMutate
        .mockRejectedValueOnce(new ApolloError({ graphQLErrors: [alreadyRequested()] }))
        .mockResolvedValueOnce(requestedAgain)
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.Cleared)

      const outcome = await replace()

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.Requested)
      expect(mockCancelOpen).toHaveBeenCalledTimes(1)
    })

    it("tells the member, in their language, when the open one is paid", async () => {
      mockMutate.mockResolvedValue(refusedAsRequested)
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.Kept)

      const outcome = await replace()

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.AlreadyRequested)
      expect(mockMutate).toHaveBeenCalledTimes(1)
      expect(toastShow).toHaveBeenCalledTimes(1)
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: "You already asked to replace this card." }),
      )
    })

    it("says the open one is still going through while it's being paid", async () => {
      mockMutate.mockResolvedValue(refusedAsRequested)
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.InProgress)

      const outcome = await replace()

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.AlreadyRequested)
      expect(mockMutate).toHaveBeenCalledTimes(1)
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: "Still going through." }),
      )
    })

    it("fails when the open one can't be read or canceled", async () => {
      mockMutate.mockResolvedValue(refusedAsRequested)
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.Failed)

      const outcome = await replace()

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.Failed)
      expect(mockMutate).toHaveBeenCalledTimes(1)
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: "Failed to replace card. Please try again." }),
      )
    })

    /** Another device may open a request between the cancel and the new one. */
    it("asks only once more, and keeps a request opened again meanwhile", async () => {
      mockMutate.mockResolvedValue(refusedAsRequested)
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.Cleared)

      const outcome = await replace()

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.AlreadyRequested)
      expect(mockMutate).toHaveBeenCalledTimes(2)
      expect(mockCancelOpen).toHaveBeenCalledTimes(1)
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: "You already asked to replace this card." }),
      )
    })

    it("sends a virtual card's request again without an address after the cancel", async () => {
      mockMutate
        .mockResolvedValueOnce(refusedAsRequested)
        .mockResolvedValueOnce(requestedAgain)
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.Cleared)
      const { result } = renderHook(() => useReplaceCard())

      let outcome: ReplaceCardResult | undefined
      await act(async () => {
        outcome = await result.current.replaceCard({
          cardId: "card-123",
          issue: Issue.Lost,
        })
      })

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.Requested)
      expect(mockMutate).toHaveBeenLastCalledWith({
        variables: { input: { cardId: "card-123", reason: "LOST" } },
      })
    })

    it("shows the server's message when the new request is refused", async () => {
      mockMutate
        .mockResolvedValueOnce(refusedAsRequested)
        .mockResolvedValueOnce({ data: null, errors: [{ message: "Invalid address" }] })
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.Cleared)

      const outcome = await replace()

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.Failed)
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: "Invalid address" }),
      )
    })

    /** The open request may be one a newer visit asked for. */
    it("cancels nothing once the screen is gone", async () => {
      let refuse: (answer: unknown) => void = () => {}
      mockMutate.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            refuse = resolve
          }),
      )
      const { result, unmount } = renderHook(() => useReplaceCard())

      let outcome: ReplaceCardResult | undefined
      const replacing = result.current
        .replaceCard({ cardId: "card-123", issue: Issue.Lost, shippingAddress })
        .then((answer) => {
          outcome = answer
        })
      unmount()
      await act(async () => {
        refuse(refusedAsRequested)
        await replacing
      })

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.AlreadyRequested)
      expect(mockCancelOpen).not.toHaveBeenCalled()
      expect(toastShow).not.toHaveBeenCalled()
    })

    it("asks for nothing more when the screen is gone after the cancel", async () => {
      mockMutate.mockResolvedValue(refusedAsRequested)
      let clear: (outcome: string) => void = () => {}
      mockCancelOpen.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            clear = resolve
          }),
      )
      const { result, unmount } = renderHook(() => useReplaceCard())

      let outcome: ReplaceCardResult | undefined
      let replacing: Promise<void> = Promise.resolve()
      await act(async () => {
        replacing = result.current
          .replaceCard({ cardId: "card-123", issue: Issue.Lost, shippingAddress })
          .then((answer) => {
            outcome = answer
          })
      })
      unmount()
      await act(async () => {
        clear(CancelOpenReplacementOutcome.Cleared)
        await replacing
      })

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.Failed)
      expect(mockMutate).toHaveBeenCalledTimes(1)
    })

    it("shows why the new request failed after the cancel", async () => {
      mockMutate
        .mockResolvedValueOnce(refusedAsRequested)
        .mockRejectedValueOnce(new Error("Network error"))
      mockCancelOpen.mockResolvedValue(CancelOpenReplacementOutcome.Cleared)

      const outcome = await replace()

      expect(outcome?.outcome).toBe(ReplaceCardOutcome.Failed)
      expect(toastShow).toHaveBeenCalledWith(
        expect.objectContaining({ message: "Network error" }),
      )
    })
  })

  it("shows the thrown message for any other thrown refusal", async () => {
    mockMutate.mockRejectedValue(
      new ApolloError({ graphQLErrors: [new GraphQLError("Invalid address")] }),
    )

    const outcome = await replace()

    expect(outcome?.outcome).toBe(ReplaceCardOutcome.Failed)
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Invalid address" }),
    )
  })

  it("fails with the generic message when the answer has no request", async () => {
    mockMutate.mockResolvedValue({ data: { cardReplace: null } })

    const outcome = await replace()

    expect(outcome?.outcome).toBe(ReplaceCardOutcome.Failed)
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Failed to replace card. Please try again." }),
    )
  })

  it("shows a network error's message", async () => {
    mockMutate.mockRejectedValue(new Error("Network error"))

    const outcome = await replace()

    expect(outcome?.outcome).toBe(ReplaceCardOutcome.Failed)
    expect(toastShow).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Network error" }),
    )
  })

  it("fails quietly on a throw that is not an error", async () => {
    mockMutate.mockRejectedValue("boom")

    const outcome = await replace()

    expect(outcome?.outcome).toBe(ReplaceCardOutcome.Failed)
    expect(toastShow).not.toHaveBeenCalled()
  })
})
