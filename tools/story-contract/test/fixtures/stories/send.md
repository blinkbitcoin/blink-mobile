# Send

Scanning, destinations, merchants, amounts and fees, confirmation, the result.

## Feature: Scanning

The QR scanner and what happens to what it reads.

## send-001: The scanner needs the camera

The **Scan QR** screen shows the back camera with a square viewfinder, a close button, and a
gallery and a clipboard button at the bottom.

```gherkin
Feature: As a Blink user, I want to scan a code with my camera, so that I do not type a long invoice.

  Scenario: Permission granted
    Given camera permission is granted
    When I press "Scan"
    Then the camera preview fills the screen with a square viewfinder
```

## send-052: A refused camera points to Settings

Without camera permission the scanner reads "We need permission to use your camera" with "Open
Settings".

```gherkin
Feature: As a Blink user who refused the camera, I want to be shown how to allow it, so that I can scan after all.

  Scenario: Permission denied
    Given I denied camera permission
    When I press "Scan"
    Then I see "We need permission to use your camera"
    And "Open Settings" opens the system settings
```
