import React from "react"
import { StyleSheet } from "react-native"

import { render, screen } from "@testing-library/react-native"

import { SuccessActionComponent, SuccessActionTag } from "@app/components/success-action"

jest.mock("@rn-vui/themed", () => ({
  makeStyles: (fn: () => Record<string, object>) => () => fn(),
}))

jest.mock("@app/components/success-action/field-with-icon", () => {
  const ReactNs = jest.requireActual<typeof import("react")>("react")
  return {
    FieldWithEvent: (props: { title: string; value: string; subValue?: string }) =>
      ReactNs.createElement("FieldWithEvent", { testID: "field", ...props }),
  }
})

describe("SuccessActionComponent", () => {
  it("renders the field with title, text and sub value when visible", () => {
    const { toJSON } = render(
      <SuccessActionComponent
        visible={true}
        title="Message"
        text="Thanks"
        subValue="extra"
      />,
    )

    const field = screen.getByTestId("field")
    expect(field.props).toMatchObject({
      title: "Message",
      value: "Thanks",
      subValue: "extra",
    })
    const container = toJSON() as unknown as { props: { style: unknown } }
    expect(StyleSheet.flatten(container.props.style as never)).toEqual({
      minWidth: "100%",
    })
  })

  it("passes an undefined sub value through", () => {
    render(<SuccessActionComponent visible={true} title="Message" text="Thanks" />)

    expect(screen.getByTestId("field").props.subValue).toBeUndefined()
  })

  it.each([
    ["not visible", { visible: false, text: "Thanks" }],
    ["visibility not given", { text: "Thanks" }],
    ["text is null", { visible: true, text: null }],
    ["text is undefined", { visible: true }],
    ["text is empty", { visible: true, text: "" }],
  ])("renders nothing when %s", (_label, props) => {
    const { toJSON } = render(<SuccessActionComponent title="Message" {...props} />)

    expect(toJSON()).toBeNull()
    expect(screen.queryByTestId("field")).toBeNull()
  })
})

describe("SuccessActionTag", () => {
  it("maps each tag to its LNURL success action type", () => {
    expect(SuccessActionTag).toEqual({ AES: "aes", MESSAGE: "message", URL: "url" })
  })
})
