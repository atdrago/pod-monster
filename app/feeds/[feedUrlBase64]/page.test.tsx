import { render, screen } from '@testing-library/react';
import { notFound, permanentRedirect } from 'next/navigation';

import { ListEntryList } from 'components/organisms/ListEntryList';
import type { FeedList } from 'types/ListEntry';
import type { PodcastEpisode, PodcastFeed } from 'types/PodcastFeed';
import { encodeBase64Url } from 'utils/base64Url';
import { getPodcastPath } from 'utils/paths';
import { loadShow } from 'utils/server/loadFeed';

import Page, { generateMetadata } from './page';

vi.mock('server-only', () => ({}));
// The browser runner reads the named exports of a mocked CommonJS package
// from its default export.
vi.mock('next/server', () => {
  const connection = vi.fn(async () => {});

  return { connection, default: { connection } };
});
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  permanentRedirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  }),
}));
vi.mock('utils/server/loadFeed', () => ({ loadShow: vi.fn() }));
// The list loads its entries in the browser. This test checks only what the
// page gives to it.
vi.mock('components/organisms/ListEntryList', () => ({
  ListEntryList: vi.fn(() => null),
}));

// The length of this URL is not a multiple of 3, so its standard base64 form
// ends with padding.
const FEED_URL = 'https://example.com/feed.xml';
const PRIVATE_FEED_URL = 'https://www.patreon.com/rss/show?auth=Token123';

const FEED: PodcastFeed = {
  format: 'rss',
  isMusicList: false,
  isSerial: false,
  mediumKind: 'standard',
  title: 'Example Show',
  url: FEED_URL,
};

