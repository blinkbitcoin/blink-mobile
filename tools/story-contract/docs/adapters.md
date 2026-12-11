# Authoring an adapter

An adapter implements one port from `src/ports/`. It may use Node built-ins and packages;
nothing else in `src/` may (see [architecture](architecture.md)).

1. Put it in `src/adapters/<name>.mts` and export a factory returning the port, such as
   `export const fooSource = (options: FooOptions): StorySource => ({ … })`.
2. Take every collaborator that does I/O as an option (a `ProcessRunner`, a `FileSystem`),
   so a unit test can hand it a fake. Keep pure helpers exported, as `classifySource` is,
   and test them directly.
3. Fail with `fail(code, message)` from `src/domain/errors.mts` so the CLI reports it and
   picks the exit code; name the file and line when there is one.
4. Wire it in `src/cli/compose.mts`, the only place adapters are chosen.
5. Test it in `test/unit/adapters/`, with the fakes in `test/support/fakes.mts`; coverage
   must stay at 100%.

Example: a source that reads stories from a local checkout would implement `StorySource`
with `availability` checking the directory, `resolve` asking git for the sha, and `fetch`
reading the files through `FileSystem` and sorting them with `classifySource`.
