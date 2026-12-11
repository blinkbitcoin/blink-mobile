# Namespaces

A consumer's scenarios can split by a state the app starts in that the stories do not tag,
such as the kind of account: custodial, non-custodial, logged out. That split is a
namespace. It decides where a scenario's flow goes, which tag the flow carries, which paths
through the app map its steps may take, and (phase 3) which account its fixture starts it
in. A consumer without a `namespaces` section has none: flows sit directly under their
area, and every navigation takes the paths that hold for every scenario.

Upstream has no such field, so a namespace is inferred, in this order:

1. **The reviewed overlay**: an entry for the scenario, pinned to its hash.
2. **The rules**: the first one whose every field matches the scenario.
3. **Unclassified**: neither says. Reported, never guessed.

The imported stories are not touched: the namespace is the consumer's, so a re-import stays
byte-identical.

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
      any: 'The same for every kind of account …',
    },
    overrides: 'adapter/namespaces.overrides.json', // the reviewed overlay
    rules: [
      { name: 'non-custodial Given', namespace: 'non-custodial', given: /non-custodial/i },
      { namespace: 'custodial', feature: /^As a custodial user/i },
      { namespace: 'logged-out', area: 'onboarding', tag: '@group:welcome-steps' },
    ],
  },
}
```

A namespace name is lower-case words joined by dashes; `unclassified` is taken. A rule has
a `namespace` and at least one field, all of which must match:

| Field      | Matches                                                                     |
| ---------- | --------------------------------------------------------------------------- |
| `given`    | any step whose effective keyword is Given (an `And` after a Given included) |
| `feature`  | the Feature line, `As a non-custodial user, I want …, so that …`            |
| `scenario` | the scenario's name                                                         |
| `tag`      | any of the story's tags, with its `@` (`@group:the-non-custodial-account`)  |
| `area`     | the story's area, exactly                                                   |

Text matches as a case-blind substring; a `RegExp` matches as it is. Rules are tried in
order and the first that matches wins, so put the narrow ones first (a Given saying
"non-custodial" before one saying "custodial"). `name` labels the rule in the reports
(default `rule <n>`).

## The overlay

```json
{
  "$comment": "Reviewed namespaces for scenarios the rules cannot classify.",
  "scenarios": {
    "settings-056--a-non-custodial-account-has-no-limits-row": {
      "namespace": "non-custodial",
      "hash": "sha256:…",
      "why": "The Feature line says so."
    }
  }
}
```

An entry is keyed by the scenario's flow name, `<story id>--<scenario slug>`, and pinned to
the scenario's hash, as an override is: once the scenario changes upstream, compiling fails
naming the entry until someone reviews it again and updates the hash. An entry for a
scenario that no longer exists fails too. A missing file is an empty overlay.

`propose --mode classify` drafts entries for the unclassified scenarios with an LLM, into
`proposed/` beside the overlay, for a person to review; `accept` merges a reviewed file
([llm.md](llm.md#classifying-namespaces)).

## Where a namespace shows

| Where           | What                                                                             |
| --------------- | -------------------------------------------------------------------------------- |
| the flow's path | `<flows>/<namespace>/<area>/<id>--<slug>.yaml` (`unclassified/` for none)        |
| the flow's tags | `<tag>:<namespace>`, such as `account:custodial`                                 |
| `status.md`     | counts by namespace, what classified how many, and the unclassified scenarios    |
| `status.json`   | the counts by namespace, the classification, and each row's namespace and source |
| the app map     | a path that holds for some namespaces only (below)                               |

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

`navigateTo` takes, at every screen on the way, the first path that holds for the
scenario's namespace: one with no `namespaces`, or one that lists it. A scenario in `any`,
`unclassified` or no namespace takes only paths with no condition, or ones that name it.
When the screen has paths but none holds, the step is declined with the reason `no path to
the screen for the <namespace> namespace in the app map: "<screen>"` and listed under
"Screens the app map cannot reach". A path naming a namespace the config does not declare
fails the compile.
