# Settings

Account, ways to get paid, login methods, preferences, limits, fees, API, support.

## Feature: Settings home

The Settings screen is one scrolling list of grouped rows. Every group and every row decides
for itself whether it shows, based on the account type, the account level, and the region.

## settings-001: Settings groups its rows by purpose

Settings opens from the gear on the Home header. The rows sit in **groups** named Account, Ways to
get paid, Login methods, Preferences, Security and Privacy, Advanced and Support, with the app
version at the bottom.

```gherkin
Feature: As a Blink user, I want my settings sorted into groups, so that I find the one I need.

  Scenario: A custodial Level 1 account sees every group
    Given I am logged in to a custodial account at Level 1
    When I open Settings from the Home header
    Then I see the groups "Account", "Ways to get paid", "Login methods", "Preferences", "Security and Privacy", "Advanced" and "Support"
    And the app version is shown under the last group
```

## settings-044: A trial account has no Login methods group

A group with nothing to show is dropped entirely; a trial account has no Login methods group.

```gherkin
Feature: As a trial user, I want no group I cannot use, so that Settings stays relevant.

  Scenario: A trial account has no Login methods group
    Given I am logged in to a custodial account at Level 0
    When I open Settings
    Then there is no "Login methods" group
```
