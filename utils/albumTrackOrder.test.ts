import type { PodcastEpisode } from 'types/PodcastFeed';

import { sortByTrackOrder } from './albumTrackOrder';

const DAY_IN_SECONDS = 24 * 60 * 60;
const FIRST_DATE = Date.UTC(2026, 0, 1) / 1000;

describe('sortByTrackOrder', () => {
  it('should sort the songs of the real album to the tracks 1 to 12 (AE3)', () => {
    const documentOrder = [3, 5, 6, 7, 11, 12, 2, 4, 8, 9, 10, 1];
    const songs = documentOrder.map((episodeNumber) => ({
      episodeNumber,
      identity: `track-${episodeNumber}`,
      seasonNumber: 1,
    }));

    expect(
      sortByTrackOrder(songs).map(({ episodeNumber }) => episodeNumber),
    ).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('should sort by disc, then by track', () => {
    const songs = [
      { episodeNumber: 1, identity: 'disc-2-track-1', seasonNumber: 2 },
      { episodeNumber: 2, identity: 'disc-1-track-2', seasonNumber: 1 },
      { episodeNumber: 2, identity: 'disc-2-track-2', seasonNumber: 2 },
      { episodeNumber: 1, identity: 'disc-1-track-1', seasonNumber: 1 },
    ];

    expect(sortByTrackOrder(songs).map(({ identity }) => identity)).toEqual([
      'disc-1-track-1',
      'disc-1-track-2',
      'disc-2-track-1',
      'disc-2-track-2',
    ]);
  });

  it('should keep the feed order of an album with no track numbers, not the date order', () => {
    // Four songs of "Disco Swag - The Album" by The Doerfels, with their real
    // dates. The feed lists the songs in album order, newest first.
    const songs: Array<
      Pick<PodcastEpisode, 'datePublished' | 'episodeNumber' | 'identity'>
    > = [
      { datePublished: 1_762_493_222, identity: 'disco-swag' },
      { datePublished: 1_762_493_221, identity: 'possible' },
      { datePublished: 1_762_493_206, identity: 'way-in-my-life-1st-version' },
      {
        datePublished: 1_762_493_205,
        identity: 'take-me-away-alternate-version',
      },
    ];

    expect(sortByTrackOrder(songs).map(({ identity }) => identity)).toEqual([
      'disco-swag',
      'possible',
      'way-in-my-life-1st-version',
      'take-me-away-alternate-version',
    ]);
  });

  it('should put a song with no track after the numbered songs of its disc, in feed order', () => {
    const songs = [
      {
        datePublished: FIRST_DATE + 2 * DAY_IN_SECONDS,
        identity: 'disc-1-newer-no-track',
        seasonNumber: 1,
      },
      { episodeNumber: 1, identity: 'disc-2-track-1', seasonNumber: 2 },
      {
        datePublished: FIRST_DATE + DAY_IN_SECONDS,
        identity: 'disc-1-older-no-track',
        seasonNumber: 1,
      },
      {
        datePublished: FIRST_DATE + 3 * DAY_IN_SECONDS,
        episodeNumber: 2,
        identity: 'disc-1-track-2',
        seasonNumber: 1,
      },
      {
        datePublished: FIRST_DATE,
        episodeNumber: 1,
        identity: 'disc-1-track-1',
        seasonNumber: 1,
      },
    ];

    expect(sortByTrackOrder(songs).map(({ identity }) => identity)).toEqual([
      'disc-1-track-1',
      'disc-1-track-2',
      'disc-1-newer-no-track',
      'disc-1-older-no-track',
      'disc-2-track-1',
    ]);
  });

  it('should put a song with no disc after each numbered disc', () => {
    const songs = [
      { episodeNumber: 1, identity: 'no-disc-track-1' },
      { episodeNumber: 9, identity: 'disc-2-track-9', seasonNumber: 2 },
      { episodeNumber: 5, identity: 'disc-1-track-5', seasonNumber: 1 },
    ];

    expect(sortByTrackOrder(songs).map(({ identity }) => identity)).toEqual([
      'disc-1-track-5',
      'disc-2-track-9',
      'no-disc-track-1',
    ]);
  });

  it('should keep the source order of two songs with equal keys', () => {
    const songs = [
      { episodeNumber: 2, identity: 'first-track-2', seasonNumber: 1 },
      { episodeNumber: 1, identity: 'track-1', seasonNumber: 1 },
      { episodeNumber: 2, identity: 'second-track-2', seasonNumber: 1 },
      { identity: 'first-with-no-numbers' },
      { identity: 'second-with-no-numbers' },
    ];

    expect(sortByTrackOrder(songs).map(({ identity }) => identity)).toEqual([
      'track-1',
      'first-track-2',
      'second-track-2',
      'first-with-no-numbers',
      'second-with-no-numbers',
    ]);
  });

  it('should sort a track number by its value, not by its text', () => {
    const songs = [
      { episodeNumber: 10, identity: 'track-10' },
      { episodeNumber: 9, identity: 'track-9' },
    ];

    expect(sortByTrackOrder(songs).map(({ identity }) => identity)).toEqual([
      'track-9',
      'track-10',
    ]);
  });

  it('should not change the array that it sorts', () => {
    const songs = [
      { episodeNumber: 2, identity: 'track-2' },
      { episodeNumber: 1, identity: 'track-1' },
    ];

    sortByTrackOrder(songs);

    expect(songs.map(({ identity }) => identity)).toEqual([
      'track-2',
      'track-1',
    ]);
  });
});
