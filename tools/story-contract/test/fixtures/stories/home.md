# Home

Balance, the action row, badges, banners, bulletins, modals, the wallet overview.

## Feature: Header and balance

The top of Home: who is logged in, the total, and the amount badges under it.

## home-001: The header names a custodial account

The Home header shows the **username**, or the phone number, or "Blink User" for a custodial
account.

```gherkin
Feature: As a Blink user, I want to see which account I am in, so that I never send or receive on the wrong one.

  Scenario: Custodial with a username
    Given I am logged into a level 1 custodial account with username "maria"
    When I open Home
    Then the header reads "maria"

  Scenario: A trial account
    Given I am a level-zero user with no username
    When I open Home
    Then the header reads "Blink User"
```

## home-040: The header names a non-custodial account by its address

A non-custodial account shows the local part of its Lightning address, or "Anon user" when several
accounts exist on the device and it has none.

```gherkin
Feature: As a non-custodial user, I want my wallet named in the header, so that I tell my accounts apart.

  Scenario: With a Lightning address
    Given my non-custodial account's Lightning address is "maria@blink.sv"
    When I open Home
    Then the header reads "maria"

  Scenario: Several accounts, no address
    Given two accounts are on the device and the active one is non-custodial without a Lightning address
    When I open Home
    Then the header reads "Anon user"
```
