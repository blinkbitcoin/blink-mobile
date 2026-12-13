# The LLM-assisted proposer

`propose` asks a model for step definitions (and, where no definition generalises, for
overrides) for the pending step patterns that would complete the most scenarios, checks every proposal, and writes the
valid ones to disk for a person to review. Nothing is applied: `accept` moves a reviewed
proposal into the library. It is off by default and never runs in CI.

```sh
story-contract propose --config <path> --llm --top 100 --dry-run   # the plan, nothing sent
story-contract propose --config <path> --llm --top 100             # propose and check
story-contract accept --config <path> <steps>/proposed/llm-1a2b3c4d.mts   # then compile
story-contract run --config <path> --runtime --dry-run --llm       # the LLM slot, unreviewed
```

`--llm` (or `STORY_CONTRACT_LLM=1`) turns it on. `compile` refuses `--llm`: compiled flows
never depend on a model.

## Providers

A subscription is used when there is one, through the vendor's own CLI run headless, rather
than a pay-per-token key. Each CLI is one row of `CLI_PROVIDERS`
(`src/adapters/cli-llm-providers.mts`): its command and arguments, where its JSON answer is,
its sign-in check, and what keeps it from acting. Every call runs in a new, empty temp
directory, with the prompt, the schema and the screenshots copied in, and that directory is
deleted after. No CLI output is ever printed; a failure names the CLI and its exit code.

| Provider        | Runs                                                                                                    | Read-only by                                                                                                                                                                                                     | Answer                                      | Sign-in check (never prompts)                     | Screenshots             |
| --------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ------------------------------------------------- | ----------------------- |
| `claude`        | `claude -p --output-format json --json-schema … --model claude-opus-5-5 --effort high`, prompt on stdin | `--tools ""` (no tools), or `--tools Read` alone when there are screenshots; `--setting-sources ""`, `--strict-mcp-config`, `--no-session-persistence`; `ANTHROPIC_API_KEY` blanked so it bills the subscription | `structured_output` (schema-held)           | `claude auth status --json`: `"loggedIn": true`   | read with its Read tool |
| `codex`         | `codex exec … --output-schema schema.json --output-last-message answer.json -`, prompt on stdin         | `--sandbox read-only`, `--ignore-user-config`, `--ephemeral`                                                                                                                                                     | the output file (schema-held)               | `codex login status`: `Logged in using ChatGPT`   | `--image <file>`        |
| `agy`           | `agy --output-format json --json-schema schema.json -p=<prompt>`                                        | `--mode plan`                                                                                                                                                                                                    | `response`, parsed loosely                  | `agy usage --json`: `"status": "SUCCESS"`         | none: text only         |
| `gemini`        | `gemini --output-format json --prompt …`, prompt on stdin                                               | `--approval-mode plan`                                                                                                                                                                                           | `response`, parsed loosely                  | `~/.gemini/oauth_creds.json` exists               | none: text only         |
| `kimi`          | `kimi --prompt <prompt>`                                                                                | none it allows with `--prompt` (`--plan` is refused there): no `--yolo`/`--auto`, so nothing it would do is approved, in an empty directory                                                                      | the text, parsed loosely                    | `kimi provider list` lists a provider with models | none: text only         |
| `grok`          | `grok --prompt-file prompt.md --output-format json --json-schema …`                                     | `--permission-mode plan`, `--no-memory`, `--no-subagents`, `--disable-web-search`                                                                                                                                | `structuredOutput`, else `text`             | `~/.grok/auth.json` exists                        | none: text only         |
| `anthropic-api` | the Anthropic SDK, `claude-opus-5-5`                                                                    | it has no tools                                                                                                                                                                                                  | structured outputs (`output_config.format`) | `ANTHROPIC_API_KEY` is set                        | sent as images          |

The flags come from each CLI's own `--help`. A CLI whose answer cannot be held to the schema
is parsed loosely (the whole text, else a fenced block, else the outermost braces) and then
checked against the same schema as every other answer.

