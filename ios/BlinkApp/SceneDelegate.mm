#import "SceneDelegate.h"

#import <RCTReactNativeFactory.h>
#import <React/RCTLinkingManager.h>

#import "AppDelegate.h"
#import "RNBootSplash.h"

@implementation SceneDelegate

- (void)scene:(UIScene *)scene
    willConnectToSession:(UISceneSession *)session
                 options:(UISceneConnectionOptions *)connectionOptions
{
  if (![scene isKindOfClass:[UIWindowScene class]]) {
    return;
  }
  AppDelegate *appDelegate = (AppDelegate *)UIApplication.sharedApplication.delegate;

  self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
  // Libraries that still look the window up on the app delegate find this one.
  appDelegate.window = self.window;

  // A deep link or universal link that launched the app arrives in the connection
  // options; React Native's scene entry point hands it to Linking.getInitialURL().
  [appDelegate.reactNativeFactory startReactNativeWithModuleName:@"BlinkApp"
                                                        inWindow:self.window
                                               initialProperties:@{}
                                               connectionOptions:connectionOptions];

  [RNBootSplash initWithStoryboard:@"BootSplash" rootView:self.window.rootViewController.view];
}

/// A deep link (blink:, lightning:, ...) while the app is running. React Native's
/// app-delegate variants do nothing in a scene app, so these are its scene methods.
- (void)scene:(UIScene *)scene openURLContexts:(NSSet<UIOpenURLContext *> *)URLContexts
{
  [RCTLinkingManager scene:scene openURLContexts:URLContexts];
}

/// A universal link (applinks:pay.blink.sv) while the app is running.
- (void)scene:(UIScene *)scene continueUserActivity:(NSUserActivity *)userActivity
{
  [RCTLinkingManager scene:scene continueUserActivity:userActivity];
}

@end
