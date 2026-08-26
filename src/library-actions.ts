import { config, serializeFoldersSetting, type ListFoldersSetting } from './config.js'
import {
  getMovieByTmdbId,
  getShowByTmdbId,
  hideLibraryItem,
  listSourceKeysForItem,
  pruneOrphanedMovies,
  pruneOrphanedShows,
  removeSourceItem,
  setSetting,
  setManualMovieAvailabilityOverride,
  type MediaType,
} from './db.js'
import { cleanupRemovedTraktListSources, removeTraktWatchlistItem } from './trakt.js'
import { cleanupRemovedMdblistListSources, mdblistListPathFromUrl, normalizeMdblistListUrl } from './mdblist.js'

const MANUAL_SOURCE = 'manual:ui'
const TRAKT_WATCHLIST_SOURCE: Record<MediaType, string> = {
  movie: 'trakt:watchlist:movies',
  show:  'trakt:watchlist:shows',
}

export interface LibraryRemovalResult {
  removedManual: boolean
  removedWatchlist: boolean
  hidden: boolean
  removedFromLibrary: boolean
  stillPresent: boolean
}

export type ConfiguredListType = 'trakt' | 'mdblist'

export interface ConfiguredListRemovalResult {
  type: ConfiguredListType
  key: string
  removedSourceKeys: string[]
  prunedMovies: number
  prunedShows: number
}

function removeListFromFolders(setting: ListFoldersSetting, key: string): ListFoldersSetting {
  return Array.isArray(setting) ? setting.filter(value => value !== key) : setting
}

/**
 * Remove a configured provider list from Fetcherr without mutating the remote
 * list. Its local source rows are cleaned up using the same path as Settings.
 */
export function removeConfiguredList(type: ConfiguredListType, key: string): ConfiguredListRemovalResult {
  if (type === 'trakt') {
    const nextLists = config.traktLists.filter(slug => slug !== key)
    if (nextLists.length === config.traktLists.length) throw new Error('Configured Trakt list not found')

    const nextModes = { ...config.traktListModes }
    delete nextModes[key]
    const nextFolders = removeListFromFolders(config.traktFolders, key)

    setSetting('traktLists', nextLists.join(','))
    setSetting('traktListModes', JSON.stringify(nextModes))
    if (Array.isArray(config.traktFolders)) setSetting('traktFolders', serializeFoldersSetting(nextFolders))
    config.traktLists = nextLists
    config.traktListModes = nextModes
    config.traktFolders = nextFolders

    const cleanup = cleanupRemovedTraktListSources(nextLists)
    return { type, key, ...cleanup }
  }

  const normalizedUrl = normalizeMdblistListUrl(key)
  const nextEntries = config.mdblistLists.filter(entry => entry.url !== normalizedUrl)
  if (nextEntries.length === config.mdblistLists.length) throw new Error('Configured MDBList list not found')

  const listPath = mdblistListPathFromUrl(normalizedUrl)
  const nextFolders = removeListFromFolders(config.mdblistFolders, listPath)
  setSetting('mdblistLists', JSON.stringify(nextEntries))
  if (Array.isArray(config.mdblistFolders)) setSetting('mdblistFolders', serializeFoldersSetting(nextFolders))
  config.mdblistLists = nextEntries
  config.mdblistFolders = nextFolders

  const cleanup = cleanupRemovedMdblistListSources(nextEntries.map(entry => entry.url))
  return { type, key: normalizedUrl, ...cleanup }
}

/**
 * Remove a library item using the same source-aware semantics as the UI.
 *
 * Watchlist membership is removed from Trakt before its local source row is
 * deleted. Other imported sources cannot be mutated here, so those items are
 * hidden to prevent the next sync from putting them back in the library.
 */
export async function removeLibraryItem(mediaType: MediaType, tmdbId: number): Promise<LibraryRemovalResult> {
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) throw new Error('Invalid TMDB id')
  const sourceKeys = listSourceKeysForItem(mediaType, tmdbId)
  if (!sourceKeys.length) throw new Error('Library item not found')
  const watchlistSource = TRAKT_WATCHLIST_SOURCE[mediaType]
  const hasWatchlistSource = sourceKeys.includes(watchlistSource)
  const hasOtherImportedSource = sourceKeys.some(key => key !== MANUAL_SOURCE && key !== watchlistSource)

  if (hasWatchlistSource) {
    await removeTraktWatchlistItem(mediaType, tmdbId)
  }

  const removedManual = removeSourceItem(MANUAL_SOURCE, mediaType, tmdbId) > 0
  const removedWatchlist = hasWatchlistSource
    ? removeSourceItem(watchlistSource, mediaType, tmdbId) > 0
    : false

  if (hasOtherImportedSource) hideLibraryItem(mediaType, tmdbId)
  if (mediaType === 'movie') setManualMovieAvailabilityOverride(tmdbId, false)

  const pruned = hasOtherImportedSource
    ? 0
    : mediaType === 'movie'
      ? pruneOrphanedMovies([tmdbId])
      : pruneOrphanedShows([tmdbId])
  const stillPresent = mediaType === 'movie'
    ? !!getMovieByTmdbId(tmdbId)
    : !!getShowByTmdbId(tmdbId)

  return {
    removedManual,
    removedWatchlist,
    hidden: hasOtherImportedSource,
    removedFromLibrary: hasOtherImportedSource || pruned > 0,
    stillPresent,
  }
}