**Detection.** `--provider auto` (the default) runs every sign-in check, lists the result,
and takes the first subscription CLI that is installed and signed in, in the order of the
config's `llmProviders` (default: claude, codex, agy, gemini, kimi, grok). The pay-per-token
API is the last resort: it is taken only when no CLI is available, or when named with
`--provider anthropic-api`, and then the run says so loudly. `--provider <name>` forces one
provider and fails when it is unavailable.

**The API adapter** follows Anthropic's guidance for the SDK: Claude Opus 5.5 with adaptive
thinking and effort `high`; the shared context as a cached system block (`cache_control`);
the answer held to the schema with structured outputs; the request streamed, so a long
answer never hits an HTTP timeout; a refusal routed to the server-side fallback
(`fallbacks: "default"`); rate limits (429, `retry-after`) and server errors retried by the
SDK with backoff, four times; input counted with the token-counting endpoint. Requests go
one at a time, so the cache written by the first is read by the rest. The Message Batches
API (half the price, results within 24 hours) is not used: a run is reviewed as it ends.

## Declined patterns

A proposal a reviewer turns down for a reason the model cannot see (a check weaker than its
words, a text another screen shows too) comes back on the next run, as its lines are still
pending. `contract.declinedPatterns` names a JSON file of such patterns, each with why,
written as `pending-steps.md` prints them (`Then nothing is sent and a toast reads "X"`).
`propose` leaves them out of its batches, says how many it left out, and warns of an entry
whose pattern no longer pends, which can go. Taking an entry out asks for it again.

## What is sent

One request per batch of ten patterns. By default (`--order unlock`) the patterns that would
complete the most scenarios go first: a pending scenario missing n pieces (step patterns,
texts, screens) counts 1/n for each of its patterns, the "Completes" column of
`pending-steps.md`; `--order frequency` takes the most frequent first instead.
Steps declined because the app map cannot reach the screen they name are not sent: they are
the map's to grow.

- **Shared, first, the same for every request** (where a provider caches it): the rules; the
  DSL as the library documents and types it (`docs/steps.md`, `src/dsl/actions.mts`,
  `src/dsl/steps.mts`, `src/domain/step-definition.mts` (the builder's context),
  `src/domain/ir.mts`, `src/domain/requirements.mts`, read from the
  library itself, so it never drifts); the consumer's step modules, as examples; the helper
  modules they import (app strings); the app's strings from the `StringCatalog` (those up to
  120 characters: labels, not articles), so quoted text is exact; and the app map as
  `AppMap.describe` renders it, one line per navigator and per screen (route, navigator,
  titles, path from the start, landmarks, requirements), so a proposal reaches a screen with
  `navigateTo` instead of guessing taps. The rules say so: a screen the map lacks is the
  map's to add, never the model's to spell out. Last, with a `fixtureCatalog`, the
  consumer's fixtures and the parameters each takes: the only state a step can set up. A
  proposal (a step's example, or an override) asking for a fixture or a parameter the
  catalog lacks is rejected with what it asked for, before anyone reviews it.
- **Per batch:** each pattern with up to three real lines and the scenarios they come from,
  the stories' feature files, and up to six screenshots the manifest lists and the disk has,
  when the provider takes images (otherwise the prompt and the dry run say text only).

## Checks, and where proposals go

Nothing a model writes is trusted. A proposed step must pass, in order:

1. **Static:** one `step(…)`/`Given(…)`/`When(…)`/`Then(…)` call, no template literal, none
   of the names a definition has no use for (`process`, `import`, `eval`, `constructor`, …),
   since the next checks load it; every example is a pending line of its batch, and its
   actions parse as IR actions.
2. **Type check:** the module as written (its imports generated from the names it uses: the
   DSL's and the helper modules', never written by the model), checked by the library's
   TypeScript with the consumer's strict options. A definition a type error points at is
   dropped and the rest checked again.
3. **Step tester:** the live library plus the definition, with the app's strings and map: each
   example line must resolve to exactly the proposed actions, and no live definition may
   match it too (an ambiguity).

An override must name a pending scenario of its batch that has no override yet; its hash is
the scenario's (never the model's), and it may look only for text the app has.

