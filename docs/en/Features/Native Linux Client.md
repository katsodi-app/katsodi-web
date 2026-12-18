---
title: "Native Linux Client"
type: feature
status: in-progress
created: 2026-12-07
updated: 2026-12-07
tags: [katsodi/feature, katsodi/desktop, katsodi/native, katsodi/linux]
---

# Native Linux Client

> English · [[docs/Features/Native Linux Client|Russian original]]

## Purpose
The same C++/Qt Quick Katsodi client as [[docs/en/Features/Native Desktop Client]], built for Linux from the same code with no fork. Screens, QML and strings are shared. System differences sit behind interfaces in `desktop/src/platform/`, and QML asks the `Platform` singleton "what can be done here" rather than "which system is this". The brief and every decision: LINUX_APP_SPEC.

## Users and roles
The same as the Windows client: guests, signed-in accounts, room roles from the server. The client grants nothing by itself.

## User scenarios
- Launch from the application menu (AppImage, Flatpak or a build): the same screens, palettes and languages.
- Sign-in is kept in the Secret Service (GNOME Keyring, KWallet, KeePassXC). Without one, the session lives only in memory, as on Windows without a store.
- A room with YouTube, VK, Twitch and others: the provider player is drawn inside the app window (Qt WebEngine), with menus and dialogs above the video.
- Subscription services: the tile says when the Widevine module from Google Chrome is needed or when the service refuses the player on Linux.
- Screen sharing: on X11 our own window list with previews; on Wayland a "Choose what to share…" button that opens the system picker (xdg-desktop-portal).
- Shared browser: a separate `katsodi-browser` process; members click and type just as with Windows.
- `katsodi://` links: a second launch hands the link to the open window (on Wayland together with the activation token).
- Settings → About: session and package type, "Copy details" for bug reports, an application-menu entry for the AppImage.

## Behaviour rules
- One instance per user: lock and socket in `$XDG_RUNTIME_DIR`, owner-only access.
- The Chromium sandbox is always on; release builds ignore user `QTWEBENGINE_CHROMIUM_FLAGS` and the debugging port.
- "Auto" mode treats a computer as low-end with ≤ 2 GiB (counting the cgroup limit), ≤ 2 threads, the power-saver profile or software rendering (llvmpipe).
- WSL (development only, `src/platform/WslGraphics.h`): with `/dev/dxg` present the app sets `GALLIUM_DRIVER=d3d12` itself (otherwise Mesa draws on the CPU with llvmpipe and players run at ~1 fps) and `QT_QPA_PLATFORM=xcb;wayland` (the WSLg compositor sends a 0×0 size for a maximized window and Qt on Wayland is disconnected with a protocol error). The person's own values of these variables always win; outside WSL nothing changes.
- "Reduce motion" follows the desktop setting live: the portal `reduced-motion` key, GNOME `enable-animations` or KDE `AnimationDurationFactor`.
- Updates: the AppImage downloads the new version, checks SHA-256 and the OpenPGP signature against the release key built into the app, and replaces the file. Flatpak and others only report the new version.

## Interface and states
- New strings (RU/EN) are in `src/lib/i18n.ts`, section `native`: `linuxShareChoose`, `shareWaylandHint`, `linuxServiceNeedsChrome`, `linuxServiceUnavailable`, `linuxBrowserTooSlow`, `linuxRegister`/`linuxUnregister`, `linuxUpdateManual`/`linuxUpdateStore`, `linuxAboutSession`, `linuxCopyDetails` and others. The `.desktop` and AppStream files take their texts from them too.
- The share-sound switch is visible only where sound can really be sent: `Platform.shareSoundAvailable`, currently off on Linux.

## Technical implementation
- **Platform layer.** `CredentialStoreSecret.cpp`: libsecret through dlopen; each call runs on its own thread and is cancelled after 20 s (the probe after 3 s), so a locked store with no prompter cannot hang the app. `SystemInfoLinux.cpp`: sysinfo, cgroup, portal, PowerProfileMonitor. `DiscordSockets.cpp`: `$XDG_RUNTIME_DIR`, Flatpak and Snap Discord, `$TMPDIR`, `/tmp`. `ShareSourcesX11.cpp`: window list through xcb (`_NET_CLIENT_LIST_STACKING`, rule in `x11Shareable`).
- **Player.** `WebPlayerChannel` speaks the same JSON protocol as the Windows helper, but in process. `qml/linux/WebPlayerView.qml` lives in the scene and is reparented to the room stage or the mini player (decision A-5). Shared helper rules moved to `src/provider-helper/HelperPolicy.*`.
- **Shared browser.** `src/browser-helper-linux/main.cpp`: off-screen WebEngine through `QQuickRenderControl` into an OpenGL framebuffer, JPEG frames in the Windows helper's protocol, synthesized mouse, wheel, keys (same Ctrl filter) and text, HelperPolicy network rules, uBlock Origin Lite through `extensionManager()`, a speed probe over the first 30 frames.
- **Build.** `tools/native.sh` (presets `linux-dev`/`linux-release`), `install-qt.py --host linux`, `install-livekit.py --host linux` (SHA-256 pinned), `install-appimage-tools.py`, `build-qtwebengine.sh` (H.264/AAC, decision E-2). `npm run native:*` picks Windows or Linux by itself.
- **Packages.** FHS install (`bin`, `lib`, `share`), `packaging/linux/` (`.desktop`, metainfo, AppArmor profile), `packaging/linux/appimage/build-appimage.sh`, `packaging/flatpak/watch.katsodi.Katsodi.yml` with every permission explained.
- **Server (A-11).** `/meta` → `update.platforms["linux-appimage-x86_64" | "-aarch64"]` from `NATIVE_UPDATE_LINUX_<ARCH>_*`. The Windows fields are unchanged: [[docs/en/Features/Native API Server]].

