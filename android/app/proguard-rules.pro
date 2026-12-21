# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Add any project specific keep options here:

-keep class com.facebook.hermes.unicode.** { *; }
-keep class com.facebook.jni.** { *; }
-keep public class com.horcrux.svg.** {*;}

# GeeTest SDK has already been obfuscated, please do not obfuscate it again
-dontwarn com.geetest.sdk.**
-keep class com.geetest.sdk.**{*;}

-keep class com.swmansion.reanimated.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# react-native-config reads these values via reflection on the app BuildConfig.
# Without this keep, R8 strips BREEZ_API_KEY/SPARK_TOKEN_IDENTIFIER
# from release builds and Config.* resolves to null (self-custodial wallet goes "offline").
-keep class com.galoyapp.BuildConfig { *; }

-keep public class com.shopify.reactnative.skia.* {*;}

# inapp browser
-keepattributes *Annotation*
-keepclassmembers class ** {
  @org.greenrobot.eventbus.Subscribe <methods>;
}
-keep enum org.greenrobot.eventbus.ThreadMode { *; }

-dontwarn com.samsung.** 
-keep class com.samsung.** { *; }

# compileSdk 37 (React Native 0.88) no longer declares the deprecated
# android.hardware.fingerprint.FingerprintManager API. Only
# react-native-fingerprint-scanner's legacy path (fingerprintidentify) references
# it, and that path runs only below API 23; minSdkVersion is 26, so it never runs.
# The supported path is androidx.biometric.BiometricPrompt.
-dontwarn android.hardware.fingerprint.FingerprintManager
-dontwarn android.hardware.fingerprint.FingerprintManager$AuthenticationCallback
-dontwarn android.hardware.fingerprint.FingerprintManager$CryptoObject

# Firebase Analytics references the ad libraries build.gradle excludes. Their classes are
# missing on purpose, and without these R8 stops the release build on the references.
-dontwarn androidx.privacysandbox.ads.**
-dontwarn com.google.android.gms.ads.identifier.**
