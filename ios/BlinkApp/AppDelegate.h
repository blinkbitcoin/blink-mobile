#import <UIKit/UIKit.h>

@class RCTReactNativeFactory;

@interface AppDelegate : UIResponder <UIApplicationDelegate>

/// The scene's window (see SceneDelegate), kept here for libraries that look it up on the
/// app delegate.
@property (nonatomic, strong, nullable) UIWindow *window;

/// Created at launch; SceneDelegate starts React Native with it in the scene's window.
@property (nonatomic, strong, nonnull) RCTReactNativeFactory *reactNativeFactory;

@end
