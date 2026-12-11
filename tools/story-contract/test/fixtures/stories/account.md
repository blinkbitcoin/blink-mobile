# Account

Levels and upgrades, switching accounts, self-custody, backup, migration.

## Feature: Levels and upgrades

## account-001: The account screen shows who I am

The **account screen** opens from "Your account" in Settings. A custodial account shows a large
avatar initial, the Lightning address (or "Blink User"), and "Level ZERO", "Level ONE" or "Level
TWO".

```gherkin
Feature: As a Blink user, I want to see my account at a glance, so that I know my level and address.

  Scenario: A Level 1 account
    Given I am logged in to a custodial account at Level 1 with the username "satoshi"
    When I open Settings and tap "Your account: Level ONE"
    Then the screen shows the initial "s", "satoshi@blink.sv" and "Level ONE"
```

## account-041: Pulling down refreshes the profile

Pulling down shows a refresh spinner and reloads the profile.

```gherkin
Feature: As a Blink user, I want my level current, so that a fresh upgrade shows.

  Scenario: Pull to refresh
    Given I am on the account screen
    When I pull the screen down
    Then a refresh spinner shows and the profile is reloaded
```
