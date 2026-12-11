import 'server-only';

import { captureMessage } from '@sentry/nextjs';

import { USER_AGENT_VERSION } from 'utils/userAgent';

let hasReportedMissingCommit = false;

/**
 * Reports one warning for each server instance when a deploy sends `dev` as
 * its version. A `.env.local` from `vercel env pull` sets `VERCEL_ENV` to
 * `development`, so only `production` and `preview` count as a deploy. Call
 * it from each server path that sends `USER_AGENT`.
 */
export function reportMissingCommit() {
  const vercelEnv = process.env.VERCEL_ENV;

  if (
    hasReportedMissingCommit ||
    USER_AGENT_VERSION !== 'dev' ||
    (vercelEnv !== 'production' && vercelEnv !== 'preview')
  ) {
    return;
  }

  hasReportedMissingCommit = true;
  captureMessage('user_agent_commit_missing', { level: 'warning' });
}
