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

## Documentation

This project keeps two living engineering docs, updated as the build continues:

- **[Decision Log](docs/decision-log.html)** — every technical decision made and why, including findings from researching existing offline-LLM apps (PocketPal, Private LLM, MLC Chat, and others)
- **[Build Log](docs/build-log.html)** — the full build process: environment setup, every bug hit and how it was diagnosed, and every round of automated and manual testing

Open either file directly in a browser after cloning — they're self-contained HTML, no build step needed.

## Status

Download → load → chat → stream → context-tracking all work end to end, verified both manually and via automated testing in the iOS Simulator. Not yet done: physical-device testing, the Balanced/Best Quality tiers haven't been download-tested, and context summarization (the v1.1 fast-follow) hasn't been started.