| What                      | Where                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------- |
| valid steps, and the test | `<steps>/proposed/<batch>.mts`, `<steps>/proposed/<batch>.test.mts`                |
| valid overrides           | `<overrides>/proposed/<story id>--<slug>.yaml`                                     |
| rejected, with the reason | `<steps>/proposed/rejected/<batch>.md`, `<overrides>/proposed/rejected/<batch>.md` |

The step library and the override store read only the files directly in their directory,
so nothing under `proposed/` is live. The consumer keeps `proposed/` out of git and out of
its type check until a proposal is accepted.

`accept <file>` moves a step module with its test (their relative imports rewritten to name
the same files from the new directory) or an override into the live directory, never over
an existing file, runs the config's `format` command over the modules it moved, then
compiles. A file given relative is taken from where the command was typed (`INIT_CWD`).

## Cost control

- **`--dry-run`** builds every request and prints the plan: per batch the patterns, steps,
  screenshots, input tokens (counted by the API's token counting; estimated at four
  characters a token by a CLI), estimated output, and whether the answer is cached. For the
  API it adds the expected and the worst-case cost; for a subscription, the requests and
  tokens alone, as there is no per-token price.
- **Ceilings:** `--max-requests` (default 10) for every provider, so a run stays inside a
  plan's limits; `--max-cost` (default $2) for the API, checked before each request against
  its worst case (its counted input and every output token it may write). A run that reaches
  one stops, and what it did so far stays written.
- **Cache:** every answer is kept in the config's `llmCache` (default `.cache/llm`, ignored
  by git), named by the hash of the provider, its model and the whole request, so a re-run
  asks nothing it has asked before.

## Classifying namespaces

`propose --mode classify` asks for the set of namespaces ([namespaces.md](namespaces.md)) of
the scenarios no rule and no reviewed overlay entry classifies, and of those whose overlay
entry went stale:

```sh
story-contract propose --config <path> --llm --mode classify --dry-run   # the plan
story-contract propose --config <path> --llm --mode classify             # propose
story-contract accept --config <path> <overlay dir>/proposed/namespaces-1a2b3c4d.json
```

- **Sent:** the rules (a scenario that starts before an account exists runs in the no-account
  namespace; several namespaces only when the behaviour is the same in each and nothing ties
  the story to one, each then tested on its own; an empty list rather than a guess) and the
  namespaces with what each means, shared by every request; then per
  batch of 70 scenarios their keys and names and the stories' feature files. `--top <n>`
  takes the first n (default all); the same providers, ceilings and cache apply.
- **Checked:** an answer must name a scenario of its batch, once, and only namespaces the
  config declares; an empty list (unsure) and anything else are left out with the reason.
  The set is kept in the config's order. The hash is the scenario's own, never the model's.
- **Written:** `<overlay dir>/proposed/<batch>.json`, in the overlay's own format, and what
  was left out in `<overlay dir>/proposed/rejected/<batch>.md`. Nothing is applied.
- **Reviewed and accepted:** a person reads each entry against its story (and the app),
  edits or deletes it, then `accept` merges the file into the overlay in key order, replacing
  a stale entry and refusing a key the overlay has for the same version, and compiles.

## Runtime mode

`run --runtime --llm` puts an LLM resolver in the chain's slot after the overrides and the
step library: a scenario the library leaves pending is sent on its own, and a plan the model
proposes is checked as an override is and used for that run alone, unreviewed and never
written. Requests are queued one at a time behind the same ceilings and cache; when a
ceiling is reached or the answer does not check out, the scenario stays pending.
