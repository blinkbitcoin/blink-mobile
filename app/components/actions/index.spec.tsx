import React from "react"
import { Pressable, Text } from "react-native"
import { act, fireEvent, render, renderHook } from "@testing-library/react-native"

import {
  Action,
  ActionModals,
  ActionsProvider,
  useActionsContext,
} from "@app/components/actions"

type ToggleModalProps = { isVisible: boolean; toggleModal: () => void }
type CloseModalProps = { isVisible: boolean; closeModal: () => void }

jest.mock("@app/components/set-lightning-address-modal", () => {
  const { Pressable: RNPressable, Text: RNText } = jest.requireActual("react-native")
  return {
    SetLightningAddressModal: ({ isVisible, toggleModal }: ToggleModalProps) => (
      <RNPressable testID="ln-address-modal" onPress={toggleModal}>
        <RNText>{`ln-address:${isVisible ? "visible" : "hidden"}`}</RNText>
      </RNPressable>
    ),
  }
})

jest.mock("@app/components/set-default-account-modal", () => {
  const { Pressable: RNPressable, Text: RNText } = jest.requireActual("react-native")
  return {
    SetDefaultAccountModal: ({ isVisible, toggleModal }: ToggleModalProps) => (
      <RNPressable testID="default-account-modal" onPress={toggleModal}>
        <RNText>{`default-account:${isVisible ? "visible" : "hidden"}`}</RNText>
      </RNPressable>
    ),
  }
})

jest.mock("@app/components/upgrade-account-modal", () => {
  const { Pressable: RNPressable, Text: RNText } = jest.requireActual("react-native")
  return {
    TrialAccountLimitsModal: ({ isVisible, closeModal }: CloseModalProps) => (
      <RNPressable testID="upgrade-modal" onPress={closeModal}>
        <RNText>{`upgrade:${isVisible ? "visible" : "hidden"}`}</RNText>
      </RNPressable>
    ),
  }
})

const Opener = () => {
  const { activeAction, setActiveAction } = useActionsContext()
  return (
    <>
      <Text testID="active">{activeAction ?? "none"}</Text>
      {Object.values(Action).map((action) => (
        <Pressable
          key={action}
          testID={`open-${action}`}
          onPress={() => setActiveAction(action)}
        />
      ))}
    </>
  )
}

const renderActions = () =>
  render(
    <ActionsProvider>
      <Opener />
      <ActionModals />
    </ActionsProvider>,
  )

describe("Action", () => {
  it("names the three actions a screen can ask for", () => {
    expect(Action).toEqual({
      SetLnAddress: "SetLnAddress",
      SetDefaultAccount: "SetDefaultAccount",
      UpgradeAccount: "UpgradeAccount",
    })
  })
})

describe("useActionsContext", () => {
  it("falls back to an inert context outside the provider", () => {
    const { result } = renderHook(() => useActionsContext())

    expect(result.current.activeAction).toBeNull()
    expect(() => result.current.setActiveAction(Action.SetLnAddress)).not.toThrow()
    expect(result.current.activeAction).toBeNull()
  })

  it("starts with no action active inside the provider", () => {
    const { result } = renderHook(() => useActionsContext(), {
      wrapper: ActionsProvider,
    })

    expect(result.current.activeAction).toBeNull()
  })

  it("records the action a screen asks for", () => {
    const { result } = renderHook(() => useActionsContext(), {
      wrapper: ActionsProvider,
    })

    act(() => result.current.setActiveAction(Action.UpgradeAccount))

    expect(result.current.activeAction).toBe(Action.UpgradeAccount)
  })
})

describe("ActionModals", () => {
  it("keeps every modal hidden while no action is active", () => {
    const { getByText } = renderActions()

    expect(getByText("ln-address:hidden")).toBeTruthy()
    expect(getByText("default-account:hidden")).toBeTruthy()
    expect(getByText("upgrade:hidden")).toBeTruthy()
  })

  it("shows only the lightning address modal for SetLnAddress", () => {
    const { getByText, getByTestId } = renderActions()

    fireEvent.press(getByTestId("open-SetLnAddress"))

    expect(getByText("ln-address:visible")).toBeTruthy()
    expect(getByText("default-account:hidden")).toBeTruthy()
    expect(getByText("upgrade:hidden")).toBeTruthy()
  })

  it("shows only the default account modal for SetDefaultAccount", () => {
    const { getByText, getByTestId } = renderActions()

    fireEvent.press(getByTestId("open-SetDefaultAccount"))

    expect(getByText("ln-address:hidden")).toBeTruthy()
    expect(getByText("default-account:visible")).toBeTruthy()
    expect(getByText("upgrade:hidden")).toBeTruthy()
  })

  it("shows only the upgrade modal for UpgradeAccount", () => {
    const { getByText, getByTestId } = renderActions()

    fireEvent.press(getByTestId("open-UpgradeAccount"))

    expect(getByText("ln-address:hidden")).toBeTruthy()
    expect(getByText("default-account:hidden")).toBeTruthy()
    expect(getByText("upgrade:visible")).toBeTruthy()
  })

  it.each([
    ["SetLnAddress", "ln-address-modal", "ln-address"],
    ["SetDefaultAccount", "default-account-modal", "default-account"],
    ["UpgradeAccount", "upgrade-modal", "upgrade"],
  ])(
    "clears the active action when the %s modal closes itself",
    (action, modalTestId, label) => {
      const { getByText, getByTestId } = renderActions()

      fireEvent.press(getByTestId(`open-${action}`))
      expect(getByText(`${label}:visible`)).toBeTruthy()

      fireEvent.press(getByTestId(modalTestId))

      expect(getByText(`${label}:hidden`)).toBeTruthy()
      expect(getByTestId("active")).toHaveTextContent("none")
    },
  )
})
