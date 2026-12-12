# Namespaces

A consumer's scenarios can split by a state the app starts in, such as the kind of account: custodial, non-custodial, logged out. That split is a
namespace. It decides where a scenario's flow goes, which tag the flow carries, which paths
through the app map its steps may take, what the run needs, and (phase 3) which account its
fixture starts it in. A consumer without a `namespaces` section has none: flows sit directly
under their area, and every navigation takes the paths that hold for every scenario.

A scenario is classified into a **set** of namespaces, not one. There is no namespace for
"any kind": behaviour that is the same for two kinds of account is listed in both and
verified in each, because the kinds can differ in practice in ways the story does not say.

## Variants

Each namespace a scenario is in gives it a **variant**: the scenario as it runs there.

- **Its own flow:** `<flows>/<namespace>/<area>/<id>--<slug>.yaml`, tagged
  `<tag>:<namespace>`.
- **Its own resolution:** steps and app-map paths resolve in the variant's namespace, so a
  step reaching Settings can plan in one namespace and stay pending in another.
- **Its own requirements:** the steps', plus what the config says every variant in the
  namespace needs (`requires`), so one variant can be ready while another is blocked.
- **Its own status**, and its own fixture request: `{ name: <tag>, params: { namespace } }`,
  or as `namespaces.fixture: { name, param }` names it, run once after the launch
  ([fixtures.md](fixtures.md); status.json shows it).

A **scenario's** status is its worst variant's, from worst to best: `needs-review`, `red`,
`pending`, `blocked`, `device-only-skipped`, `device-only`, `ready`, `green`. A scenario is
ready only when every variant is ready, and green only when every variant is green.

## How a scenario is classified

In this order:

1. **The reviewed overlay**: an entry for the scenario, pinned to its hash.
2. **The rules**: the first one whose every field matches the scenario.
3. **Unclassified**: neither says. One variant, in `unclassified`. Reported, never guessed.
   With `required: true`, the scenario is `invalid` instead, with no flow, until the story
   says (`nothing says its kind of <tag>`).

Where upstream tags each story with its namespace (`@custodial`, `@any`, …), a rule per tag
reads it, and `required` makes a missing tag an error rather than a gap:

```ts
required: true,
rules: [
  { name: 'custodial tag', namespaces: ['custodial'], tag: /^@custodial$/ },
  { name: 'any tag', namespaces: ['custodial', 'non-custodial'], tag: /^@any$/ },
],
```

Keep no overlay then: it is checked before the rules, and a tag added above `Feature:` does
not change the scenario's hash, so an older entry would still hold and outrank the tag.

The imported stories are not touched: the namespaces are the consumer's, so a re-import
stays byte-identical.

## The config

```ts
contract: {
  namespaces: {
    tag: 'account', // a flow is tagged account:<namespace>
    // every namespace, with what it means: the classifier's (and a reviewer's) guide
    values: {
      custodial: 'A Blink-hosted account …',
      'non-custodial': 'A self-custodial wallet …',
      'logged-out': 'No account yet …',
    },
    // what every variant in a namespace needs (optional)
    requires: { 'non-custodial': ['credentials:breez'] },
    overrides: 'adapter/namespaces.overrides.json', // the reviewed overlay
    rules: [
      { name: 'non-custodial Given', namespaces: ['non-custodial'], given: /non-custodial/i },
      { namespaces: ['custodial'], feature: /^As a custodial user/i },
      { namespaces: ['custodial', 'non-custodial'], tag: '@group:pin-lock' },
      { namespaces: 'logged-out', area: 'onboarding', tag: '@group:welcome-steps' },
    ],
  },
}
```

A namespace name is lower-case words joined by dashes; `unclassified` is taken. The set's
order in the reports and flows is the order of `values`. A rule has `namespaces` (a name, or
a list of them) and at least one field, all of which must match:

| Field      | Matches                                                                                 |
| ---------- | --------------------------------------------------------------------------------------- |
| `given`    | any step whose effective keyword is Given (an `And` after a Given included)             |
| `feature`  | the Feature line, `As a non-custodial user, I want …, so that …`                        |
| `scenario` | the scenario's name                                                                     |
| `tag`      | any tag of the story or the scenario (its Rule's, its own, its Examples'), with its `@` |
| `area`     | the story's area, exactly                                                               |

