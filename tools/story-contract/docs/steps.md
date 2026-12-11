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
- **Builders** get the parameters, then a context: the effective keyword and the step's
  argument (a doc string or a data table, or null). They answer IR actions, or **null to
  decline** the step, such as a navigation step naming a screen with no known route; a
  declined step leaves its scenario pending and is listed in `pending-steps.md`.
- **Actions:** `launch`, `tap`, `type`, `expectVisible`, `expectNotVisible`,
  `expectEnabled`/`expectDisabled`, `scroll`, `back`, `openLink`, `background`, `wait`,
  `runFixture`, `setDevSwitch`. **Selectors:** `text`, `a11y` (an accessibility label) and
  `designId` (reserved; no strategy resolves it yet).
- **Options:** `requires` (below), `fixtures` (fixtures run before the step's own actions:
  `fixtures: [fixture('account', { kind: 'custodial' })]`) and `priority`.

Every flow starts with `launch()` (a clean state) unless its plan starts with a launch of its
own. `runFixture` and `setDevSwitch` run the consumer's fixture script with `FIXTURE` and
`FIXTURE_PARAMS` (JSON); the fixture service behind it is phase 3.

## Matching is deterministic

A step two definitions match is an error naming both (expression and module), unless their
priorities differ, in which case the higher wins. A step no definition matches leaves the
scenario pending. Order never decides: moving a definition between modules changes nothing.

## Text the app does not have

With `contract.strings` set, every `text(…)` and `a11y(…)` a step's actions use must be one of
the app's strings, in any case, a translation with its placeholders (`{name}`,
`{{one|many}}`) filled in counting. A miss leaves the scenario pending with the reason "text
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
import { i18nStringCatalog, stepTester } from '…/src/testing/index.mts';

const steps = stepTester(library, i18nStringCatalog(appStrings));
assert.deepEqual(await steps.actions('When I tap "Send"'), [tap(text('Send'))]);
assert.equal((await steps.resolve('Then I see "maria"')).kind, 'pending');
```

`actions` fails naming every pending step; an ambiguity fails as it would in a compile.

## Growing a library

`report` writes `pending-steps.md`: every unresolved step grouped by pattern, quoted text as
"X", most frequent first, with example stories. Add definitions from the top; a definition
that would need more than a lookup is a candidate for an override. `propose --llm` drafts
definitions and overrides from the top of that list for review ([llm.md](llm.md)).
