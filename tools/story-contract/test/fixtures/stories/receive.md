# Receive

Lightning, paycode and on-chain requests, amounts, notes, NFC, the paid state.

## Feature: The request

What the receive screen shows first, and the Lightning, paycode and on-chain pages.

## receive-001: Receive opens on a request for the default wallet

The **receive screen** opens on the Lightning page with a request for the default wallet.

```gherkin
Feature: As a Blink user, I want a request ready the moment I open Receive, so that I can show it to the payer without further taps.

  Scenario: Default Dollar Balance
    Given my default wallet is the Dollar Balance and my region allows it
    When I open Receive
    Then the QR encodes a Lightning invoice paid into the Dollar Balance
```

## receive-028: The title names the kind of request

The title above the QR names the request type: "Lightning address", "Lightning invoice" or "Bitcoin
onchain".

```gherkin
Feature: As a Blink user, I want to know what kind of code I am showing, so that I tell the payer what to scan with.

  Scenario: An invoice
    Given a Lightning invoice is shown
    Then the title reads "Lightning invoice"
```
