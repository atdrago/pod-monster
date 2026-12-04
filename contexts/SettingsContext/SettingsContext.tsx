'use client';

import { captureMessage } from '@sentry/nextjs';
import { openDB, unwrap } from 'idb';
import {
  type FunctionComponent,
  type PropsWithChildren,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

import type { DBSchema, IDBPDatabase, StoreNames } from 'idb';

import type { PlayOrder } from 'types/PlayOrder';
import { isMediumKind, type MediumKind } from 'utils/mediumKind';
import { normalizeFeedUrl } from 'utils/normalizeFeedUrl';
import type { EpisodeReference } from 'utils/paths';
import type { PlaybackRate } from 'utils/playbackRates';
import { isPlayOrder } from 'utils/playOrder';

interface EpisodeSettingsItem {
  currentTime: number;
  duration?: number;
}

type EpisodeSettings = Record<string, EpisodeSettingsItem>;

type MediaPlayerSettings = {
  chaptersUrl: string | null;
  episodeIdentity: string | null;
  episodeImage: string | null;
  episodeImageDimensions: { height: number; width: number } | null;
  episodeTitle: string | null;
  /**
   * The author of the show of the episode, which the Media Session shows as
   * the artist of a song (R42). The record holds no field for no author, and
   * a record from an older build has none.
   */
  feedAuthor?: string;
  feedImage: string | null;
  feedTitle: string | null;
  feedUrl: string | null;
  isMuted: boolean;
  isPaused: boolean;
  isTranscriptVisibleAsSubtitle: boolean;
  /**
   * The medium kind of the show of the episode (KTD16). A record from an
   * older build has none, and the player then uses `standard`.
   */
  mediumKind?: MediumKind;
  playbackRate: PlaybackRate;
  /**
   * The Play order of the episode (KTD15). The record holds no field for no
   * order, and a record from an older build has none.
   */
  playOrder?: PlayOrder;
  size: 1 | 2;
  src: string | null;
  srcType: string | null;
  volume: number;
};

type HydratedMediaPlayerSettings = MediaPlayerSettings & EpisodeReference;

interface PodMonsterDb extends DBSchema {
  episodeSettings: {
    key: string;
    value: EpisodeSettingsItem;
  };
  mediaPlayerSettings: {
    key: 'mediaPlayerSettings';
    value: MediaPlayerSettings;
  };
}

interface SettingsContext {
  getEpisodeSettingsItem: (
    episodeReference: EpisodeReference,
  ) => EpisodeSettingsItem | undefined;
  /** The player state that the database held when hydration ended. */
  hydratedMediaPlayerSettings?: HydratedMediaPlayerSettings;
  /**
   * True while a tab with an old version of the site keeps the database open,
   * and so blocks the upgrade. Hydration ends when the visitor closes that
   * tab.
   */
  isBlockedByAnotherTab: boolean;
  isDoneHydratingFromIdb: boolean;
  setEpisodeSettingsItem: (
    episodeReference: EpisodeReference,
    value: EpisodeSettingsItem,
  ) => Promise<void>;
  setMediaPlayerSettings: (value: MediaPlayerSettings) => Promise<void>;
}

const SettingsContext = createContext<SettingsContext>({
  getEpisodeSettingsItem: (_) => undefined,
  isBlockedByAnotherTab: false,
  isDoneHydratingFromIdb: false,
  setEpisodeSettingsItem: async (_) => {},
  setMediaPlayerSettings: async (_) => {},
});

const DATABASE_NAME = 'pod.monster';
const SETTINGS_VERSION = 7;
const HYDRATION_TIME_LIMIT_MS = 5000;
const LEGACY_FEED_SETTINGS_STORE_NAME = 'feedSettings';
const LEGACY_LOCAL_STORAGE_KEY = 'pod2.settings';
const MEDIA_PLAYER_SETTINGS_KEY = 'mediaPlayerSettings';
const STORE_NAMES: Array<StoreNames<PodMonsterDb>> = [
  'episodeSettings',
  'mediaPlayerSettings',
];

type HydrationFailureReason = 'open_failed' | 'read_failed' | 'timeout';

let lastFeedKeyInput: string | undefined;
let lastFeedKeyResult: string | null = null;

/**
 * Each row of a list asks for the key of the same feed URL. Thus, the function
 * keeps the last input and its result.
 */
const getFeedKey = (feedUrl: string): string | null => {
  if (feedUrl === lastFeedKeyInput) {
    return lastFeedKeyResult;
  }

  const feedKey = normalizeFeedUrl(feedUrl);

  lastFeedKeyInput = feedUrl;
  lastFeedKeyResult = feedKey;

  return feedKey;
};

/**
 * The JSON array form keeps an identity with `"` or `,` from a match with the
 * key of another episode.
 */
const getEpisodeKey = ({
  episodeIdentity,
  feedUrl,
}: EpisodeReference): string | null => {
  const feedKey = getFeedKey(feedUrl);

  return feedKey === null ? null : JSON.stringify([feedKey, episodeIdentity]);
};

/**
 * A record from version 5 has numeric ids and no feed URL, so this guard drops
 * it. It also drops a record with no episode.
 */
const isHydratedMediaPlayerSettings = (
  value: unknown,
): value is HydratedMediaPlayerSettings =>
  typeof value === 'object' &&
  value !== null &&
  'feedUrl' in value &&
  typeof value.feedUrl === 'string' &&
  'episodeIdentity' in value &&
  typeof value.episodeIdentity === 'string';

/**
 * The guard does not check the author, the medium kind, or the Play order. A
 * newer build can save a value that this build does not know, so the read
 * drops that value and keeps the rest of the record.
 */
const toHydratedMediaPlayerSettings = (
  value: unknown,
): HydratedMediaPlayerSettings | undefined => {
  if (!isHydratedMediaPlayerSettings(value)) {
    return undefined;
  }

  const { feedAuthor, mediumKind, playOrder, ...settings } = value;

  return {
    ...settings,
    ...(typeof feedAuthor === 'string' ? { feedAuthor } : {}),
    ...(isMediumKind(mediumKind) ? { mediumKind } : {}),
    ...(isPlayOrder(playOrder) ? { playOrder } : {}),
  };
};

/**
 * True when the stored item has the same fields as the next item. A state
 * updater then returns the previous state, so React skips the render.
 */
const hasEqualFields = <TItem extends object>(
  storedItem: TItem | undefined,
  nextItem: TItem,
): boolean => {
  if (storedItem === undefined) {
    return false;
  }

  const storedEntries = Object.entries(storedItem);
  const nextFields = new Map(Object.entries(nextItem));

  return (
    storedEntries.length === nextFields.size &&
    storedEntries.every(
      ([key, storedValue]) =>
        nextFields.has(key) && Object.is(nextFields.get(key), storedValue),
    )
  );
};

const getErrorName = (error: unknown) =>
  error instanceof Error ? error.name : 'unknown';

const logWriteFailure = (
  storeName: StoreNames<PodMonsterDb>,
  error: unknown,
) => {
  captureMessage('settings_db_write_failed', {
    extra: { errorName: getErrorName(error), storeName },
    level: 'warning',
  });
};

const logInvalidFeedUrl = (storeName: StoreNames<PodMonsterDb>) => {
  captureMessage('settings_invalid_feed_url', {
    extra: { storeName },
    level: 'warning',
  });
};

/**
 * Version 6 keys the data by feed URL. The data under the Podcast Index ids of
 * an older version does not carry over. Version 7 deletes the `feedSettings`
 * store when the database has it. The schema does not name that store, so the
 * step uses the plain `IDBDatabase` from `unwrap`. Each call here is
 * synchronous, so the upgrade transaction does not commit early.
 */
const upgradeDatabase = (
  database: IDBPDatabase<PodMonsterDb>,
  oldVersion: number,
) => {
  if (oldVersion < 6) {
    STORE_NAMES.forEach((storeName) => {
      if (database.objectStoreNames.contains(storeName)) {
        database.deleteObjectStore(storeName);
      }

      database.createObjectStore(storeName);
    });

    try {
      window.localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
    } catch {
      // A browser that blocks storage throws here. No code reads the key.
    }
  }

  if (oldVersion < 7) {
    const unwrappedDatabase = unwrap(database);

    if (
      unwrappedDatabase.objectStoreNames.contains(
        LEGACY_FEED_SETTINGS_STORE_NAME,
      )
    ) {
      unwrappedDatabase.deleteObjectStore(LEGACY_FEED_SETTINGS_STORE_NAME);
    }
  }
};

const readSettings = async (database: IDBPDatabase<PodMonsterDb>) => {
  const transaction = database.transaction(STORE_NAMES, 'readonly');
  const episodeSettingsStore = transaction.objectStore('episodeSettings');
  const [episodeKeys, episodeValues, storedMediaPlayerSettings] =
    await Promise.all([
      episodeSettingsStore.getAllKeys(),
      episodeSettingsStore.getAll(),
      transaction
        .objectStore('mediaPlayerSettings')
        .get(MEDIA_PLAYER_SETTINGS_KEY),
      transaction.done,
    ]);
  const episodeSettings: EpisodeSettings = Object.fromEntries(
    episodeKeys.map((episodeKey, index) => [episodeKey, episodeValues[index]]),
  );

  return {
    episodeSettings,
    hydratedMediaPlayerSettings: toHydratedMediaPlayerSettings(
      storedMediaPlayerSettings,
    ),
  };
};

export const SettingsProvider: FunctionComponent<
  PropsWithChildren<unknown>
> = ({ children }) => {
  const [episodeSettings, setEpisodeSettings] = useState<EpisodeSettings>({});
  const [hydratedMediaPlayerSettings, setHydratedMediaPlayerSettings] =
    useState<HydratedMediaPlayerSettings | undefined>();
  const [isBlockedByAnotherTab, setIsBlockedByAnotherTab] = useState(false);
  const [isDoneHydratingFromIdb, setIsDoneHydratingFromIdb] = useState(false);
  const databaseRef = useRef<IDBPDatabase<PodMonsterDb> | null>(null);

  /**
   * Open the database and hydrate the state. Hydration ends within the time
   * limit. An open failure or the time limit ends it with empty state, and
   * writes then do nothing until a reload. An old tab that runs the version 5
   * code cannot close its connection, so it blocks the upgrade until the
   * visitor closes it. A blocked open thus has no time limit: the page asks
   * the visitor to close the old tab, and hydrates when the open completes.
   */
  useEffect(() => {
    let database: IDBPDatabase<PodMonsterDb> | null = null;
    let hasHydrationEnded = false;
    let isUnmounted = false;

    const closeDatabase = () => {
      if (database === null) {
        return;
      }

      database.close();

      if (databaseRef.current === database) {
        databaseRef.current = null;
      }

      database = null;
    };

    const endHydrationWithEmptyState = (
      reason: HydrationFailureReason,
      error?: unknown,
    ) => {
      if (hasHydrationEnded || isUnmounted) {
        return;
      }

      hasHydrationEnded = true;
      clearTimeout(hydrationTimeoutId);
      closeDatabase();
      captureMessage('settings_db_open_failed', {
        extra:
          error === undefined
            ? { reason }
            : { errorName: getErrorName(error), reason },
        level: 'warning',
      });
      setIsBlockedByAnotherTab(false);
      setIsDoneHydratingFromIdb(true);
    };

    const waitForAnotherTab = () => {
      if (hasHydrationEnded || isUnmounted) {
        return;
      }

      clearTimeout(hydrationTimeoutId);
      captureMessage('settings_db_open_blocked', { level: 'warning' });
      setIsBlockedByAnotherTab(true);
    };

    const openAndHydrate = async () => {
      let openedDatabase: IDBPDatabase<PodMonsterDb>;

      try {
        openedDatabase = await openDB<PodMonsterDb>(
          DATABASE_NAME,
          SETTINGS_VERSION,
          {
            blocked: waitForAnotherTab,
            // Another tab opens a newer version. Close, so that its upgrade
            // can go on, and stop the writes of this tab.
            blocking: closeDatabase,
            terminated: closeDatabase,
            upgrade: upgradeDatabase,
          },
        );
      } catch (error) {
        endHydrationWithEmptyState('open_failed', error);

        return;
      }

      if (hasHydrationEnded || isUnmounted) {
        openedDatabase.close();

        return;
      }

      database = openedDatabase;

      let settings: Awaited<ReturnType<typeof readSettings>>;

      try {
        settings = await readSettings(openedDatabase);
      } catch (error) {
        endHydrationWithEmptyState('read_failed', error);

        return;
      }

      if (hasHydrationEnded || isUnmounted) {
        return;
      }

      hasHydrationEnded = true;
      clearTimeout(hydrationTimeoutId);
      // A versionchange during the read closes the database and sets it to
      // `null`. The state then hydrates, but writes do nothing.
      databaseRef.current = database;
      setEpisodeSettings(settings.episodeSettings);
      setHydratedMediaPlayerSettings(settings.hydratedMediaPlayerSettings);
      setIsBlockedByAnotherTab(false);
      setIsDoneHydratingFromIdb(true);
    };

    const hydrationTimeoutId = setTimeout(
      () => endHydrationWithEmptyState('timeout'),
      HYDRATION_TIME_LIMIT_MS,
    );

    openAndHydrate();

    return () => {
      isUnmounted = true;
      clearTimeout(hydrationTimeoutId);
      closeDatabase();
    };
  }, []);

  const getEpisodeSettingsItem = useCallback(
    (episodeReference: EpisodeReference): EpisodeSettingsItem | undefined => {
      const episodeKey = getEpisodeKey(episodeReference);

      return episodeKey === null ? undefined : episodeSettings[episodeKey];
    },
    [episodeSettings],
  );

  const setEpisodeSettingsItem = useCallback(
    async (episodeReference: EpisodeReference, value: EpisodeSettingsItem) => {
      const database = databaseRef.current;

      if (database === null) {
        return;
      }

      const episodeKey = getEpisodeKey(episodeReference);

      if (episodeKey === null) {
        logInvalidFeedUrl('episodeSettings');

        return;
      }

      try {
        await database.put('episodeSettings', value, episodeKey);
      } catch (error) {
        logWriteFailure('episodeSettings', error);

        return;
      }

      setEpisodeSettings((previousEpisodeSettings) =>
        hasEqualFields(previousEpisodeSettings[episodeKey], value)
          ? previousEpisodeSettings
          : { ...previousEpisodeSettings, [episodeKey]: value },
      );
    },
    [],
  );

  const setMediaPlayerSettings = useCallback(
    async (value: MediaPlayerSettings) => {
      const database = databaseRef.current;

      if (database === null) {
        return;
      }

      try {
        await database.put(
          'mediaPlayerSettings',
          value,
          MEDIA_PLAYER_SETTINGS_KEY,
        );
      } catch (error) {
        logWriteFailure('mediaPlayerSettings', error);
      }
    },
    [],
  );

  return (
    <SettingsContext.Provider
      value={{
        getEpisodeSettingsItem,
        hydratedMediaPlayerSettings,
        isBlockedByAnotherTab,
        isDoneHydratingFromIdb,
        setEpisodeSettingsItem,
        setMediaPlayerSettings,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
};

export const useSettingsContext = (): SettingsContext =>
  useContext(SettingsContext);
