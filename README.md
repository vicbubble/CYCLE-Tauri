# Cycle for Windows

A minimalist, highly opinionated Pomodoro timer built explicitly for Windows. **Cycle** forces you to balance deep work and true rest by actively managing your window focus, detecting idle time natively, and hiding all distractions behind a sleek HUD layout.

> **Note:** This project is heavily inspired by the beautiful [Cycle app for macOS](https://github.com/vicbubble/CYCLE) (originally a Swift app). This is a completely independent, ground-up rewrite using Tauri (React + Rust) specifically designed to bring the same level of aesthetic polish and uncompromising productivity to Windows.
>
> 🤖 **AI Collaboration:** This project was developed through a collaborative pair-programming process between the user and an AI coding agent (**Antigravity**).

## ✨ Features

- **Fluid Compact HUD:** The UI automatically snaps between a full-featured dashboard with session logs and a distraction-free compact "HUD" mode when the window is resized below 400px.
- **Aggressive Focus Enforcement:** Cycle doesn't just play a sound when your break is up. It uses native Windows APIs to forcefully pull the window to the front and lock it `Always On Top` until you explicitly acknowledge it.
- **True Idle Detection (AFK tracking):** Leveraging the Windows `GetLastInputInfo` API, Cycle halts your work timer if you haven't moved the mouse or typed for your designated AFK duration, automatically discarding "fake" work time and dropping you into Rest mode.
- **Session Persistence:** All work/rest cycles are saved persistently in a local `SessionLog.json` so you never lose track of your daily minutes, even if you restart the app.
- **Dynamic HUD Feedback:** The background subtly flashes vibrant warnings if you push a work session entirely too long ("overheat").

## 🛠 Tech Stack

- **Frontend:** React, TypeScript, TailwindCSS, Framer Motion
- **Backend/Desktop API:** Tauri, Rust
- **Native Integrations:** `winuser` standard Windows APIs for true idle tracking and hardware-level window foreground injection.

## 🚀 Getting Started

### Prerequisites
- Node.js (v18+)
- Rust (`rustup` installer)
- [Tauri Dependencies](https://tauri.app/v1/guides/getting-started/prerequisites) (C++ Build Tools for Windows)

### Installation

1. Clone this repository to your local machine:
   ```bash
   git clone https://github.com/vicbubble/CYCLE-Tauri.git
   cd CYCLE-Tauri/cycle-windows
   ```

2. Install NPM dependencies:
   ```bash
   npm install
   ```

3. Run in Development Mode:
   ```bash
   npm run tauri dev
   ```

4. Build the final `.exe` and `.msi` installers:
   ```bash
   npm run tauri build
   ```
   *The installers will be placed in `src-tauri/target/release/bundle/`.*

## ⚙️ Configuration

Cycle's core parameters can be edited via the minimalist `Settings` modal on the main screen:
- **Work Limit:** Target minutes for a focus block. 
- **Rest Min:** The minimum amount of rest required before the app allows the next work block.
- **AFK Trigger:** After how many minutes of absolute inactivity the app considers you "Away From Keyboard", discarding the idle block.

## 📜 License

[MIT License](LICENSE)
