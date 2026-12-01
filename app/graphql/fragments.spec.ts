import {
  FieldNode,
  FragmentDefinitionNode,
  InlineFragmentNode,
  SelectionSetNode,
  print,
} from "graphql"

import fragments from "@app/graphql/fragments"

const fragmentDefinitions = () =>
  fragments.definitions.filter(
    (definition): definition is FragmentDefinitionNode =>
      definition.kind === "FragmentDefinition",
  )

const fragmentNamed = (name: string) => {
  const fragment = fragmentDefinitions().find(
    (definition) => definition.name.value === name,
  )
  if (!fragment) throw new Error(`fragment ${name} not found`)
  return fragment
}

const fieldNames = (selectionSet: SelectionSetNode) =>
  selectionSet.selections
    .filter((selection): selection is FieldNode => selection.kind === "Field")
    .map((field) => field.name.value)

const fieldNamed = (selectionSet: SelectionSetNode, name: string) => {
  const field = selectionSet.selections.find(
    (selection): selection is FieldNode =>
      selection.kind === "Field" && selection.name.value === name,
  )
  if (!field?.selectionSet) throw new Error(`field ${name} has no selection set`)
  return field.selectionSet
}

const inlineFragments = (selectionSet: SelectionSetNode) =>
  Object.fromEntries(
    selectionSet.selections
      .filter(
        (selection): selection is InlineFragmentNode =>
          selection.kind === "InlineFragment",
      )
      .map((fragment) => [
        fragment.typeCondition?.name.value,
        fieldNames(fragment.selectionSet),
      ]),
  )

describe("fragments", () => {
  it("is a document holding only the Transaction and TransactionList fragments", () => {
    expect(fragments.kind).toBe("Document")
    expect(fragments.definitions).toHaveLength(2)
    expect(
      fragmentDefinitions().map((definition) => [
        definition.name.value,
        definition.typeCondition.name.value,
      ]),
    ).toEqual([
      ["Transaction", "Transaction"],
      ["TransactionList", "TransactionConnection"],
    ])
  })

  describe("Transaction", () => {
    const transaction = fragmentNamed("Transaction").selectionSet

    it("selects the transaction's own and settlement fields", () => {
      expect(fieldNames(transaction)).toEqual([
        "__typename",
        "id",
        "status",
        "direction",
        "memo",
        "createdAt",
        "settlementAmount",
        "settlementFee",
        "settlementDisplayFee",
        "settlementCurrency",
        "settlementDisplayAmount",
        "settlementDisplayCurrency",
        "settlementPrice",
        "initiationVia",
        "settlementVia",
      ])
      expect(fieldNames(fieldNamed(transaction, "settlementPrice"))).toEqual([
        "base",
        "offset",
        "currencyUnit",
        "formattedAmount",
      ])
    })

    it("selects the fields of each way a transaction can be initiated", () => {
      expect(inlineFragments(fieldNamed(transaction, "initiationVia"))).toEqual({
        InitiationViaIntraLedger: ["counterPartyWalletId", "counterPartyUsername"],
        InitiationViaLn: ["paymentHash", "paymentRequest"],
        InitiationViaOnChain: ["address"],
      })
    })

    it("selects the fields of each way a transaction can be settled", () => {
      expect(inlineFragments(fieldNamed(transaction, "settlementVia"))).toEqual({
        SettlementViaIntraLedger: [
          "counterPartyWalletId",
          "counterPartyUsername",
          "preImage",
        ],
        SettlementViaLn: ["preImage"],
        SettlementViaOnChain: ["transactionHash", "arrivalInMempoolEstimatedAt"],
      })
    })
  })

  describe("TransactionList", () => {
    const list = fragmentNamed("TransactionList").selectionSet

    it("selects the page info and the edges", () => {
      expect(fieldNames(list)).toEqual(["pageInfo", "edges"])
      expect(fieldNames(fieldNamed(list, "pageInfo"))).toEqual([
        "hasNextPage",
        "hasPreviousPage",
        "startCursor",
        "endCursor",
      ])
      expect(fieldNames(fieldNamed(list, "edges"))).toEqual(["cursor", "node"])
    })

    it("spreads the Transaction fragment into each edge's node", () => {
      const node = fieldNamed(fieldNamed(list, "edges"), "node")

      expect(print(node)).toContain("...Transaction")
      expect(node.selections).toEqual([
        expect.objectContaining({
          kind: "FragmentSpread",
          name: expect.objectContaining({ value: "Transaction" }),
        }),
      ])
    })
  })
})
