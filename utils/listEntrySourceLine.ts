import type { PodcastFeed } from 'types/PodcastFeed';
import { notNullOrUndefined } from 'utils/notNullOrUndefined';

/**
 * The line under the title of an episode entry of a list page (R10), and the
 * same words for the label of the row.
 */
interface ListEntrySourceLine {
  /** "Artist, Album", for a screen reader. */
  label: string;
  /** "Artist · Album". */
  text: string;
}

/**
 * The artist is the author of the source show, and the album is the title of
 * the source show. The index gives no artist for an episode, so the native
 * rule "the item author, else the show author" reduces to the show author.
 * An artist that has the title of the album, in any case, adds nothing, so the
 * album shows alone. With no album title, the artist shows alone. With neither,
 * the entry has no line.
 */
export function buildListEntrySourceLine({
  show,
}: {
  show: Pick<PodcastFeed, 'author' | 'title'>;
}): ListEntrySourceLine | undefined {
  const album = show.title.trim() || undefined;
  const artist = show.author?.trim() || undefined;
  const isArtistTheAlbum =
    artist !== undefined &&
    album !== undefined &&
    artist.toLowerCase() === album.toLowerCase();
  const parts = (isArtistTheAlbum ? [album] : [artist, album]).filter(
    notNullOrUndefined,
  );

  if (parts.length === 0) {
    return undefined;
  }

  return { label: parts.join(', '), text: parts.join(' · ') };
}
