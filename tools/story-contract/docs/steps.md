# Writing steps

A consumer's step library is a directory of modules (the config's `contract.steps`), each
default-exporting a list of step definitions written with the DSL in `src/dsl/index.mts`.
Test files in the directory (`*.test.mts`, `*.spec.*`) and subdirectories (such as the
LLM proposer's `proposed/`) are not loaded as steps.

```ts
import { device, expectVisible, Given, step, tap, text, Then } from '…/src/dsl/index.mts';

export default [
  step('I tap {string}', (label) => [tap(text(label))]),
  Then('the toast {string} appears', (message) => [expectVisible(text(message))]),
  Given('the scanner is open', () => [tap(text('Scan'))], { requires: [device('camera')] }),
];
```

## Definitions

- **Expressions** are [Cucumber Expressions](https://github.com/cucumber/cucumber-expressions):
  `{string}` takes quoted text, `{int}`, `{word}` and `{}` the rest. Every parameter reaches
  the builder as a string, `{int}` included.
- **Keywords.** `step(…)` matches a step of any keyword; `Given(…)`, `When(…)` and `Then(…)`
  match only theirs (capitalised as in cucumber-js: a module exporting `then` would be
  awaitable). `And`, `But` and `*` take the keyword of the step before.
- **Builders** get the parameters, then a context: the effective keyword, the step's
  argument (a doc string or a data table, or null) and `navigateTo` (below). They answer IR
  actions, or **null to decline** the step, such as a navigation step naming a screen the
  app map cannot reach; a declined step leaves its scenario pending and is listed in
  `pending-steps.md`.
- **Actions:** `launch`, `tap`, `type`, `expectVisible`, `expectNotVisible`,
  `expectEnabled`/`expectDisabled`, `scroll`, `swipe` (from an element, such as a slider's
  handle, or across the screen), `setSwitch` (turns a switch on or off unless it already is, then checks it;
  `after`, what the app asks for after the tap before the switch shows its new state, such as
  a PIN to set; a
  switch is found by its label to the right of the label's own text, so its row's title,
  which reads the same and is never checked, cannot stand in for it), `expectSwitch`, `setNetwork` (airplane mode off or
  on; a flow that uses it is put back online when it ends), `back`, `openLink`, `background`,
  `hideKeyboard`, `wait`, `runFixture`, `setDevSwitch`. **Selectors:** `text`, `a11y` (an accessibility label),
  `textStartsWith` (a literal prefix, for a label with an amount or a name after it),
  `textMatches` (a regular expression the whole text must match) and `designId`
  (reserved; no strategy resolves it yet). The Maestro emitter writes every one as Maestro's
  regex `text`: exact text and labels escaped, a prefix as `<escaped prefix>.*`, a pattern as
  it is. Maestro matches text whatever its case, so a tap, a scroll or a check on a text or
  label prefers it in the story's case (`(?-i)`): a section heading "Security and Privacy"
  over its row "Security and privacy" is then not tapped for the row. When the screen has
  the text only in another case, the flow still matches it, and `run` warns
  (`<variant>: <text> is on screen only in another case`, also in `run.json`'s `warnings`).
- **Options:** `requires` (below), `fixtures` (fixtures run before the step's own actions:
  `fixtures: [fixture('account', { kind: 'custodial' })]`) and `priority`.
  With a `fixtureCatalog` (cli.md), a step whose actions ask for a fixture or a parameter the
  catalog lacks is pending (`fixture not available: …`), as one quoting text the app lacks is.

Every flow starts with `launch()` (a clean state) unless its plan starts with a launch of its
own. `runFixture` and `setDevSwitch` run the consumer's fixture script with `FIXTURE` and
`FIXTURE_PARAMS` (JSON), which asks the fixture service ([fixtures.md](fixtures.md)).

## Reaching screens: the app map

A step never spells out the taps to reach a screen. It names the screen, and the app map
(the config's `contract.appMap`: a module whose default export is the map, which the
consumer generates from its app's source) supplies the path:

```ts
Given('I am on {string}', (screen, { navigateTo }) => navigateTo(screen)),
step('I open Settings', ({ navigateTo }) => navigateTo('Settings')),
```

The map (`src/domain/app-map.mts`) lists the navigators (stack, tabs, the route each sits in)
and every screen: its route, its navigator, its titles (any other name a story uses
included), how to reach it (`reach`: the screen it starts from, null for the start where a
launch lands, and the IR actions from there), its landmarks (title text, key buttons) and
what reaching it needs (`backend:card`). Reading it fails on a screen or navigator linked
but not listed, a route listed twice, or a path that leads back on itself.

`navigateTo(name)` takes a route or a title, case, a leading "the" and a trailing
"screen"/"tab"/"page" aside; a route match wins over a title match. It answers the reach
of every screen on the way from the start, then a check that the screen's first landmark is
visible; the requirements of the screens on the path become the step's. A screen's reach
may be several paths, each holding for some namespaces only (Home's "Log in" button for a
logged-out user, say): every hop takes the first path that holds for the scenario's
namespace ([namespaces.md](namespaces.md#paths-that-hold-for-some-namespaces)). When the name
matches no screen, only screens with no path, or more than one screen with a path, it
answers null, and a builder returning that declines the step: the scenario stays pending
with the map's reason (`screen not in the app map: "Card fees"`, `no path to the screen in
the app map: …`, `no path to the screen for the custodial namespace in the app map: …`,
`screen name is ambiguous in the app map (a, b): …`), listed under "Screens
the app map cannot reach" in `pending-steps.md`. Such a step is the map's to grow, so the
LLM proposer is not sent it. Without a configured map every navigation is declined.

A path starts where a launch leaves the app, so `navigateTo` holds only while no earlier
step of the scenario, its Background's included, has moved the app: tapped, typed,
scrolled, gone back, opened a link or gone to the background. A fixture, a switch, a check
or a wait leaves it where it was, and a launch puts it back. Once the app has moved,
`navigateTo` declines, and a builder that answers that stays pending with the reason
(`a path starts where a launch leaves the app, but an earlier step has already moved it`).
Reaching the screen from the start would undo what the earlier steps set up, and the flow
would pass without checking what the story means. The builder's context says which it is
(`atStart`), so a step can tap its way on instead:
`(label, { navigateTo }) => navigateTo(label) ?? [tap(text(label))]`.

A check that something is absent (`expectNotVisible`) only means something once the screen
has drawn: on a screen still drawing, anything is absent. So it needs something on the same
screen seen to show first, since the app last moved: a path from `navigateTo` (which ends
on the screen's landmark), or a step that checks what is on it. Without one, the step stays
pending with that reason, and no flow can pass it early. A landmark shows the screen drew;
it cannot show that data the screen loads afterwards has come, which only the app can
signal. The step tester (`stepTester`) checks a step on its own as if its screen had drawn.

## Matching is deterministic

A step two definitions match is an error naming both (expression and module), unless their
priorities differ, in which case the higher wins. A step no definition matches leaves the
scenario pending. Order never decides: moving a definition between modules changes nothing.

## Text the app does not have

With `contract.strings` set, every `text(…)` and `a11y(…)` a step's actions use must be one of
the app's strings, in any case, a translation with its placeholders (`{name}`,
`{{one|many}}`) filled in counting. A `textStartsWith(…)` or `textMatches(…)` must match one
of the app's strings as written, placeholders included: `textStartsWith('Pay ')` and
`textMatches('Pay .+ sats')` both match `Pay {amount} sats`, but `textMatches('Pay \\d+ sats')`
does not, since the app's string has `{amount}` where the digits will be. Two more forms
count, for text the app composes from its strings: a prefix that is one of the app's texts
followed by punctuation (`textStartsWith('Language: ')`, as a Settings row writes its label
before its value), and a pattern that is one of the app's texts with `.*` before or after it
(`textMatches('.*Level ONE')`, text that ends with a filled-in `Level {level}`). A miss leaves the scenario pending with the reason "text
not in app", listed under "Text not in the app" in `pending-steps.md`, rather than failing on
an emulator. Typed text (`type(…)`) is data and is not checked.

## Requirements

What a scenario needs before it can run, as `<category>:<name>`:

| Category          | Examples                                | Status it gives        |
| ----------------- | --------------------------------------- | ---------------------- |
| `physical-device` | `camera`, `biometrics`, `nfc`, `wallet` | `device-only`          |
| `backend`         | `card`, `circles`                       | `blocked`              |
| `credentials`     | `breez`, `meawallet`                    | `blocked`              |
| `platform`        | `android`, `ios`                        | `blocked` on the other |

Build them with `device(…)`, `backend(…)`, `credentials(…)` and `platform(…)`. A scenario's
requirements come from three places: its steps' `requires`, the consumer's `noShots` rules
over upstream's no_shots.json reasons, and an override. Blocked wins over device-only. A flow
that needs a physical device is tagged `device`.

## Overrides

A scenario the library cannot resolve can be given a reviewed plan in
`<overrides>/<story id>--<scenario slug>.yaml`, the flow's own name:

```yaml
hash: sha256:… # the scenario's hash in index.json
requires: [physical-device:camera] # optional
actions:
  - { kind: tap, target: { kind: text, value: Scan } }
  - { kind: expectVisible, target: { kind: a11yLabel, value: Camera } }
```

An override wins over the step library. Once the scenario changes upstream its hash no longer
matches, and compiling fails naming the file until someone reviews the override and updates
the hash. An override no scenario has (a renamed one) fails too.

## Testing a library

`src/testing/index.mts` resolves step lines against a library exactly as `compile` does:

```ts
import { i18nStringCatalog, jsonAppMap, stepTester } from '…/src/testing/index.mts';

const steps = stepTester(library, i18nStringCatalog(appStrings), jsonAppMap(appMap));
assert.deepEqual(await steps.actions('When I tap "Send"'), [tap(text('Send'))]);
assert.equal((await steps.resolve('Then I see "maria"')).kind, 'pending');
await steps.actions('Given I am on "Terms and Conditions"', 'logged-out'); // in a namespace
```

`actions` fails naming every pending step; an ambiguity fails as it would in a compile. The
catalog defaults to one with every text, the map to one with no screens, and the namespace
to none.

## Growing a library

`report` writes `pending-steps.md`. It opens with the scenarios closest to ready (one, two
and three steps away, grouped by what they miss) and the patterns ranked by how many
scenarios they would complete, then lists every unresolved step grouped by pattern, quoted
text as "X", most frequent first, with example stories. Add definitions from the top of the
first list; a definition that would need more than a lookup is a candidate for an override.
`propose --llm` drafts definitions and overrides in the same order for review
([llm.md](llm.md)); `status.json` lists every step that holds each scenario back.
