# Ruby toolchain for release automation and CocoaPods. Ruby itself is pinned in
# .mise.toml (3.3); everything below is installed with `bundle install`.
#
# - fastlane drives the shared store lanes in fastlane/ (from @blinkbitcoin/app-tooling)
# - cocoapods is what `bundle exec pod install` resolves to for ios/
source 'https://rubygems.org'

gem 'cocoapods', '~> 1.16'
gem 'fastlane', '2.242.0'

plugins_path = File.join(File.dirname(__FILE__), 'fastlane', 'Pluginfile')
eval_gemfile(plugins_path) if File.exist?(plugins_path)
