# E2E Testing

There is currently **no end-to-end suite** in this repository.

The legacy E2E stacks have been removed:

- Detox (`e2e/detox`, `.detoxrc.js`, the Android `DetoxTest`)
- Appium/WebdriverIO with BrowserStack (`e2e/*.e2e.spec.ts`, `e2e/config`)
- their Tilt fixture seeding (`dev/bin/dev-setup.sh`)

E2E will be rebuilt on [Maestro](https://maestro.mobile.dev) through the
[blinkbitcoin/shared-workflows](https://github.com/blinkbitcoin/shared-workflows)
`test-e2e.yml` workflow. That means `.maestro/` flows, plus an
`e2e-setup-script`/`e2e-teardown-script` hook for the backend the flows run against.

The local backend in `dev/` (`make tilt-up`) is unchanged and is the natural
backend for that hook. The `testID`s applied through `app/utils/testProps.ts`
stay in place for Maestro to target.
