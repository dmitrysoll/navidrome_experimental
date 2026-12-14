import {
  PLAYER_PLAY_TRACKS,
  PLAYER_SET_TRACK,
  PLAYER_ADD_TRACKS,
  PLAYER_PLAY_NEXT,
} from '../../actions/player.js'

const playbackActions = new Set([
  PLAYER_PLAY_TRACKS,
  PLAYER_SET_TRACK,
  PLAYER_ADD_TRACKS,
  PLAYER_PLAY_NEXT,
])

export const isPlaybackAction = (action) =>
  playbackActions.has(action.type)

export function createPlaybackCommand(action) {
  if (!isPlaybackAction(action)) return null

  const entries = action.type === PLAYER_SET_TRACK
    ? [['selected', action.data]]
    : Object.entries(action.data || {}).filter(([key, song]) =>
        song && !song.missing &&
        (!song.skipped ||
          (action.type === PLAYER_PLAY_TRACKS && key === action.id)),
      )

  if (!entries.length) return null

  const ids = entries.map(([, song]) => {
    const id = song?.mediaFileId || song?.id

    if (!id || song.isRadio || song.isPodcast) {
      throw new Error('Unsupported Home Server track')
    }

    return id
  })

  if (action.type === PLAYER_ADD_TRACKS) {
    return { type: 'append', ids }
  }

  if (action.type === PLAYER_PLAY_NEXT) {
    return { type: 'insertNext', ids }
  }

  const index = Math.max(
    0,
    entries.findIndex(([key]) => key === action.id),
  )

  return {
    type: 'play',
    ids,
    index,
  }
}

export default class PlaybackRouter {
  constructor(adapter) {
    this.adapter = adapter
  }

  async execute(action) {
    const command = createPlaybackCommand(action)

    if (!command) return

    if (command.type === 'append') {
      return this.adapter.appendTracks(command.ids)
    }

    if (command.type === 'insertNext') {
      return this.adapter.insertNextTracks(command.ids)
    }

    return this.adapter.replaceAndPlay(
      command.ids,
      command.index,
    )
  }
}
