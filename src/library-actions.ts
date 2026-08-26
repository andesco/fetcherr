import {
  getMovieByTmdbId,
  getShowByTmdbId,
  hideLibraryItem,
  listSourceKeysForItem,
  pruneOrphanedMovies,
  pruneOrphanedShows,
  removeSourceItem,
  setManualMovieAvailabilityOverride,
  type MediaType,
} from './db.js'
import { removeTraktWatchlistItem } from './trakt.js'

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
