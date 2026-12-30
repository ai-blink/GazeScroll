# GazeScroll

> **Scroll any Windows app by hovering a button — no mouse wheel and no click required.**
>
> A lightweight, always-on-top remote for Windows 11, designed especially for eye tracking and other limited-input environments.

[![Platform](https://img.shields.io/badge/Windows-11-0078D4)](#requirements)
[![Interface languages](https://img.shields.io/badge/UI-7%20languages-1f6feb)](#features)

<p align="center">
  <strong>[English]</strong> · <a href="README.ko.md">[한국어]</a> · <a href="README.zh-CN.md">[简体中文]</a> · <a href="README.ja.md">[日本語]</a>
</p>

![GazeScroll demo — hovering over a button scrolls the app underneath](assets/hero.gif)

---

## What is GazeScroll?

GazeScroll places a small floating control on your screen. Hover the mouse pointer over its ▲ or ▼ button for a moment, and the application behind the button scrolls automatically.

It is a transparent, click-through overlay, so it can work above Chrome, Notepad, terminals, KakaoTalk, and many other Windows applications without blocking them or taking focus away.

No mouse wheel. No physical click.

## Who is it for?

- **People who have difficulty using a mouse wheel, keyboard, or physical mouse controls** — including people using eye-tracking input, gaze mice, or other accessibility devices. GazeScroll lets you scroll using pointer movement alone.
- **People who scroll repeatedly while working** — it can reduce repeated wheel and click actions during long sessions with documents, websites, and other scrollable content.

## Why is it intentionally simple?

- **No learning curve** — ▲ and ▼ buttons are immediately understandable.
- **Visible dwell feedback** — a progress indicator fills while you hover, so you can see when an action is about to trigger.
- **A focused three-tab settings panel** — only the controls you actually need.

GazeScroll aims to offer a lighter, more direct alternative to complex accessibility tools.

## Demo

![Hover over a button to scroll](assets/dwell.gif)

| Appearance settings | Choose which windows to attach to |
| :--: | :--: |
| ![Appearance settings](assets/settings.png) | ![Attached-window allow list](assets/winlist.png) |

## Features

- **Hover-to-scroll** — hold the pointer over a button for a configurable dwell time to scroll. Physical clicking is not required.
- **Click mode** — available when you prefer an immediate action. The click also reaches the window behind the button.
- **Attach to a window** — when turned on, the button group follows a target window as it moves or resizes. Choose from eight anchor positions. Off by default.
- **Window filter** — work in all windows, only in selected applications, or in all except selected applications. An empty list means all windows.
- **Custom appearance** — button size, circle/rounded/square shapes, four dwell-indicator styles, seven colors each for the background, gauge, text, and border, border width, and opacity.
- **Seven interface languages** — Korean, English, Japanese, Simplified Chinese, Traditional Chinese, Hindi, and Spanish.
- **Does not interrupt your work** — stays in the system tray and on top without taking focus from the application you are using. Only edit mode takes keyboard focus, so that you can type numbers in the settings.

## Requirements

- Windows 11
- Administrator rights. `GazeScroll.exe` always starts as administrator so that it can also scroll elevated applications, such as some phone remote-control tools. Depending on your Windows settings, an approval prompt (UAC) appears each time it starts.

## Installation

1. Download `GazeScroll-<version>-win.zip` from [Releases](https://github.com/ai-blink/GazeScroll/releases).
2. Extract the ZIP archive.
3. Run `GazeScroll.exe`.

No installation is required.

> If the administrator approval prompt appears, approve it. You do not need to choose “Run as administrator” yourself. See [How it works](#how-it-works) for details.

## How to use it

| What you want to do | How |
| --- | --- |
| **Scroll** | Hover over a button for **700 ms** (default) to trigger it. Keep hovering to repeat scrolling. |
| **Open settings or move buttons** | Press **Alt+E**, or hover over the on-screen **🔑 edit button** for three seconds (default). Changes are saved as you make them. Select **Done** to return to normal mode. |
| **Show or hide GazeScroll** | Press **Alt+F12**, or click the tray icon. |
| **Exit** | Hover over the on-screen **⏻ button** for three seconds, or right-click the tray icon and select **Quit**. In click mode, 🔑 and ⏻ also work by hovering, not clicking. |

You can change the interaction method in Settings:

- **Dwell** or **Click**
- **Single** or **Repeat**
- Scroll delivery method and dwell duration

Settings are saved at:

```text
%APPDATA%\gazescroll\gazescroll\settings.json
```

To restore every setting to its default, quit GazeScroll and delete this file. The ▲ and ▼ buttons return to the bottom center of the screen. To reset only the button positions, choose **Reset button positions** on the **Behavior** tab.

## Settings

Open Edit mode to access three settings tabs:

- **Behavior** — `Dwell`/`Click`, `Single`/`Repeat`, scroll method (`Real wheel` by default, `Chrome`, or `Classic`), dwell time, repeat interval, scroll amount, the hover time for 🔑, and button position reset.
- **Style** — UI language, button size and shape, dwell indicator style, colors, border, and opacity.
- **Attach** — turn attachment on or off, select an eight-way anchor position, and choose the window filter (`All`, `Allow`, or `Block`) and its application list.

The **✉ Contact** button opens an About dialog with app details, author information, license information, and contact details.

<details>
<summary><strong>How it works</strong></summary>

### Different applications receive scroll input differently

Global scrolling is not one-size-fits-all. GazeScroll does not detect the type of application. You choose one of three methods in the settings; if an application does not scroll, try another method.

| Method | Best for | Implementation |
| --- | --- | --- |
| **Real wheel** (default) | Most applications, including phone remote-control apps | Sends a real OS wheel event with `SendInput` to the window under the pointer |
| **Chrome** | Chromium applications such as Chrome, Edge, and Electron apps | Sends `WM_MOUSEWHEEL` with `PostMessage` to the top-level window |
| **Classic** | Classic Win32 apps such as Notepad, terminals, and KakaoTalk | Sends `WM_MOUSEWHEEL` with `PostMessage` to the deepest child control |

- Chromium applications generally ignore a synthetic wheel message sent to a child control, but accept it on the top-level window.
- Classic Win32 applications often process scroll messages in their deepest child control.
- `Real wheel` does not move the pointer. Because the overlay is click-through, the GazeScroll button must be positioned over the target window’s content. Window attachment, when turned on, keeps it there automatically.
- `Chrome` and `Classic` send to the last foreground window GazeScroll remembered, wherever the button is. The overlay itself, the taskbar, and the desktop are not remembered, and the target does not change while the left mouse button is held.
- The window filter applies to all three methods. `Real wheel` checks the window under the pointer.

### Hover detection

Outside edit mode, the overlay stays click-through so wheel input reaches the app below it. Since a non-focusable Electron window cannot rely on normal mouse-move events, GazeScroll polls the global cursor position every 50 ms and performs hover/dwell detection from that position.

The window starts with `focusable: false` and `showInactive()`, so it does not take focus or foreground status. It becomes focusable only in edit mode, to accept number input.

### Project structure

```text
src/
  main/index.ts             Overlay window, tray, global shortcuts, IPC, cursor and target-window polling
  main/input.ts             koffi Win32 FFI: scrolling, key input, cursor reads, window enumeration
  main/target-rules.ts      Target-window rules (filter, taskbar, and desktop)
  main/settings.ts          Settings types, defaults, loading, and saving
  main/settings-core.ts     Settings validation and safe file writing
  preload/index.ts          contextBridge IPC API (window.api)
  renderer/src/main.ts      Button UI, dwell/click detection, attachment, settings panel, About dialog
  renderer/src/style.css    Button, gauge, panel, and visual styles
  shared/i18n.ts            Shared localization dictionary for main and renderer
  shared/layout.ts          Button placement calculations
  shared/press-tracker.ts   Click detection for click mode
  shared/number-input.ts    Number-field parsing for the settings panel
```

The renderer never imports main-process modules directly. It communicates only through the preload `window.api` IPC bridge. `input.ts` remains pure Win32 FFI code without Electron dependencies.

### Packaging

```bash
npm run dist
# Output: dist-release/GazeScroll-<version>-win.zip
```

The release uses a ZIP target because portable Windows executables cannot reliably embed the requested elevation level. Native `koffi` bindings must remain unpacked from ASAR.

### Known limitations

- **Multiple monitors:** The buttons appear only on the primary monitor. They cannot follow a window onto another monitor; they stay at the edge of the primary monitor instead.
- **Click mode in Chromium apps:** Chromium can reject synthetic wheel input while it handles the click, so GazeScroll cannot reliably provide both click-through behavior and scrolling in this case. The primary dwell mode works normally.
- **Lock screen and administrator approval prompt:** When Windows does not let GazeScroll read the pointer position, as on these screens, dwelling and scrolling stop until you return.
- **Development mode:** `npm run dev` does not request administrator rights. Unless you start it from an elevated terminal, Windows UIPI may block input to elevated apps.

</details>

## Development

```bash
npm install
npm run dev       # Start electron-vite development mode
npx tsc --noEmit  # Type-check
npm test          # Unit tests (opens no windows)
npm run build     # Production build
npm run dist      # Create the release ZIP
```

## License

**Free for personal use only.** Individuals may use this software free of charge for personal, non-commercial purposes.

Use by or on behalf of a company, organization or client, any commercial use, redistribution or sale, and modifying or publishing derivative works require the author's permission. Please email [ikseon@blinklabs.co.kr](mailto:ikseon@blinklabs.co.kr) to discuss. The source code is viewable for reference only.

Copyright © 2026 Ikseon Jang (BlinkLabs). All rights reserved. See [LICENSE](LICENSE). Versions released under the MIT License before 2026-10-15 remain available under the terms they were received under.

Contact: tia_access@naver.com
