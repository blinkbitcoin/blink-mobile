// Conventional Commits, checked by shared-workflows on the PR title (pr-title.yml)
// and by check.yml's Commits job. The shared base adds no limit on body/footer
// line length. Scopes stay advisory: see docs/pr-review.md for the domain scopes.
export default {
  extends: ['@blinkbitcoin/app-tooling/expo/commitlint'],
};
