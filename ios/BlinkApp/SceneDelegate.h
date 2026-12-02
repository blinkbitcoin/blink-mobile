#import <UIKit/UIKit.h>

/// The UIKit scene lifecycle, which an app built with the iOS 27 SDK needs to launch:
/// the scene owns the window React Native renders into, and receives the deep links.
@interface SceneDelegate : UIResponder <UIWindowSceneDelegate>

@property (nonatomic, strong, nullable) UIWindow *window;

@end