Text matches as a case-blind substring; a `RegExp` matches as it is. Rules are tried in
order and the first that matches wins, so put the narrow ones first (a Given saying
"non-custodial" before one saying "custodial"). `name` labels the rule in the reports
(default `rule <n>`). `requires` takes requirement kinds ([steps.md](steps.md)), with the
namespace as their reason.

## The overlay

```json
{
  "$comment": "Reviewed namespaces for scenarios the rules cannot classify.",
  "scenarios": {
    "settings-056--a-non-custodial-account-has-no-limits-row": {
      "namespaces": ["non-custodial"],
      "hash": "sha256:…",
      "why": "The Feature line says so."
    },
    "send-007--empty": {
      "namespaces": ["custodial", "non-custodial"],
      "hash": "sha256:…",
      "why": "An empty recipient field behaves alike in every account."
    }
  }
}
```

An entry is keyed by the scenario's flow name, `<story id>--<scenario slug>`, and pinned to
the scenario's hash, as an override is. A missing file is an empty overlay.

## Stale and orphaned reviewed entries

Upstream changes. A reviewed entry (an overlay entry or an override) pinned to an older
version of its scenario is **stale**:

- every variant of the scenario is `needs-review`, with the entry and both hashes as its
  reason, and has no flow;
- `status.md` lists it under "Needs review", `status.json` has it in `review.stale` and on
  each row (`stale`), and `compile` warns;
- `compile`, `compile --check` and `report` still succeed: the output is a function of the
  inputs, so CI stays deterministic.

A stale overlay entry keeps its namespaces, so the variants are still counted per namespace.
It holds nothing for review when a rule now puts the scenario in the same namespaces (the
story gained a Background whose Given names them): the review it had still holds, and the
rule says so (`rule: <name>, as the overlay said`). Only an overlay entry: a stale override
is the scenario's plan, which a person reviews again.
An entry for a scenario that no longer exists (renamed or removed upstream) is listed the
same way, under "Reviewed entries for no scenario", and warned about. Review one by checking
the story again and updating the hash (or the namespaces, or the override's actions);
`propose --mode classify` drafts a fresh entry for a stale classification, and `accept`
replaces the stale entry with it. See [When new stories arrive](runbook.md).

`propose --mode classify` drafts entries for the unclassified scenarios with an LLM, into
`proposed/` beside the overlay, for a person to review; `accept` merges a reviewed file
([llm.md](llm.md#classifying-namespaces)).

## Where a namespace shows

| Where           | What                                                                                                                                                                          |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the flow's path | `<flows>/<namespace>/<area>/<id>--<slug>.yaml` (`unclassified/` for none), one per variant                                                                                    |
| the flow's tags | `<tag>:<namespace>`, such as `account:custodial`                                                                                                                              |
| `status.md`     | scenarios by area; variants by namespace, and by area per namespace; what classified how many; scenarios whose variants differ ("Same behaviour, several namespaces"); review |
| `status.json`   | `total`/`areas` (scenarios), `variants`, `namespaces`, `sameBehaviour`, `classification`, `review`, and one row per variant: `id`, `kind`, `status`, `reasons`, `fixture`     |
| pending-steps   | the unlock ranking and "closest to ready" count variants, named `<namespace>/<flow>`                                                                                          |
| the app map     | a path that holds for some namespaces only (below)                                                                                                                            |

Switching a consumer to namespaces moves its flows: compile writes them under their
namespace and deletes the old ones under their area.

## Paths that hold for some namespaces

A screen's `reach` in the app map may be one path or a list of them, and a path may name
the namespaces it holds for:

```json
{
  "route": "acceptTermsAndConditions",
  "reach": [
    {
      "from": "Home",
      "actions": [
        { "kind": "tap", "target": { "kind": "text", "value": "Log in / create account" } }
      ],
      "namespaces": ["logged-out"]
    },
    { "from": "getStarted", "actions": [], "namespaces": ["custodial", "non-custodial"] }
  ]
}
```

`navigateTo` takes, at every screen on the way, the first path that holds for the variant's
namespace: one with no `namespaces`, or one that lists it. A variant in `unclassified` or no
namespace takes only paths with no condition, or ones that name it. When the screen has
paths but none holds, the step is declined with the reason `no path to the screen for the
<namespace> namespace in the app map: "<screen>"` and listed under "Screens the app map
cannot reach". A path naming a namespace the config does not declare fails the compile.
