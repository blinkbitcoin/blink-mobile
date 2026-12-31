package com.galoyapp

import android.app.Application
import android.util.Log
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.facebook.react.internal.featureflags.ReactNativeFeatureFlags
import com.facebook.react.internal.featureflags.ReactNativeFeatureFlagsOverrides_RNOSS_Stable_Android
import com.facebook.react.internal.featureflags.ReactNativeFeatureFlagsProvider

/**
 * React Native's own stable flags, with view preallocation off. Preallocating a view can race with
 * the commit that creates and flattens it, and a later removal then crashes the app with "Unable to
 * find parentView for tag" (facebook/react-native#60018). Drop this once the app is on a React
 * Native release with the fix, facebook/react-native#60019.
 */
private class AppFeatureFlags :
  ReactNativeFeatureFlagsProvider by ReactNativeFeatureFlagsOverrides_RNOSS_Stable_Android() {
  override fun disableViewPreallocationAndroid(): Boolean = true
}

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Packages that cannot be autolinked yet can be added manually here, for example:
          // add(MyReactNativePackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
    // loadReactNative sets the stable flags itself and a plain override() only works once, so
    // they are replaced here, before the React host exists and reads them.
    val flagsReadEarly = ReactNativeFeatureFlags.dangerouslyForceOverride(AppFeatureFlags())
    if (flagsReadEarly != null) {
      Log.w("MainApplication", "Feature flags read before the override: $flagsReadEarly")
    }
  }
}
