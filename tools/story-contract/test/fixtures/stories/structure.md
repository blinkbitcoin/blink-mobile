# Blink: user story structure

One Markdown file per section under `docs/user_stories/`. Each story is a `## <section>-NNN: <title>`
heading, optional metadata lines (`_Target_`, `_Alias: old_`, `_Source: prd/item_`), prose, and
exactly one `gherkin` fence whose Feature sentence reads "As a …, I want …, so that …". Run
`stories lint` before committing.

| Section | Title | Description |
|---|---|---|
| onboarding | Onboarding | Get started, account type, terms, login by phone, email, Telegram or code, the welcome steps |
| home | Home | Balance, the action row, badges, banners, bulletins, modals, the wallet overview |
| receive | Receive | Lightning, paycode and on-chain requests, amounts, notes, NFC, the paid state |
| send | Send | Scanning, destinations, merchants, amounts and fees, confirmation, the result |
| convert | Convert | Moving between the bitcoin and dollar wallets, presets, limits, confirmation |
| transactions | Transactions | The history, a transaction's detail, unclaimed deposits |
| people | People | Contacts, a contact's detail, circles, inviting friends |
| map | Map | Places that take bitcoin, filters, search, adding a place |
| earn | Earn | Sections, quizzes, sats earned |
| settings | Settings | Account, ways to get paid, login methods, preferences, limits, fees, API, support |
| security | Security | Biometrics, PIN, hidden balance, the app lock |
| account | Account | Levels and upgrades, switching accounts, self-custody, backup, migration |
| card | Card | The Blink Card: ordering, activation, details, limits, statements |

| Page | File | Title |
|---|---|---|
| glossary | glossary.md | Glossary |
