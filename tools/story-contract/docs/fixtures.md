# Fixtures

A fixture brings the app's backend into the state a scenario starts in: a fresh account of
the right kind, at the right level, with a username or a balance. Compiled flows ask for
fixtures, a consumer's handlers make them, and a small service started next to the backend
connects the two.

```
flow (Maestro)                         story-contract fixtures            consumer handlers
runScript maestro/run-fixture.js  ──►  POST /fixture {name, params}  ──►  account(params)
  output.account = answer         ◄──  200 {phone, …} | 400/500 {error}    (seeds the backend)
runFlow <fixtureFlows.account>         (loopback only)
  logs the app in with ${output.account.phone}
```

## In a plan

- **The variant's fixture.** Every variant of a namespaced consumer starts in its namespace
  ([namespaces.md](namespaces.md)). Its fixture is named by the config, by default after the
  tag, and told the namespace: `account { namespace: custodial }`, or with
  `namespaces.fixture: { name: 'account', param: 'kind' }`, `account { kind: custodial }`.
- **It runs once, right after the clean launch.** A step's own request of the same fixture
  is folded into it when the two agree (`account { level: '1' }` in a custodial variant
  makes one Level 1 custodial account, not two accounts). A request that contradicts it
  (another level, another kind) stays where the step put it: the scenario changes state
  there on purpose.
- **Other fixtures** (`card`, `contacts`) run where their step puts them.

## In a flow

Each fixture compiles to a `runScript` of `contract.fixtureScript` with `FIXTURE` (its name)
and `FIXTURE_PARAMS` (its parameters as JSON). If the fixture has an entry in
`contract.fixtureFlows`, the script is followed by `runFlow` of that flow.

**The script.** Point `fixtureScript` at the library's [`maestro/run-fixture.js`](../maestro/run-fixture.js).
Maestro runs it on the host, in its own JavaScript engine. It posts the request to
`STORY_FIXTURES_URL` (by default `http://127.0.0.1:4010`) and keeps the answer as
`output.<fixture>`. A refused or failed fixture fails the flow with the service's error.

**The fixture's flow.** This is the consumer's own Maestro flow. It brings the app into the
state the fixture made, for example by logging in to the account the fixture created. It
reads the answer from `${output.<fixture>.<field>}`, and can make its steps conditional on
it (`when: true: ${output.account.kind == 'custodial'}`).

## The service

```bash
story-contract fixtures --config <config> [--port <port>]   # 0 picks a free port
```

- **What it serves.** It loads `contract.fixtures`, a module whose default export maps
  fixture names to handlers: `async (params) => answer`. It serves them on the loopback
  until Ctrl-C or SIGTERM.
- **The handlers.** Parameters are all text, as the plan has them. A handler answers a JSON
  object the flow can read. It throws, naming what is missing, for a state it cannot make:
  a flow must never pass against the wrong state.
- **Responses.** An unknown fixture or a malformed request answers 400. A handler that
  throws answers 500. Both are logged.
- **Coverage.** With `--coverage` it also collects E2E coverage: `POST /story` takes the
  flows' story markers and `POST /coverage` the app's counters ([coverage.md](coverage.md)).

## Config

```ts
contract: {
  fixtureScript: '../tools/story-contract/maestro/run-fixture.js',
  fixtures: 'adapter/fixtures/index.mts',
  fixtureFlows: { account: 'adapter/fixtures/account.yaml' },
  namespaces: { …, fixture: { name: 'account', param: 'kind' } },
}
```

Paths are relative to the config module. Compiled flows find them relative to their own
folder.
