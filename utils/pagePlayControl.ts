import type { PlayRowMark } from 'utils/playRow';

/** One row of a list page or an album page, as the Play button reads it. */
export interface PagePlayRow {
  /** Whether a tap on the row can start its episode (R47). */
  canPlay: boolean;
  rowId: string;
}

/** The look of the Play button. `loading` shows the spinner. */
export type PagePlayState = 'loading' | 'pause' | 'play';

interface PagePlayTargetInput {
  /**
   * Whether the page waits for its first rows. The first playable row is not
   * known until they arrive, also when the rows of a later page are on the
   * page.
   */
  areFirstRowsPending?: boolean;
  /**
   * On a list page that is the source of the Play order: the page holds no
   * answer for the row at the position of the order, because the page of that
   * row did not answer, or the row is a `retry` entry.
   */
  isOrderRowPending?: boolean;
  /**
   * Whether the saved positions are not known yet. Each start waits for the
   * hydration of the settings, a song too, so a start of a row that is not in
   * the player waits.
   */
  isSavedPositionPending: boolean;
  isStartInFlight: boolean;
  /** The rows that show the mark of the player, in page order. */
  markedRowIds: ReadonlyArray<string>;
  /**
   * The mark of the episode in the player. The marked rows show it. `none`
   * while the player holds no episode.
   */
  markKind: PlayRowMark;
  /** The rows of the page in page order. */
  rows: ReadonlyArray<PagePlayRow>;
}

interface PagePlayControlInput extends PagePlayTargetInput {
  /** Runs the path of a tap on the row (KTD27). */
  onPlayRequest: (rowId: string) => Promise<void>;
}

/**
 * The Play button of a list page or an album page: the value of
 * `PagePlayContext`.
 */
export interface PagePlayControl {
  isDisabled: boolean;
  /**
   * Plays or pauses the target row. It does nothing while the button is
   * disabled.
   */
  onPress: () => Promise<void>;
  state: PagePlayState;
}

interface PagePlayTarget {
  isDisabled: boolean;
  /** The row that a press plays or pauses. Undefined with no such row. */
  rowId: string | undefined;
  state: PagePlayState;
}

/** The state of the button for the mark of the row of the player (R53). */
function stateOfMark(markKind: PlayRowMark): PagePlayState {
  switch (markKind) {
    case 'load':
      return 'loading';
    case 'pause':
      return 'pause';
    default:
      return 'play';
  }
}

function findPagePlayTarget({
  areFirstRowsPending = false,
  isOrderRowPending = false,
  isSavedPositionPending,
  isStartInFlight,
  markKind,
  markedRowIds,
  rows,
}: PagePlayTargetInput): PagePlayTarget {
  const markedRowId = markKind === 'none' ? undefined : markedRowIds.at(0);

  // A pause and a play of the row of the player need no saved position.
  if (markedRowId !== undefined) {
    return {
      isDisabled: isStartInFlight || markKind === 'load',
      rowId: markedRowId,
      state: stateOfMark(markKind),
    };
  }

  // The row that plays is not on the page yet, so a press has no row to play
  // or pause. A start of the first row here moves the Play order to the top,
  // and the listener loses the place in the list.
  if (isOrderRowPending && markKind !== 'none') {
    return {
      isDisabled: true,
      rowId: undefined,
      state: stateOfMark(markKind),
    };
  }

  // A later page can answer before the first rows. A start of its first row
  // is not a start of the list, so the button waits for the first rows.
  if (areFirstRowsPending) {
    return { isDisabled: true, rowId: undefined, state: 'loading' };
  }

  const firstPlayableRow = rows.find((row) => row.canPlay);

  if (firstPlayableRow === undefined) {
    return { isDisabled: true, rowId: undefined, state: 'play' };
  }

  return {
    isDisabled: isStartInFlight || isSavedPositionPending,
    rowId: firstPlayableRow.rowId,
    state: isSavedPositionPending ? 'loading' : 'play',
  };
}

/**
 * The Play button of a list page or an album page (R53 to R56), from the
 * marks and the rows that the list of the page shows, so the button and the
 * rows agree. While a row shows the mark, a press plays or pauses that row.
 * Else a press starts the first playable row. The button is disabled while a
 * press on its target row does nothing: while a start is in flight, and while
 * the start waits for the saved positions. It is also disabled while the row
 * that plays is not on the page. It shows the spinner while its target row
 * loads, and while the page waits for the first rows or the saved positions.
 */
export function buildPagePlayControl({
  onPlayRequest,
  ...targetInput
}: PagePlayControlInput): PagePlayControl {
  const target = findPagePlayTarget(targetInput);

  return {
    isDisabled: target.isDisabled,
    onPress: async () => {
      if (target.isDisabled || target.rowId === undefined) {
        return;
      }

      await onPlayRequest(target.rowId);
    },
    state: target.state,
  };
}
