# InterchangeIQ iOS (Xcode)

This is a **Capacitor 8** native shell. The Swift app loads the built web UI from `App/public`.

You do **not** need to invent a new Swift UI from scratch — the Xcode project is already under `ios/App/`.

## Project layout

```
ios/
├── App/
│   ├── App.xcodeproj          ← open this in Xcode
│   ├── App/
│   │   ├── AppDelegate.swift  ← Swift entry
│   │   ├── Info.plist
│   │   ├── Main.storyboard
│   │   ├── LaunchScreen.storyboard
│   │   ├── Assets.xcassets
│   │   ├── capacitor.config.json
│   │   └── public/            ← web build (from dist/ after cap sync)
│   └── CapApp-SPM/            ← Swift Package (Capacitor + plugins)
└── debug.xcconfig
```

| Setting | Value |
|---------|--------|
| Display name | InterchangeIQ |
| Bundle ID | `com.interchangeiq.app` |
| Min iOS | 15.0 |
| Swift | 5 |

## Build on a Mac

### 1. Prerequisites
- Xcode (App Store)
- Node.js 20+
- Apple ID (Team) for signing

### 2. From the repo root

```bash
cd /path/to/interchangeIQ-
git pull
npm install

# Build web app + copy into ios/App/App/public + update native plugins
npm run cap:sync

# Open Xcode
npm run cap:open-ios
```

### 3. In Xcode
1. Select the **App** target
2. **Signing & Capabilities** → enable *Automatically manage signing* → pick your **Team**
3. If the bundle ID is taken, change it (e.g. `com.yourname.interchangeiq`)
4. Choose a Simulator or your iPhone
5. Press **Run** (⌘R)

### 4. After every web/code change

```bash
npm run cap:sync
# then Run again in Xcode (or ⌘R)
```

## Archive for TestFlight

1. Destination: **Any iOS Device (arm64)**
2. **Product → Archive**
3. **Distribute App** → App Store Connect

Requires an Apple Developer Program membership.

## Notes

- Native Swift code is the Capacitor host (`AppDelegate.swift`, `AppViewController.swift`, `AppleFitnessPlugin.swift` + plugins). UI is the React app in `public/`.
- HealthKit (`App.entitlements`), Camera, Photo Library, and Location usage strings live in `Info.plist`.
- In Xcode **Signing & Capabilities**, confirm **HealthKit** is enabled for your Apple Developer Team so runs/walks sync with Apple Fitness.
- Do not hand-edit `CapApp-SPM/Package.swift` — Capacitor CLI manages it on `cap sync`.
