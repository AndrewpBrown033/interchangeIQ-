# InterchangeIQ

**AFL coaching, matchday management & training design platform.**

InterchangeIQ is a unified suite for Australian Rules Football coaches, managers, players, and parents. It combines live match operations, player development tracking, tactical drill design, and squad communications in one authenticated product.

---

## Product portals

| Portal | Path | Audience | Core capabilities |
|--------|------|----------|-------------------|
| **Game Management** | `/app` | Coaches, assistants, managers | Magnetic lineups, live rotations & timers, scoring, junior equal-game-time rules, squad roster, game history |
| **Training Planner** | `/training` | Coaches | Tactical drill studio (animated diagrams), drill library, session plans, practice timer, player growth & skill rubrics |
| **Team Portal** | `/portal` | Coaches, players, parents | Chat channels, match/training calendar, RSVPs, call-outs & tasks |

Entry point is the **App Chooser** (`/`), which routes into the three portals after sign-in.

---

## Tech stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, Motion, Lucide
- **Backend:** Express (`server.ts`) + Firebase Cloud Functions
- **Data:** Cloud Firestore, Firebase Auth
- **Mobile:** Capacitor 8 (iOS project under `ios/`)
- **AI:** Gemini, Anthropic Claude, OpenAI, OpenRouter (configurable in Admin)
- **Package manager:** npm (lockfile present; `bun.lock` also in repo)

---

## Prerequisites

- Node.js **20+**
- A Firebase project (Hosting + Functions + Firestore + Auth)
- Optional: Capacitor CLI / Xcode for iOS builds

---

## Environment variables

Copy `.env.example` to `.env` (or configure secrets in your host):

```bash
# Required for Gemini AI API calls
GEMINI_API_KEY="..."

# OpenRouter multi-model engine
OPENROUTER_API_KEY="sk-or-v1-..."

# Optional dedicated key for vision / image scan (lineup, whiteboard, scorecard)
OPENROUTER_IMAGE_API_KEY="sk-or-v1-..."

# Public URL of the deployed app (OAuth callbacks, self-links)
APP_URL="https://your-host.example"
```

Additional keys (Anthropic, SMTP / MailerSend, etc.) can be managed in-app under **Admin → Jarvis / Notification settings** and are stored per deployment rather than only in `.env`.

Firebase client config lives in the app’s Firebase initialization (`src/lib/firebase.ts` and related config files). Do not commit real service-account keys.

---

## Local development

```bash
# Install dependencies
npm install

# Cloud Functions dependencies (separate package)
npm --prefix functions install

# Start the full app (Express + Vite)
npm run dev

# Typecheck
npm run lint

# Unit tests
npm test

# Production build (client + bundled server)
npm run build
npm start
```

### Useful scripts

| Script | Purpose |
|--------|---------|
| `npm run dev` | Local dev server (`tsx server.ts`) |
| `npm run build` | Vite client build + esbuild server bundle |
| `npm start` | Run production server from `dist/server.cjs` |
| `npm run lint` | `tsc --noEmit` |
| `npm test` | Vitest unit tests |
| `npm run test:watch` | Vitest watch mode |
| `npm run cap:sync` | Build + `npx cap sync` |
| `npm run cap:open-ios` | Open the iOS project in Xcode |

---

## Project layout (high level)

```
├── src/
│   ├── App.tsx                 # Game Management shell & state
│   ├── AppChooser.tsx          # Portal selector
│   ├── PortalApp.tsx           # Team Portal
│   ├── TrainingPlannerApp.tsx  # Training Planner
│   ├── components/             # Screens & feature UI
│   ├── lib/firebase.ts         # Auth + Firestore client
│   ├── utils/
│   │   ├── accessControl.ts    # Portal / feature permissions
│   │   ├── interchangeIQRubric.ts
│   │   └── aflPositionalRubric.ts
│   ├── types.ts
│   └── constants.ts
├── functions/                  # Firebase Cloud Functions (Express API)
├── ios/                        # Capacitor iOS shell
├── server.ts                   # Node Express entry (dev + prod)
├── firestore.rules
└── firebase.json
```

---

## Roles & access

Access is driven by `UserProfile.role`, optional `allowedPortals` / `allowedFeatures`, and team flags:

| Role | Default portals |
|------|-----------------|
| Admin | app, training, portal |
| Coach / Head Coach / Assistant Coach | app, training, portal |
| Manager | app, portal |
| Player / Parent / Provisional | portal |

Logic lives in `src/utils/accessControl.ts` and is covered by unit tests.

Firestore rules scope `teams/{teamId}` and portal subcollections to users whose profile lists that team (or Admins). See comments in `firestore.rules` for invite-flow caveats and follow-ups.

---

## Deploy

Merges to `main` / `master` trigger `.github/workflows/firebase-hosting-merge.yml`:

1. `npm install` + functions install  
2. Build client and functions  
3. Deploy Functions and Firebase Hosting (`projectId: interchangeiq`)

Requires the `FIREBASE_SERVICE_ACCOUNT_INTERCHANGEIQ` secret.

---

## Testing

Unit tests use **Vitest** and target pure helpers first:

- `src/utils/__tests__/accessControl.test.ts`
- `src/utils/__tests__/interchangeIQRubric.test.ts`

```bash
npm test
npm run test:watch
```

Add further coverage for rotation math, drill sanitize/parse, and Firestore rules (emulator) as the next step.

---

## Version

App version is defined in `src/constants.ts` (`APP_VERSION`) and exposed in package.json (`1.6.0` at time of this README).

---

## License

Private repository. All rights reserved.
