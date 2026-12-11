# Map

Places that take bitcoin, filters, search, adding a place.

## Feature: The map

The Map tab, its pins, and where it opens.

## map-001: The map opens on the user's position

With location permission granted the **Map** opens centred on the user with the blue location dot.

```gherkin
Feature: As a Blink user, I want the map to open where I am, so that I do not start every visit by panning across the world.

  Scenario: Location permission granted
    Given a Blink user who granted location permission
    When they open the "Map" tab
    Then the map is centred on their position with the location dot shown
```

## map-021: Without location the map resumes where it was left

Without permission it opens on the region last viewed; the region is saved as the map is panned.

```gherkin
Feature: As a Blink user without location, I want the map where I left it, so that I continue browsing.

  Scenario: No permission, visited before
    Given a Blink user without location permission who last viewed the map over San Salvador
    When they open the "Map" tab
    Then the map opens over San Salvador at the same zoom
```