## Data and access
No new server data. Locally: the token in the Secret Service, settings in `~/.config/Katsodi/`, service sign-ins in `$XDG_DATA_HOME/Katsodi/accounts/`, temporary player and browser profiles in `$XDG_RUNTIME_DIR` with mode 0700, removed on exit.

## Security and privacy
Everything from the Windows client, plus: the Chromium sandbox is never silently turned off (on Ubuntu 24.04+ the AppImage needs the AppArmor profile from `share/katsodi/apparmor`), desktop processes are started without AppImage variables, the shared browser does not open the local network or this computer's addresses, and the AppImage accepts only a signed update.

## Acceptance criteria
See LINUX_APP_SPEC §14. Done and verified on 2026-12-07 (WSL2 Ubuntu 26.04, WSLg, Wayland, x86_64, `linux-dev` build):
- the app builds and runs on Wayland; home and settings render with fonts and posters;
- `tst_core`: 42 tests on Linux, all pass through `native.sh test` (in a private D-Bus with a temporary keyring); on Windows 41 tests (all but libsecret) pass after every change;
- new tests: Discord socket order, memory limit and KDE, X11 window filter, player rules, local-network refusal, a libsecret write/read/delete round trip, AppImage update parsing and signature check (a key made in the test; a tampered file is rejected);
- `katsodi-browser`: pages load, 37–57 frames per run, a click in a search field and typing "katsodi привет", refusal of `192.168.1.1` and `127.0.0.1`, no profile and no `QtWebEngineProcess` left after exit (run in a user namespace with uid ≠ 0: Chromium does not run as root with the sandbox);
- `cmake --install` into an FHS prefix; `desktop-file-validate` and `appstreamcli validate` pass; LiveKit is found through `$ORIGIN/../lib`;
- `/meta update.platforms`: website unit tests.

## Decisions (log)
- **2026-12-07, owner:** every recommendation of LINUX_APP_SPEC §3 (A-1 … F-1) accepted, including the ⚠ ones: A-1, A-2, A-7, A-11, B-1, B-2, C-1 … C-7, C-12, D-1, D-2, D-4, E-1, E-2, F-1.
- **E-2:** ship H.264/AAC codecs in releases — `tools/build-qtwebengine.sh` added. Development builds use the stock WebEngine without them.
- **Waiting for evidence (Appendix D):** D-2 (the codec WebEngine build has not been run yet), D-4 (Widevine per service: `resources/platform/services-linux.json` is marked unverified), D-5 (uBO Lite through extensionManager in Qt 6.11 not verified: the uBO Linux build is not installed), C-5 (aarch64 not built).
- **B-5:** the owner creates the release signing key. Until it is passed in `KATSODI_RELEASE_KEY`, the AppImage does not update itself and shows "Download the new version from katsodi.watch".

## Limits and next steps
- **Not done:** share sound through PipeWire (§9.11): `Platform.shareSoundAvailable = false`, the switch is hidden. WSL has no PipeWire graph to test on. Also not done: portal sharing with a restore token, the live `tst_player_live`/`tst_screen_live` tests on Linux, full AppImage and Flatpak builds, aarch64.
- **Not verified live:** provider playback in the built-in player, X11 window sharing and the Wayland portal picker, Linux ↔ Windows voice, Rich Presence, AppImage self-update with a real download, the §12 measurements, the §14.3 manual list on Tier 1 machines.

## Related notes
- [[docs/en/Home]]
- [[docs/en/Features/Native Desktop Client]]
- [[docs/en/Features/Native API Server]]
- LINUX_APP_SPEC

## Why only YouTube plays on Linux (2026-12-17)

Measured in the running app's player: `h264: false, aac: false` with `vp9, opus, mp3: true`. The prebuilt Qt WebEngine has `webengine_proprietary_codecs=OFF`, and the build with codecs (`tools/build-qtwebengine.sh`, decisions D-2 and E-2) has not been run yet. VK, Vimeo, Drive, OK and SoundCloud load and stay at zero: nothing can decode them. YouTube sends VP9/Opus and keeps level with Windows. The app's code cannot fix this: the toolchain needs a WebEngine with codecs, then a rebuild.

Fixed a crash: without Discord running the app tries its sockets in turn, and a room update started a second search with the same counter. The index ran past the end of the list and the app crashed while the player was loading (`DiscordPresence.cpp`).

## Qt WebEngine with codecs built (2026-12-18)

`tools/build-qtwebengine.sh` ran in WSL Ubuntu: `h264: true, aac: true`. With 8 GB of memory only two build jobs fit (with four the V8 compiler ran out of memory); an interrupted build goes on where it stopped. A Windows + Linux room in the test launcher ([[docs/en/Features/Player Test Launcher]]):
- VK and YouTube keep level with Windows (within 0.13 s).
- Google Drive plays but lags 2–6 s in WSL: the video is decoded on the CPU.
- Vimeo: `PlaybackError` from Vimeo's player. A plain H.264/AAC MP4 plays, but Vimeo's streamed video (MSE, `avc1.640015` + `mp4a.40.2`) buffers and never gives a frame. Not checked on Linux outside WSL.
- Rutube did not start this time on Windows either — to be repeated on its own.
