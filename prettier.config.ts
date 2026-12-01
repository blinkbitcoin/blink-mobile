import type { Config } from "prettier"

const config: Config = {
  // Custom:
  semi: false,
  trailingComma: "all",
  printWidth: 90,
  quoteProps: "consistent",
  // Defaults:
  singleQuote: false,
  tabWidth: 2,
  useTabs: false,
  bracketSpacing: true,
  arrowParens: "always",
  proseWrap: "preserve",
  endOfLine: "lf",
  importOrder: ["^@(.*)$", "^[./]", "^[../]"],
  importOrderSeparation: true,
}

export default config
