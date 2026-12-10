import { fileURLToPath } from 'node:url';
import type { BrowserCommands } from 'vitest/browser';
import { configDefaults, defineConfig } from 'vitest/config';
import type { BrowserCommand } from 'vitest/node';
import react from '@vitejs/plugin-react';
import tsconfigPaths from 'vite-tsconfig-paths';
import { playwright } from '@vitest/browser-playwright';
import svgr from 'vite-plugin-svgr';

const setColorScheme: BrowserCommand<
  Parameters<BrowserCommands['setColorScheme']>
> = async ({ page }, colorScheme) => {
  await page.emulateMedia({ colorScheme });
};

// A `data:` URL or a stubbed `play()` sends no HTTP request. Thus, a test that
// counts the requests of a media element serves its file through Playwright.
// The route answers a range request with 206, as a file host does. Without
// it, Chromium cannot seek in the file before the whole file loads.
const fileRequestCounts = new Map<string, number>();

const routeFile: BrowserCommand<
  Parameters<BrowserCommands['routeFile']>
> = async ({ page }, url, base64Body, contentType) => {
  const body = Buffer.from(base64Body, 'base64');

  fileRequestCounts.set(url, 0);
  await page.route(url, async (route) => {
    fileRequestCounts.set(url, (fileRequestCounts.get(url) ?? 0) + 1);

    const rangeMatch = /^bytes=(\d+)-(\d*)$/.exec(
      route.request().headers().range ?? '',
    );

    if (rangeMatch === null) {
      await route.fulfill({
        body,
        contentType,
        headers: { 'accept-ranges': 'bytes' },
        status: 200,
      });

      return;
    }

    const firstByte = Number(rangeMatch[1]);
    const lastByte =
      rangeMatch[2] === '' ? body.length - 1 : Number(rangeMatch[2]);

    await route.fulfill({
      body: body.subarray(firstByte, lastByte + 1),
      contentType,
      headers: {
        'accept-ranges': 'bytes',
        'content-range': `bytes ${firstByte}-${lastByte}/${body.length}`,
      },
      status: 206,
    });
  });
};

const countFileRequests: BrowserCommand<
  Parameters<BrowserCommands['countFileRequests']>,
  ReturnType<BrowserCommands['countFileRequests']>
> = async (_context, url) => fileRequestCounts.get(url) ?? 0;

const unrouteFile: BrowserCommand<
  Parameters<BrowserCommands['unrouteFile']>
> = async ({ page }, url) => {
  fileRequestCounts.delete(url);
  await page.unroute(url);
};

export default defineConfig({
  plugins: [tsconfigPaths(), react(), svgr({ include: 'icons/*.svg' })],
  // Vitest deletes `process.env` from the `define` of an inline project before
  // the browser server reads it. Thus, this `define` stays in the root config,
  // and only the browser project extends the root config.
  define: {
    'process.env': {},
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'browser',
          environment: 'jsdom',
          exclude: [...configDefaults.exclude, '**/*.node.test.ts'],
          globals: true,
          setupFiles: './vitest.setup.ts',
          browser: {
            commands: {
              countFileRequests,
              routeFile,
              setColorScheme,
              unrouteFile,
            },
            enabled: true,
            // The CI runner and a local Mac render a few edge pixels of text
            // differently. The allowance lets one set of reference images
            // pass on both.
            expect: {
              toMatchScreenshot: {
                comparatorName: 'pixelmatch',
                comparatorOptions: {
                  allowedMismatchedPixels: 10,
                },
              },
            },
            instances: [
              {
                browser: 'chromium',
                provider: playwright(),
              },
            ],
            headless: true,
            screenshotFailures: false,
          },
        },
      },
      {
        // A node test can import a server component, for example
        // `app/page.tsx`. Next.js compiles its JSX with the automatic runtime.
        esbuild: { jsx: 'automatic' },
        plugins: [tsconfigPaths()],
        resolve: {
          alias: {
            // The `default` entry of `server-only` throws. Next.js loads this
            // empty file under the `react-server` condition.
            'server-only': fileURLToPath(
              new URL('node_modules/server-only/empty.js', import.meta.url),
            ),
          },
        },
        test: {
          name: 'node',
          environment: 'node',
          globals: true,
          include: ['**/*.node.test.ts'],
        },
      },
    ],
  },
});
