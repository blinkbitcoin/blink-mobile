# Security

Biometrics, PIN, hidden balance, the app lock, two-factor enforcement.

## Feature: The Security and Privacy screen

## security-001: Biometric unlock turns on after the device prompt

The **Biometric** switch ("Unlock with fingerprint or facial recognition.") asks the device to
authenticate before it turns on.

```gherkin
Feature: As a Blink user, I want to unlock with my face or finger, so that the app is protected without typing.

  Scenario: Turning biometrics on
    Given I am on "Security and Privacy" with "Biometric" off
    And my device has an enrolled fingerprint
    When I switch "Biometric" on
    Then the device prompt "Use biometric to authenticate" appears
    When I pass the prompt
    Then "Biometric" is on
```

## security-023: Biometrics with nothing enrolled stays off

A device with nothing enrolled explains why in a toast and leaves the switch off.

```gherkin
Feature: As a Blink user, I want to know why biometrics cannot turn on, so that I enrol a finger or face first.

  Scenario: Nothing enrolled
    Given my device has a sensor but no fingerprint or face enrolled
    When I switch "Biometric" on
    Then the toast "Please register at least one biometric sensor in order to use biometric based authentication." appears
    And "Biometric" stays off
```
