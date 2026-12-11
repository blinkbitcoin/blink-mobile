// Blink's story-contract config (tools/story-contract/docs/cli.md). Everything else in
// this directory except this file is written by `pnpm stories:import`: edit the stories in
// blinkbitcoin/blink-stories, never here.
export default {
  source: {
    repo: 'blinkbitcoin/blink-stories',
    path: 'docs/user_stories',
    ref: 'main',
  },
  outputDir: '.',
  shotsLimitBytes: 30_000_000,
};
