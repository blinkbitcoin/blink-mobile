# Card

The Blink Card: ordering, activation, details, limits, statements.

The Blink Card exists only on the **Staging** instance: the Home card row and every
card screen read the account's cards from the staging backend, and the card screens require
a signed-in custodial account.

## Feature: Access

## card-001: The card row on Home opens the dashboard

The card dashboard opens from the **Card** row in the Home wallet overview, which shows the
card's balance. The row appears only on the **Staging** instance and only when the account holds
a usable card.

```gherkin
Feature: As a cardholder, I want my card where my wallets are, so that I reach it from Home.

  Scenario: The card row on Home
    Given the app points at the Staging instance
    And I am logged in to a custodial account with an active card
    When I open Home
    Then the wallet overview shows a "Card" row with my card's balance
    When I tap it
    Then the "Blink Card" dashboard opens
```

## card-028: No card row outside Staging

On the **Main** instance the wallet overview has no card row at all, whatever the account holds.

```gherkin
Feature: As a Blink user on Main, I want no card entry I cannot use, so that Home only shows what works.

  Scenario: No card row on Main
    Given the app points at the Main instance
    When I open Home
    Then there is no card row in the wallet overview
```

## card-029: Card links open only in a custodial account

Links under `card` (the dashboard, its screens and the onboarding) open only once the active
account is known to be custodial. While the account list is still loading, or in a
non-custodial account, such a link opens nothing and the user stays where they were.

```gherkin
Feature: As a non-custodial user, I want card links to leave me where I am, so that a link never strands me on a screen my account cannot use.

  Scenario: A card link in a non-custodial account
    Given the app points at the Staging instance
    And my active account is non-custodial
    When I open the "card" deep link
    Then no card screen opens and I stay where I was

  Scenario: A card link before the accounts are known
    Given the account list is still loading
    When I open the "card" deep link
    Then no card screen opens
```

## Feature: Investment

## card-049: The investment invitation is personal

_Target_

The investment flow is built but nothing in the app opens it yet. It starts with **Welcome to
become part of Blink**: before raising from professional investors, Blink invites "the Blink
family, our superusers and supporters", and "This is a personal invitation. Please do not forward
or share publicly." "Continue" goes on; a close button at the top leaves the flow on every screen.

```gherkin
Feature: As an invited member, I want to know the invitation is personal, so that I treat it as private.

  Scenario: The invitation
    Given I opened the investment flow
    Then I see "Welcome to become part of Blink"
    And "This is a personal invitation. Please do not forward or share publicly."
    When I tap "Continue"
    Then "Company valuation" opens

  Scenario: Leaving the flow
    Given I am on any screen of the investment flow
    When I tap the close button
    Then the flow closes
```
