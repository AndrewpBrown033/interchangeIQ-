# InterchangeIQ iOS (Xcode)

This Capacitor 8 project builds **two separate iOS apps** from the same codebase so coaches can install both side-by-side on the same iPhone/iPad:

| App Name | Scheme in Xcode | Bundle ID | Opens After Login |
|---|---|---|---|
| **InterchangeIQ-Gameday** | `InterchangeIQ-Gameday` (target `App`) | `com.interchangeiq.app` | Game Management |
| **InterchangeIQ-Training** | `InterchangeIQ-Training` (target `Training`) | `com.interchangeiq.training` | Training Portal |

## Project layout

```
ios/
├── App/
│   ├── App.xcodeproj
│   │   └── xcshareddata/xcschemes/
│   │       ├── InterchangeIQ-Gameday.xcscheme
│   │       └── InterchangeIQ-Training.xcscheme
│   ├── App/
│   │   ├── AppDelegate.swift
│   │   ├── AppViewController.swift    ← injects bundle ID & flavor before JS loads
│   │   ├── AppleBiometricsPlugin.swift ← Face ID / Touch ID + per-app Keychain storage
│   │   ├── AppleFitnessPlugin.swift   ← HealthKit workout sync
│   │   ├── Info.plist
│   │   └── public/                    ← synced once via `npm run cap:sync`
│   └── CapApp-SPM/
└── debug.xcconfig
```

## Build on a Mac

### 1. Prerequisites
- Xcode (App Store)
- Node.js 20+
- Apple ID (Team) for signing

### 2. Sync web assets into iOS

```bash
cd /path/to/interchangeIQ-
npm install
npm run cap:sync
npm run cap:open-ios
```

### 3. In Xcode
1. In **Signing & Capabilities**, select your **Team** on **both** targets:
   - **App** (`com.interchangeiq.app`, display name `InterchangeIQ-Gameday`)
   - **Training** (`com.interchangeiq.training`, display name `InterchangeIQ-Training`)
2. Confirm **HealthKit** is enabled on each target for Apple Fitness sync.
3. Choose either **`InterchangeIQ-Gameday`** or **`InterchangeIQ-Training`** in Xcode's top scheme selector, pick your iPhone/Simulator, and press **Run (⌘R)**.

Because they use distinct bundle IDs (`com.interchangeiq.app` and `com.interchangeiq.training`), both apps install side-by-side with isolated Face ID Keychain credentials while syncing squad data through the same Firebase project.
