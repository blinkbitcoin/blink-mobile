# Transactions

The history, a transaction's detail, unclaimed deposits.

## Feature: History

The full list of an account's transactions, opened from the handle at the bottom of Home.

## transactions-001: The history groups transactions by day

The **Transaction History** lists every transaction of the account, newest first, under day headers
that read **Today**, **Yesterday**, or the date. Each row shows the description, a subtitle with the
counterparty or type, the amount, and the date.

```gherkin
Feature: As a Blink user, I want my transactions grouped by day, so that I can find a payment by when it happened.

  Scenario: Settled transactions across days
    Given a Blink user with a payment received today and one sent yesterday
    When they open the transaction history from the handle at the bottom of Home
    Then a "Today" header is followed by the received payment
    And a "Yesterday" header is followed by the sent payment
```

## transactions-026: Pending incoming payments lead the history

Pending incoming transactions sit under Today ahead of the settled ones, with "PENDING" as their
date.

```gherkin
Feature: As a Blink user, I want incoming payments still on their way at the top, so that I see what is about to land.

  Scenario: A pending incoming payment
    Given a Blink user with an on-chain deposit still waiting for confirmation
    When they open the transaction history
    Then the deposit is listed under "Today" ahead of the settled rows
    And its date cell reads "PENDING"
```
