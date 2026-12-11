import 'vitest/browser';

declare module 'vitest/browser' {
  interface BrowserCommands {
    countFileRequests: (url: string) => Promise<number>;
    routeFile: (
      url: string,
      base64Body: string,
      contentType: string,
    ) => Promise<void>;
    setColorScheme: (colorScheme: 'light' | 'dark') => Promise<void>;
    unrouteFile: (url: string) => Promise<void>;
  }
}
