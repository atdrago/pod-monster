/* eslint-disable @typescript-eslint/naming-convention */
export declare module 'podcastdx-client/src/types' {
  export interface PIApiEpisodeDetail {
    persons?: Array<{
      group?: string;
      href?: string;
      id: number;
      img?: string;
      name: string;
      role?: string;
    }> | null;
    transcripts: Array<{
      type: string;
      url: string;
    }> | null;
  }

  // The API document gives these fields in each feed answer, and in each row
  // of `podcasts/batch/byguid`. A value can be absent or `null`.
  export interface PIApiPodcast {
    medium?: string | null;
    podcastGuid?: string | null;
  }
}
