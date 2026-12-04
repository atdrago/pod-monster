declare namespace NodeJS {
  export interface ProcessEnv {
    /**
     * With the value `true`, each list entry answers `retry`, and the site
     * sends no entry lookup to Podcast Index (KTD8).
     */
    DISABLE_LIST_ENTRY_LOOKUP?: string;
    NEXT_PUBLIC_BASE_URL: string;
    NEXT_PUBLIC_PODCAST_INDEX_API_KEY: string;
    NEXT_PUBLIC_PODCAST_INDEX_API_SECRET: string;
    /**
     * https://vercel.com/docs/environment-variables/system-environment-variables#VERCEL_ENV
     */
    VERCEL_ENV: 'production' | 'development' | 'preview';
  }
}