const COVER_IMAGE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>',
)}`;

const NEWER_DATE = Date.parse('2026-10-10T12:00:00.000Z') / 1000;
const OLDER_DATE = Date.parse('2026-10-03T12:00:00.000Z') / 1000;

function createEpisode({
  datePublished,
  feedMediumKind = 'standard',
  title,
}: Pick<PodcastEpisode, 'datePublished' | 'title'> &
  Partial<Pick<PodcastEpisode, 'feedMediumKind'>>): PodcastEpisode {
  return {
    datePublished,
    feedMediumKind,
    feedTitle: FEED.title,
    feedUrl: FEED_URL,
    identity: title,
    title,
  };
}

async function renderShowPage(
  feed: PodcastFeed,
  episodes: Array<PodcastEpisode>,
) {
  vi.mocked(loadShow).mockResolvedValue({
    episodes,
    feed,
    isPrivate: false,
    kind: 'found',
    source: 'rss',
  });

  return render(await Page(createProps(encodeBase64Url(FEED_URL))));
}

function getRowTitles() {
  return screen
    .getAllByRole('heading', { level: 3 })
    .map(({ textContent }) => textContent?.trim());
}

function createProps(
  feedUrlBase64: string,
  searchParams: Record<string, string> = {},
) {
  return {
    // Next.js passes each page param through `encodeURIComponent`.
    params: Promise.resolve({
      feedUrlBase64: encodeURIComponent(feedUrlBase64),
    }),
    searchParams: Promise.resolve(searchParams),
  };
}

describe('feeds show page', () => {
  afterEach(() => {
    vi.mocked(ListEntryList).mockClear();
    vi.mocked(loadShow).mockReset();
    vi.mocked(notFound).mockClear();
    vi.mocked(permanentRedirect).mockClear();
  });

  it('should redirect a standard base64 segment with padding to the canonical path, and keep the query', async () => {
    const standardSegment = btoa(FEED_URL);

    expect(standardSegment).toMatch(/=$/);
    expect(standardSegment).not.toBe(encodeBase64Url(FEED_URL));

    await expect(
      generateMetadata(createProps(standardSegment, { ref: 'share' })),
    ).rejects.toThrow('NEXT_REDIRECT');
    expect(permanentRedirect).toHaveBeenCalledWith(
      `${getPodcastPath({ feedUrl: FEED_URL })}?ref=share`,
    );
    expect(loadShow).not.toHaveBeenCalled();
  });

  it('should redirect a feed URL that is not normalized to the path of the normalized URL, and keep the query', async () => {
    await expect(
      Page(
        createProps(encodeBase64Url('HTTPS://Example.com:443/feed.xml#top'), {
          ref: 'share',
        }),
      ),
    ).rejects.toThrow('NEXT_REDIRECT');
    expect(permanentRedirect).toHaveBeenCalledWith(
      `${getPodcastPath({ feedUrl: FEED_URL })}?ref=share`,
    );
    expect(loadShow).not.toHaveBeenCalled();
  });

  it.each([
    ['does not decode', 'not*base64'],
    [
      'holds a URL of another protocol',
      encodeBase64Url('ftp://example.com/feed.xml'),
    ],
  ])(
    'should answer a segment that %s with not found, and load nothing',
    async (_, feedUrlBase64) => {
      await expect(Page(createProps(feedUrlBase64))).rejects.toThrow(
        'NEXT_NOT_FOUND',
      );
      expect(notFound).toHaveBeenCalledOnce();
      expect(loadShow).not.toHaveBeenCalled();
    },
  );

  it('should answer a show that neither source knows with not found', async () => {
    vi.mocked(loadShow).mockResolvedValue({ kind: 'not_found' });

    const props = createProps(encodeBase64Url(FEED_URL));

    await expect(generateMetadata(props)).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(Page(props)).rejects.toThrow('NEXT_NOT_FOUND');
    expect(loadShow).toHaveBeenCalledWith(encodeBase64Url(FEED_URL));
  });

  it('should ask search engines not to index a private show, and give it no og:url', async () => {
    vi.mocked(loadShow).mockResolvedValue({
      episodes: [],
      feed: { ...FEED, url: PRIVATE_FEED_URL },
      isPrivate: true,
      kind: 'found',
      source: 'rss',
    });

    const metadata = await generateMetadata(
      createProps(encodeBase64Url(PRIVATE_FEED_URL)),
    );

    expect(metadata.robots).toEqual({ follow: false, index: false });
    expect(metadata.openGraph?.url).toBeUndefined();
  });

  it('should let search engines index a public show, with its share path as og:url', async () => {
    vi.mocked(loadShow).mockResolvedValue({
      episodes: [],
      feed: FEED,
      isPrivate: false,
      kind: 'found',
      source: 'podcastIndex',
    });

    const metadata = await generateMetadata(
      createProps(encodeBase64Url(FEED_URL)),
    );

    expect(metadata.robots).toBeUndefined();
    expect(metadata.openGraph?.url).toBe(getPodcastPath({ feedUrl: FEED_URL }));
  });

  describe('metadata', () => {
    const COVER_URL = 'https://example.com/cover.jpg';
    const LIST: FeedList = {
      pairs: [{ feedGuid: 'feed-guid-1', itemGuid: 'item-guid-1' }],
      revision: 'revision-1',
    };

    it.each<{ description: string; feed: PodcastFeed; list?: FeedList }>([
      {
        description: 'list',
        feed: {
          ...FEED,
          description: 'The songs of the week.',
          image: COVER_URL,
          isMusicList: true,
          mediumKind: 'list',
          title: 'Example Playlist',
        },
        list: LIST,
      },
      {
        description: 'album',
        feed: {
          ...FEED,
          description: 'The first album of the band.',
          image: COVER_URL,
          mediumKind: 'music',
          title: 'Example Album',
        },
      },
    ])(
      'should give the share preview of a $description its title, its description, and its cover',
      async ({ feed, list }) => {
        vi.mocked(loadShow).mockResolvedValue({
          episodes: [],
          feed,
          isPrivate: false,
          kind: 'found',
          list,
          source: 'rss',
        });

        const metadata = await generateMetadata(
          createProps(encodeBase64Url(FEED_URL)),
        );

        expect(metadata.title).toBe(`${feed.title} - Pod Monster`);
        expect(metadata.description).toBe(feed.description);
        expect(metadata.openGraph).toMatchObject({
          description: feed.description,
          images: COVER_URL,
          title: feed.title,
          url: getPodcastPath({ feedUrl: FEED_URL }),
        });
        expect(metadata.twitter).toMatchObject({ images: COVER_URL });
      },
    );

    it('should give a private list no URL tag, and ask search engines not to index it', async () => {
      vi.mocked(loadShow).mockResolvedValue({
        episodes: [],
        feed: {
          ...FEED,
          image: COVER_URL,
          mediumKind: 'list',
          title: 'Private Playlist',
          url: PRIVATE_FEED_URL,
        },
        isPrivate: true,
        kind: 'found',
        list: LIST,
        source: 'rss',
      });

      const metadata = await generateMetadata(
        createProps(encodeBase64Url(PRIVATE_FEED_URL)),
      );

      expect(metadata.robots).toEqual({ follow: false, index: false });
      expect(metadata.openGraph?.title).toBe('Private Playlist');
      expect(metadata.openGraph?.url).toBeUndefined();
      expect(metadata.openGraph?.images).toBeUndefined();
      expect(metadata.twitter?.images).toBeUndefined();
    });
  });

  describe('rows', () => {
    it('should show the episodes of a serial show oldest first, under "Episodes"', async () => {
      await renderShowPage({ ...FEED, image: COVER_IMAGE, isSerial: true }, [
        createEpisode({ datePublished: NEWER_DATE, title: 'Newer episode' }),
        createEpisode({ datePublished: OLDER_DATE, title: 'Older episode' }),
      ]);

      expect(getRowTitles()).toEqual(['Older episode', 'Newer episode']);
      expect(screen.getByRole('heading', { name: 'Episodes' })).toBeVisible();
      expect(
        screen.getByAltText('Podcast artwork for "Example Show"'),
      ).toBeInTheDocument();
    });

    it('should show the songs of a serial album in the order of the loader, under "Songs"', async () => {
      await renderShowPage(
        {
          ...FEED,
          image: COVER_IMAGE,
          isSerial: true,
          mediumKind: 'music',
          title: 'Example Album',
        },
        [
          createEpisode({
            datePublished: NEWER_DATE,
            feedMediumKind: 'music',
            title: 'Track 1',
          }),
          createEpisode({
            datePublished: OLDER_DATE,
            feedMediumKind: 'music',
            title: 'Track 2',
          }),
        ],
      );

      expect(getRowTitles()).toEqual(['Track 1', 'Track 2']);
      expect(screen.getByRole('heading', { name: 'Songs' })).toBeVisible();
    });

    it('should give the cover of an album the album alt text', async () => {
      await renderShowPage(
        {
          ...FEED,
          image: COVER_IMAGE,
          mediumKind: 'music',
          title: 'Example Album',
        },
        [],
      );

      expect(
        screen.getByAltText('Album artwork for "Example Album"'),
      ).toBeInTheDocument();
    });
  });
  describe('list', () => {
    const LIST: FeedList = {
      pairs: [
        { feedGuid: 'feed-guid-1', itemGuid: 'item-guid-1' },
        { feedGuid: 'feed-guid-2' },
      ],
      revision: 'revision-1',
    };

    async function renderListPage(feed: PodcastFeed) {
      vi.mocked(loadShow).mockResolvedValue({
        episodes: [],
        feed,
        isPrivate: false,
        kind: 'found',
        list: LIST,
        source: 'rss',
      });

      return render(await Page(createProps(encodeBase64Url(FEED_URL))));
    }

    it('should show the entries of a list in the place of the episodes, under the header of a show page', async () => {
      await renderListPage({
        ...FEED,
        image: COVER_IMAGE,
        mediumKind: 'list',
        title: 'Example List',
      });

      expect(
        screen.getByAltText('List artwork for "Example List"'),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: 'Episodes' }),
      ).not.toBeInTheDocument();
      expect(ListEntryList).toHaveBeenCalledOnce();
      expect(vi.mocked(ListEntryList).mock.calls[0][0]).toEqual({
        isMusicList: false,
        pairs: LIST.pairs,
        revision: LIST.revision,
      });
    });

    it('should tell the list of a musicL feed that it is a music list', async () => {
      await renderListPage({
        ...FEED,
        image: COVER_IMAGE,
        isMusicList: true,
        mediumKind: 'list',
        title: 'Example Playlist',
      });

      expect(
        screen.getByAltText('Playlist artwork for "Example Playlist"'),
      ).toBeInTheDocument();
      expect(vi.mocked(ListEntryList).mock.calls[0][0]).toEqual({
        isMusicList: true,
        pairs: LIST.pairs,
        revision: LIST.revision,
      });
    });
  });
});
