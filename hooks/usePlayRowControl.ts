import {
  type StartEpisodeOptions,
  useMediaPlaybackContext,
} from 'contexts/MediaContext';
import type { ListEntryOrigin } from 'types/PlayOrder';
import { getPlayRowMark, getPlayRowPress } from 'utils/playRow';

interface PlayRowTarget {
  episode: StartEpisodeOptions['episode'];
  /**
   * The list entry of a row of a list page. A start from the row gives the
   * list order at its position (R27). A song row of an album page has none.
   */
  listEntry?: ListEntryOrigin;
}

/**
 * The control of the play rows of a page (R45 to R48). A play row reads its
 * mark with `getMark`, and a tap on the row calls `pressPlayRow`. A list
 * component can call `pressPlayRow` with the episode and the list entry of one
 * of its rows, and the press then follows the path of a tap on that row.
 *
 * The hook reads the player only through the playback context (KTD22).
 */
export function usePlayRowControl() {
  const player = useMediaPlaybackContext();

  const getMark = ({
    episode,
    listEntry,
  }: Omit<Parameters<typeof getPlayRowMark>[0], 'player'>) =>
    getPlayRowMark({ episode, listEntry, player });

  const pressPlayRow = async ({ episode, listEntry }: PlayRowTarget) => {
    switch (getPlayRowPress({ episode, listEntry, player })) {
      case 'start':
        // The start rule of the Play button of the episode page (R48).
        await player.startEpisode({
          episode,
          isVideo: episode.enclosureType?.includes('video') ?? false,
          listEntry,
        });

        break;
      case 'move':
        // The episode plays on, or stays paused, at its time (R30).
        if (listEntry !== undefined) {
          player.moveListOrder(listEntry);
        }

        break;
      case 'toggle':
        await player.playPause();

        break;
      default:
        break;
    }
  };

  return { getMark, pressPlayRow };
}
