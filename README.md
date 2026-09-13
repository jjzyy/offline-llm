# Offline LLM

A fully offline chat app for iOS — the LLM runs entirely on-device, with zero network calls needed once a model is downloaded. Built after a trip to Japan with frequent connectivity gaps and a lot of unanswered questions about language and culture in the moment.

## What it does

- **Three curated model tiers** — Fast & Light, Balanced, Best Quality — each with a plain-language tradeoff description, so you choose deliberately instead of inheriting one compromise.
- **Fully offline inference** — the only network call anywhere in the app is the one-time model download.
- **Multiple saved conversations**, persisted in on-device SQLite, with pagination so history never slows the app down as it grows.
- **A context-window manager that's honest about its limits**: a sliding-window prompt builder prunes old messages at clean boundaries (never mid-message), and a live context-usage indicator shows exactly how full the model's memory is — the specific fix for a "forgets/hallucinates mid-conversation" failure mode this project set out to avoid.

## Tech stack

| Layer | Choice |
|---|---|
| App framework | React Native (TypeScript) |
| On-device inference | [`llama.rn`](https://github.com/mybigday/llama.rn) (llama.cpp binding), GGUF models |
| Storage | SQLite (`react-native-sqlite-storage`) |
| Model downloads | `react-native-blob-util` |
| Navigation | React Navigation (native-stack) |

React Native was chosen specifically so app logic never requires writing Swift — see **[Why is this almost all TypeScript?](#why-is-this-almost-all-typescript)** below if that surprised you.

## Setup

Requires a Mac with Xcode. First-time environment setup:

```sh
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
sudo xcodebuild -license accept
brew install cocoapods watchman
xcodebuild -downloadPlatform iOS   # downloads an iOS Simulator runtime
```

Then, from the project root:

```sh
npm install
cd ios && pod install && cd ..
```

Metro (the JS bundler) needs to be running in its own terminal:

```sh
npx react-native start
```

With Metro running, in a second terminal:

```sh
npx react-native run-ios
```

To run on a physical iPhone instead of the Simulator: open `ios/OfflineLLM.xcworkspace` in Xcode, sign in with your Apple ID under Xcode → Settings → Accounts, select your iPhone as the build target under Signing & Capabilities, and run from there. First launch requires trusting the developer certificate on the phone (Settings → General → VPN & Device Management).

## Project structure

```
src/
  screens/        ConversationListScreen, ModelManagerScreen, ChatScreen
  services/
    modelCatalog.ts     curated model tiers (name, size, n_ctx, tradeoffs)
    modelStore.ts       download / delete / storage-footprint / RAM check
    db.ts               SQLite connection + schema
    conversationStore.ts  paginated CRUD over conversations & messages
    llama.ts            llama.rn wrapper (load model, stream completion)
    chatContext.ts       sliding-window prompt builder + usage tracking
  components/     ChatBubble, MessageInput, ModelListItem, ConversationListItem
  navigation/     RootNavigator
```

## Why is this almost all TypeScript?

GitHub's language breakdown for this repo is roughly 90% TypeScript, with small slivers of Kotlin, Ruby, Swift, and JavaScript. That's not a gap in the "real" (native/backend-style) work — it's what a React Native app's architecture actually looks like:

- **All of the plumbing lives in TypeScript.** The SQLite schema and paginated queries, the model-download and storage-management logic, the `llama.cpp` wrapper, the sliding-window context-pruning algorithm — that *is* the backend-shaped work, and in React Native it's written in the same language as the UI, not a separate server language. There's no separate backend here to write, by design: everything runs on-device.
- **Swift (2.4%) is one file**: `ios/OfflineLLM/AppDelegate.swift`, generated once by the React Native CLI and never hand-modified. This matches the original design goal directly — avoid needing to write Swift for app logic.
- **Kotlin (3.2%) is two files** (`MainActivity.kt`, `MainApplication.kt`) from the same initial scaffold — and notably, they've never been built or run at all. This project is iOS-only for now (Android was explicitly deferred, not rejected); this is inert boilerplate sitting in the repo, not active code.
- **Ruby (2.8%)** is `Gemfile` + `ios/Podfile` — CocoaPods' dependency manifest format, declarative config rather than logic.
- **JavaScript (1.5%)** is a handful of config files that predate TypeScript by convention — `metro.config.js`, `babel.config.js`, `jest.config.js`, `index.js` (the one-line RN entry point), plus lint/format configs.

**What this will look like going forward**: expect TypeScript's share to grow, not shrink, as more screens and services get added — none of the planned work (the summarization fast-follow, storage/model-management UX, RAM warnings) requires touching native code. The Swift/Ruby slivers will stay essentially flat since they're boilerplate, not feature surface. Kotlin will either stay flat and unused or shrink to zero if the unused `android/` folder is ever removed to match the iOS-only decision. The only thing that would meaningfully grow the native-code share is writing a custom native module by hand — nothing currently planned needs that, since `llama.rn`, SQLite, and `react-native-blob-util` all ship their own native implementations as dependencies (which live in `node_modules`, excluded from this repo and from these language stats entirely).

## Documentation

This project keeps two living engineering docs, updated as the build continues:

- **[Decision Log](docs/decision-log.html)** — every technical decision made and why, including findings from researching existing offline-LLM apps (PocketPal, Private LLM, MLC Chat, and others)
- **[Build Log](docs/build-log.html)** — the full build process: environment setup, every bug hit and how it was diagnosed, and every round of automated and manual testing

Open either file directly in a browser after cloning — they're self-contained HTML, no build step needed.

## Status

Download → load → chat → stream → context-tracking all work end to end, verified both manually and via automated testing in the iOS Simulator. Not yet done: physical-device testing, the Balanced/Best Quality tiers haven't been download-tested, and context summarization (the v1.1 fast-follow) hasn't been started.
