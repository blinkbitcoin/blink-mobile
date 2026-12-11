# Onboarding

Get started, account type, terms, login by phone, email, Telegram or code, the welcome steps.

## Feature: Get started

The first screen of a fresh install, and the choice between creating an account and logging in.

## onboarding-001: Get Started offers to create an account or log in

The **Get Started** screen shows the Blink logo with two buttons: "Create new account" and "Login".

```gherkin
Feature: As a new user, I want a clear first screen, so that I know whether to create an account or log into one I already have.

  Scenario: Fresh install on the Main instance
    Given the app is installed and no account exists on the device
    When I open the app
    Then I see the Get Started screen with the logo and "Create new account"
    And the secondary button reads "Login"
    And no instance name is shown
```

## onboarding-033: Login reads Log in / Restore with non-custodial on

With the non-custodial option switched on, the secondary button on **Get Started** reads "Log in /
Restore".

```gherkin
Feature: As a new user with a wallet elsewhere, I want restore offered up front, so that I know I can bring my wallet back.

  Scenario: Non-custodial accounts are on
    Given the non-custodial feature flag is on
    When I open the Get Started screen
    Then the secondary button reads "Log in / Restore"
```
