const COMMIT_SHA_PATTERN = /^[0-9a-f]{7,40}$/i;

export function getUserAgentVersion(commitSha: string | undefined): string {
  return commitSha !== undefined && COMMIT_SHA_PATTERN.test(commitSha)
    ? commitSha.slice(0, 7).toLowerCase()
    : 'dev';
}

export function getUserAgent(commitSha: string | undefined): string {
  return `PodMonsterWebFetcher/${getUserAgentVersion(commitSha)} (+https://pod.monster)`;
}

// The version is the deployed commit. Vercel sets this variable on production
// and preview deploys only, so a local run, a test, and a script send `dev`.
// Next.js writes a `NEXT_PUBLIC_` value into the code at build only for this
// full form of the name, so the browser bundle gets the same version.
const COMMIT_SHA = process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA;

export const USER_AGENT_VERSION = getUserAgentVersion(COMMIT_SHA);

export const USER_AGENT = getUserAgent(COMMIT_SHA);
