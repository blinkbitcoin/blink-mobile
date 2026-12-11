# Earn

Sections, quizzes, sats earned.

## Feature: The Learn path

The Earn tab's path of sections and the daily limit.

## earn-001: Learn draws the sections as a path

The **Earn** tab, titled **Learn**, draws the lessons as a winding path of sections from the bottom
up, with the current section highlighted and later ones dimmed. The header reads **You Earned** with
the sats from completed quizzes.

```gherkin
Feature: As a Blink user, I want to see my progress through the lessons, so that I know where to continue.

  Scenario: Fresh start
    Given a level-one custodial user who has answered no quiz
    When they open the "Earn" tab
    Then the header reads "You Earned" over "0 sats"
    And the first section "Bitcoin: What is it?" is highlighted at the bottom of the path
    And every later section is dimmed
```

## earn-013: The current section shows a progress bar

The current section carries a progress bar, and the header the sats earned so far.

```gherkin
Feature: As a Blink user, I want to see how far into a section I am, so that I know how much is left.

  Scenario: Partly through a section
    Given a user who completed two of the five quizzes of the first section
    When they open the "Earn" tab
    Then the first section's progress bar is partly filled
    And the header shows the sats earned so far
```
