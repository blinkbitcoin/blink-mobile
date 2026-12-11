# People

Contacts, a contact's detail, circles, inviting friends.

## Feature: Contacts

The contacts card, the full list, search and a contact's detail.

## people-001: The People tab

The **People** tab stacks three cards: **Blink Circles**, the contacts card, and **Invite a friend**.
Each card is tappable and leads to its own screen or modal.

```gherkin
Feature: As a Blink user, I want one place for the people I pay and the people I brought to Blink, so that contacts and circles are a tap away.

  Scenario: Opening the tab
    Given a Blink user signed in to a custodial account
    When they tap the "People" tab
    Then a "Blink Circles" card is shown at the top
    And a "Frequent Contacts" card follows it
    And an "Invite a friend" card is at the bottom
```

## people-002: Frequent contacts lead the People tab

The contacts card lists the three contacts with the most transactions as **handle@domain** and a
**View all contacts** button.

```gherkin
Feature: As a Blink user, I want my most frequent contacts on the People tab, so that the people I pay most are one tap away.

  Scenario: Three frequent contacts
    Given a custodial user with five contacts of which "maria", "jose" and "ana" have the most transactions
    When they open the "People" tab
    Then the "Frequent Contacts" card lists "maria@blink.sv", "jose@blink.sv" and "ana@blink.sv"
    And a "View all contacts" button is shown under them
```
