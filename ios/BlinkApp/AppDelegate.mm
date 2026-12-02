#import "AppDelegate.h"
#import "Firebase.h"

#import <RCTDefaultReactNativeFactoryDelegate.h>
#import <RCTReactNativeFactory.h>
#import <React/RCTBundleURLProvider.h>
#import <ReactAppDependencyProvider/RCTAppDependencyProvider.h>

/// Tells React Native where the JS bundle lives: Metro in debug, the embedded bundle in release.
@interface ReactNativeDelegate : RCTDefaultReactNativeFactoryDelegate
@end

@implementation ReactNativeDelegate

- (NSURL *)sourceURLForBridge:(RCTBridge *)bridge
{
  return [self bundleURL];
}

- (NSURL *)bundleURL
{
#if DEBUG
  return [[RCTBundleURLProvider sharedSettings] jsBundleURLForBundleRoot:@"index"];
#else
  return [[NSBundle mainBundle] URLForResource:@"main" withExtension:@"jsbundle"];
#endif
}

@end

@interface AppDelegate ()

@property (nonatomic, strong) ReactNativeDelegate *reactNativeDelegate;

@end

@implementation AppDelegate

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions
{
  [FIRApp configure];

  // RCTReactNativeFactory replaces the deprecated RCTAppDelegate base class
  // (React Native 0.88): it owns React Native and creates the root view.
  ReactNativeDelegate *delegate = [ReactNativeDelegate new];
  delegate.dependencyProvider = [RCTAppDependencyProvider new];
  self.reactNativeDelegate = delegate;
  self.reactNativeFactory = [[RCTReactNativeFactory alloc] initWithDelegate:delegate];

  // The window, React Native's start and deep links belong to the scene (SceneDelegate):
  // an app built with the iOS 27 SDK does not launch without the UIKit scene lifecycle.

  return YES;
}

@end
