# When new stories arrive

The story author keeps the stories upstream and changes them often: new stories, edited
scenarios, removed ones. Taking a new version is one command, and nothing in it fails on
what upstream changed: it says what needs a person.

## 1. Refresh

```sh
pnpm stories:refresh                 # in the app: import → verify → classify → compile → report
pnpm stories:refresh --llm           # also draft namespaces and steps for what is new
```

`story-contract refresh --config <path>` runs, in order:

1. **import** the latest stories (`--ref <ref>` for another branch, tag or commit);
2. **verify** the imported tree against its index;
3. **classify** every scenario by the reviewed overlay, then the rules
   ([namespaces.md](namespaces.md));
4. **compile** the flows, one per variant;
5. **report**: `status.md`, `pending-steps.md`, `status.json`;
6. write **`reports/refresh.md`**: what changed since the last import.

With `--llm` it then runs `propose --mode classify` and the unlock-ordered `propose` for the
added and changed scenarios only ([llm.md](llm.md)). Those are proposals under `proposed/`,
for review; nothing is accepted.

Run it again with no upstream change and it writes nothing: the import, the flows and the
reports are already what it would write, and `refresh.md` is left describing the last
change.

## 2. Read refresh.md

| Section                                     | What to do                                                                                                                         |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Stories                                     | Added, changed and removed stories per area, with their ids. Skim the changed ones.                                                |
| Scenarios by area and namespace             | The same, per scenario and per namespace it runs in.                                                                               |
| Needs review                                | Reviewed entries whose scenario changed. Each holds its scenario's variants at `needs-review`, with no flow, until it is reviewed. |
| Reviewed entries for no scenario            | Overrides and overlay entries for a scenario that was renamed or removed: move them to the new name, or delete them.               |
| New or changed scenarios no rule classifies | Scenarios with no namespace yet: classify them (step 3).                                                                           |

## 3. Review

- **A stale overlay entry** (`the namespace overlay's <key>`): read the story again. If its
  namespaces still hold, put the new hash (in `status.md` and the entry's reason) in the
  entry. If not, change them, or delete the entry and let `propose --mode classify` draft a
  new one; `accept` replaces the stale entry with the reviewed draft.
- **A stale override** (`override <file>`): check its actions against the changed scenario,
  fix them, and update its `hash:`.
- **An unclassified scenario:** add a rule if a pattern covers several, or an overlay entry,
  or review the classify proposer's draft and `accept` it.
- **New pending steps:** `pending-steps.md` ranks what would complete the most variants;
  grow the step library from the top, or review the step proposer's drafts and `accept`
  them.

Then compile (`pnpm stories:compile`) and check that `status.md` has no "Needs review" left.

## 4. Commit

Commit the imported stories, the flows, the reports and `refresh.md` with what you reviewed.
`make ci` runs `compile --check`, which stays green while entries need review: stale
entries never fail it. Making them a required review step is the planned review gate
([roadmap.md](roadmap.md)).
