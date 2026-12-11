{
  description = "Blink Mobile dev environment";

  inputs = {
    nixpkgs.url = "github:nixos/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
    android.url = "github:tadfisher/android-nixpkgs";
    ruby-nix.url = "github:bobvanderlinden/nixpkgs-ruby";
    ruby-nix.inputs.nixpkgs.follows = "nixpkgs";
  };

  outputs = {
    self,
    nixpkgs,
    flake-utils,
    android,
    ruby-nix,
  }:
    {
      overlay = final: prev: {
        inherit (self.packages.${final.system}) android-sdk;
      };
    }
    // flake-utils.lib.eachSystem ["aarch64-darwin" "x86_64-darwin" "x86_64-linux"] (
      system: let
        inherit (nixpkgs) lib;
        pkgs = import nixpkgs {
          inherit system;
          overlays = [
            self.overlay
            ruby-nix.overlays.default
          ];
        };

        nativeBuildInputs = with pkgs;
          [
            node-gyp
            # Node 25+ no longer ships corepack. This pnpm switches itself to the
            # version package.json's packageManager field pins (the pnpm 12 CI
            # installs from .mise.toml).
            pnpm
            # typos, gitleaks and the CI linters run through mise at the versions
            # .mise.toml and shared-workflows pin
            mise
            jdk17
            # E2E flows (.maestro/), at the release shared-workflows' E2E job installs:
            # MAESTRO_VERSION and MAESTRO_SHA256 in @blinkbitcoin/app-tooling's
            # versions.json. __tests__/tooling/maestro-pin.spec.ts keeps the two in step.
            (maestro.overrideAttrs (_: rec {
              version = "2.12.0";
              src = fetchurl {
                url = "https://github.com/mobile-dev-inc/maestro/releases/download/cli-${version}/maestro.zip";
                sha256 = "a6044a84542f522f434c5dc3d609e60c7446d423f3ed1b2ae513f5c48663ec5e";
              };
            }))
            alejandra
            gnumake
            docker-compose
            shellcheck
            shfmt
            vendir
            jq
            ytt
            # Screenshots of the user stories (`pnpm stories:import`) are LFS objects
            git-lfs

            # Overlays
            android-sdk
            # Node 26 for the shell only. An overlay (nodejs = nodejs_26) would also swap
            # the Node every other package is built with, so none of them (mise among
            # them) would match cache.nixos.org and each would compile from source.
            nodejs_26
            # Keep in step with .ruby-version and ruby in .mise.toml.
            pkgs."ruby-3.3.12"
            bundler
            scrcpy

            # Fix for `unf_ext` build issue
            gcc
          ]
          ++ lib.optionals stdenv.isDarwin [
            cocoapods
            watchman
            apple-sdk
            # macOS's own tar for CocoaPods, ahead of the GNU tar stdenv puts on PATH.
            # Firebase's pod archives are packed on a Mac and carry AppleDouble `._*`
            # entries: bsdtar folds them into extended attributes, GNU tar writes them
            # out as files, so the archive no longer unpacks to one folder, CocoaPods
            # does not flatten it, and the pod (FirebaseAnalytics, GoogleAppMeasurement)
            # installs empty. CI runs pod install outside Nix, with this same tar.
            (writeShellScriptBin "tar" ''exec /usr/bin/tar "$@"'')
          ];
      in {
        packages = {
          android-sdk = android.sdk.${system} (sdkPkgs:
            with sdkPkgs;
              [
                build-tools-36-0-0
                build-tools-37-0-0
                cmdline-tools-latest
                emulator
                platform-tools
                platforms-android-36
                platforms-android-37-0
                ndk-27-3-13750724
                cmake-3-22-1
              ]
              ++ lib.optionals (system == "aarch64-darwin") [
                system-images-android-36-google-apis-arm64-v8a
                system-images-android-36-google-apis-playstore-arm64-v8a
              ]
              ++ lib.optionals (system == "x86_64-darwin" || system == "x86_64-linux") [
                system-images-android-36-google-apis-x86-64
                system-images-android-36-google-apis-playstore-x86-64
              ]);
        };

        devShells.default = pkgs.mkShell {
          inherit nativeBuildInputs;

          ANDROID_HOME = "${pkgs.android-sdk}/share/android-sdk";
          ANDROID_SDK_ROOT = "${pkgs.android-sdk}/share/android-sdk";
          JAVA_HOME = pkgs.jdk17.home;
          LD_LIBRARY_PATH = "${pkgs.stdenv.cc.cc.lib}/lib";

          shellHook = ''
            # Maestro (E2E) sends anonymous usage analytics unless told not to
            export MAESTRO_CLI_NO_ANALYTICS=1

            # Check if the AVD already exists
            if ! avdmanager list avd -c | grep -q Pixel_API_36; then
              # Determine ABI based on system architecture and create Pixel_API_36 Android Device
              if [ "${pkgs.stdenv.targetPlatform.system}" = "aarch64-darwin" ]; then ARCH="arm64-v8a"; else ARCH="x86_64"; fi
              echo no | avdmanager create avd --force -n Pixel_API_36 --abi "google_apis_playstore/$ARCH" --package "system-images;android-36;google_apis_playstore;$ARCH" --device 'pixel_8'
            fi

            # The Xcode this project builds with (React Native 0.88 + Xcode 27 needs the
            # react-native-nitro-modules patch in pnpm-workspace.yaml). The shell finds the
            # installed Xcode with this build number and uses it for this session only
            # (DEVELOPER_DIR); it never installs or switches the system-wide Xcode.
            XCODE_VERSION="27.2"
            XCODE_BUILD="27B52"

            # Fix clang for XCode builds
            export PATH=$(echo $PATH | tr ':' '\n' | grep -v clang | paste -sd ':' -)

            if [[ $(uname) == "Darwin" ]]; then
              # XCode needs to find this Node binary
              echo "export NODE_BINARY=\"$(which node)\"" > ios/.xcode.env.local

              XCODE_APP=""
              for app in /Applications/Xcode*.app; do
                if [ "$(/usr/libexec/PlistBuddy -c 'Print :ProductBuildVersion' "$app/Contents/version.plist" 2>/dev/null)" = "$XCODE_BUILD" ]; then
                  XCODE_APP="$app"
                  break
                fi
              done

              if [ -n "$XCODE_APP" ]; then
                export DEVELOPER_DIR="$XCODE_APP/Contents/Developer"
                export PATH="$DEVELOPER_DIR/Toolchains/XcodeDefault.xctoolchain/usr/bin:$DEVELOPER_DIR/usr/bin:$PATH"
              else
                echo -e "\e[1;33m================================================\e[0m"
                echo -e "\e[1;33mXcode $XCODE_VERSION ($XCODE_BUILD) is not installed in /Applications.\e[0m"
                echo -e "\e[1;33mInstall it with xcodes 2.x (Homebrew; the nixpkgs xcodes cannot sign in to Apple):\e[0m"
                echo -e "\e[1;32m  brew install xcodes && xcodes install $XCODE_VERSION --experimental-unxip\e[0m"
                echo -e "\e[1;33miOS builds use the system Xcode until then: $(xcode-select -p)\e[0m"
                echo -e "\e[1;33m================================================\e[0m"
              fi
            fi

            # Check and install Rosetta 2 on macOS to enable emulator support
            if [[ $(uname) == "Darwin" ]]; then
              processor_brand=$(/usr/sbin/sysctl -n machdep.cpu.brand_string)
              if [[ "$processor_brand" == *"Apple"* ]]; then
                echo "Apple Processor is present..."
                check_rosetta_status=$(/usr/bin/pgrep oahd)
                rosetta_folder="/Library/Apple/usr/share/rosetta"

                if [[ -n $check_rosetta_status ]] && [[ -e $rosetta_folder ]]; then
                  echo "Rosetta is installed... no action needed"
                else
                  echo "Rosetta is not installed... installing now - It is needed for running the application in a virtual emulator on your MacOS with Apple Silicon, read more here: https://developer.apple.com/documentation/apple-silicon/about-the-rosetta-translation-environment"
                  sudo /usr/sbin/softwareupdate --install-rosetta --agree-to-license
                  if /usr/bin/pgrep oahd >/dev/null 2>&1 ; then
                      echo "Rosetta is now installed"
                  else
                      echo "Rosetta installation failed"
                      exit 1
                  fi
                fi
              else
                echo "Apple Processor is not present... Rosetta is not needed"
              fi
            fi
          '';
        };
      }
    );
}
