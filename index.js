// This is the first file that ReactNative will run when it starts up.
//
// We jump out of here immediately and into our main entry point instead.
//
// It is possible to have React Native load our main module first, but we'd have to
// change that in both AppDelegate.m and MainApplication.java.  This would have the
// side effect of breaking other tooling like mobile-center and react-native-rename.
//
// It's easier just to leave it here.
// First, so the boot clock starts before any other module runs.
import "./app/utils/boot-clock"
import "@react-native-firebase/app"
import * as React from "react"

// Silence modular API deprecation warnings for now
globalThis.RNFB_SILENCE_MODULAR_DEPRECATION_WARNINGS = true
// Enable strict mode to catch any missed deprecations
// globalThis.RNFB_MODULAR_DEPRECATION_STRICT_MODE = true
import { AppRegistry, LogBox } from "react-native"

import { App } from "./app/app.tsx"

// Disables showing errors and warnings on UI - they still get shown on console
// Ensures elements are visible deterministically during tests
LogBox.ignoreAllLogs(true)

/**
 * This needs to match what's found in your app_delegate.m and MainActivity.java.
 */
const APP_NAME = "GaloyApp"

const RootComponent = () => <App />

AppRegistry.registerComponent(APP_NAME, () => RootComponent)
