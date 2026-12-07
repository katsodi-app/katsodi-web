/** Public community destinations; no owner identity or private configuration. */
export const publicLinks = {
  email: "info.katsodi@gmail.com",
  discord: "https://discord.gg/hDpZq49wCU",
  telegram: "https://t.me/katsodi",
  github: "https://github.com/katsodi-app/katsodi-web",
  githubIssues: "https://github.com/katsodi-app/katsodi-web/issues",
  githubDesktop: "https://github.com/katsodi-app/katsodi-desktop",
  githubLinux: "https://github.com/katsodi-app/katsodi-linux",
  githubAndroid: "https://github.com/katsodi-app/katsodi-mobile-android",
} as const;

/**
 * App downloads: the newest GitHub release of each app repository. Windows
 * links the installer file itself, whose name the release keeps fixed.
 */
export const appDownloads = {
  windows: `${publicLinks.githubDesktop}/releases/latest/download/Katsodi-Setup.exe`,
  // The newest release page: it lists the AppImage and the APK (one per
  // architecture), and stays a working page before the first release.
  linux: `${publicLinks.githubLinux}/releases/latest`,
  android: `${publicLinks.githubAndroid}/releases/latest`,
} as const;
