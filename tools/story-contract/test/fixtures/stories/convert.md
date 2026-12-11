# Convert

Moving between the bitcoin and dollar wallets, presets, limits, confirmation.

## Feature: The transfer form

The "Transfer funds" screen: direction, amount, presets and errors.

## convert-001: The transfer screen opens from Bitcoin to Dollar

The **Transfer funds** screen shows a "from" row and a "to" row, each with its balance. With no
remembered direction ([[convert-016]]) it opens from **Bitcoin** to **Dollar**. **Review transfer**
starts disabled.

```gherkin
Feature: As a Blink user, I want the transfer laid out from one wallet to the other, so that I see what moves where.

  Scenario: Both wallets have a balance
    Given a Blink user with 10,000 sats and $5 in the dollar wallet who never flipped the direction
    When they open "Transfer funds" from the home screen
    Then the top row shows "Bitcoin" with "10,000 SAT" under it
    And the bottom row shows "Dollar" with "$5.00" under it
    And the "Review transfer" button is disabled
```

## convert-017: An empty bitcoin wallet opens from Dollar

With no remembered direction and a zero bitcoin balance, the screen opens from Dollar to Bitcoin, so
the source is the wallet that can pay.

```gherkin
Feature: As a Blink user, I want the transfer to start from the wallet that has funds, so that I do not type an amount into an empty wallet.

  Scenario: The bitcoin wallet is empty
    Given a Blink user with 0 sats and $5 in the dollar wallet who never flipped the direction
    When they open "Transfer funds"
    Then the top row shows "Dollar" and the bottom row shows "Bitcoin"
```
