import { test } from 'node:test'
import assert from 'node:assert/strict'

import PlaybackRouter, {
  createPlaybackCommand,
  isPlaybackAction,
} from '../../ui/src/audioplayer/jukebox/PlaybackRouter.js'

import {
  PLAYER_PLAY_TRACKS,
  PLAYER_SET_TRACK,
  PLAYER_ADD_TRACKS,
  PLAYER_PLAY_NEXT,
} from '../../ui/src/actions/player.js'

const songs = {
  a: { id: 'a', title: 'Track A' },
  b: { id: 'b', title: 'Track B' },
  c: { id: 'c', title: 'Track C' },
}

test('Recognize playback actions', () => {
  for (const type of [
    PLAYER_PLAY_TRACKS,
    PLAYER_SET_TRACK,
    PLAYER_ADD_TRACKS,
    PLAYER_PLAY_NEXT,
  ]) {
    assert.equal(isPlaybackAction({ type }), true)
  }
})

test('Ignore unrelated Redux actions', () => {
  assert.equal(isPlaybackAction({ type: 'OTHER' }), false)
  assert.equal(createPlaybackCommand({ type: 'OTHER' }), null)
})

test('Play album from beginning', () => {
  assert.deepEqual(createPlaybackCommand({
    type: PLAYER_PLAY_TRACKS,
    data: songs,
  }), {
    type: 'play',
    ids: ['a', 'b', 'c'],
    index: 0,
  })
})

test('Play album from selected track', () => {
  assert.deepEqual(createPlaybackCommand({
    type: PLAYER_PLAY_TRACKS,
    data: songs,
    id: 'b',
  }), {
    type: 'play',
    ids: ['a', 'b', 'c'],
    index: 1,
  })
})

test('Preserve shuffled track order', () => {
  assert.deepEqual(createPlaybackCommand({
    type: PLAYER_PLAY_TRACKS,
    data: {
      _c: songs.c,
      _a: songs.a,
      _b: songs.b,
    },
  }).ids, ['c', 'a', 'b'])
})

test('Play individual track', () => {
  assert.deepEqual(createPlaybackCommand({
    type: PLAYER_SET_TRACK,
    data: songs.b,
  }), {
    type: 'play',
    ids: ['b'],
    index: 0,
  })
})

test('Append album to queue', () => {
  assert.deepEqual(createPlaybackCommand({
    type: PLAYER_ADD_TRACKS,
    data: songs,
  }), {
    type: 'append',
    ids: ['a', 'b', 'c'],
  })
})

test('Use mediaFileId for playlist tracks', () => {
  assert.deepEqual(createPlaybackCommand({
    type: PLAYER_PLAY_TRACKS,
    data: {
      p1: { id: 'playlist-entry', mediaFileId: 'song-id' },
    },
  }).ids, ['song-id'])
})

test('Exclude missing tracks', () => {
  assert.deepEqual(createPlaybackCommand({
    type: PLAYER_PLAY_TRACKS,
    data: {
      ...songs,
      b: { ...songs.b, missing: true },
    },
  }).ids, ['a', 'c'])
})

test('Exclude skipped tracks', () => {
  assert.deepEqual(createPlaybackCommand({
    type: PLAYER_PLAY_TRACKS,
    data: {
      ...songs,
      b: { ...songs.b, skipped: true },
    },
  }).ids, ['a', 'c'])
})

test('Allow explicitly selected skipped track', () => {
  const result = createPlaybackCommand({
    type: PLAYER_PLAY_TRACKS,
    id: 'b',
    data: {
      ...songs,
      b: { ...songs.b, skipped: true },
    },
  })

  assert.deepEqual(result.ids, ['a', 'b', 'c'])
  assert.equal(result.index, 1)
})

test('Ignore empty queue', () => {
  assert.equal(createPlaybackCommand({
    type: PLAYER_PLAY_TRACKS,
    data: {},
  }), null)
})

test('Reject radio playback', () => {
  assert.throws(() => createPlaybackCommand({
    type: PLAYER_SET_TRACK,
    data: { id: 'radio', isRadio: true },
  }), /Unsupported Home Server track/)
})

test('Reject tracks without identifier', () => {
  assert.throws(() => createPlaybackCommand({
    type: PLAYER_SET_TRACK,
    data: { title: 'Invalid track' },
  }), /Unsupported Home Server track/)
})

test('Create Play Next command', () => {
  assert.deepEqual(createPlaybackCommand({
    type: PLAYER_PLAY_NEXT,
    data: songs,
  }), {
    type: 'insertNext',
    ids: ['a', 'b', 'c'],
  })
})

test('Route playback to shared adapter', async () => {
  const calls = []

  const router = new PlaybackRouter({
    async replaceAndPlay(ids, index) {
      calls.push(['play', ids, index])
    },
    async appendTracks(ids) {
      calls.push(['append', ids])
    },
  })

  await router.execute({
    type: PLAYER_PLAY_TRACKS,
    data: songs,
    id: 'b',
  })

  await router.execute({
    type: PLAYER_ADD_TRACKS,
    data: { c: songs.c },
  })

  assert.deepEqual(calls, [
    ['play', ['a', 'b', 'c'], 1],
    ['append', ['c']],
  ])
})

test('Propagate adapter errors', async () => {
  const router = new PlaybackRouter({
    async replaceAndPlay() {
      throw new Error('Server unavailable')
    },
  })

  await assert.rejects(router.execute({
    type: PLAYER_PLAY_TRACKS,
    data: songs,
  }), /Server unavailable/)
})


test('Play Next excludes missing and skipped tracks', () => {
  assert.deepEqual(createPlaybackCommand({
    type: PLAYER_PLAY_NEXT,
    data: {
      a: songs.a,
      b: { ...songs.b, skipped: true },
      c: { ...songs.c, missing: true },
    },
  }), {
    type: 'insertNext',
    ids: ['a'],
  })
})

test('Play Next ignores empty selection', () => {
  assert.equal(createPlaybackCommand({
    type: PLAYER_PLAY_NEXT,
    data: {},
  }), null)
})

test('Play Next uses mediaFileId for playlist entries', () => {
  assert.deepEqual(createPlaybackCommand({
    type: PLAYER_PLAY_NEXT,
    data: {
      p: { id: 'entry-id', mediaFileId: 'song-id' },
    },
  }), {
    type: 'insertNext',
    ids: ['song-id'],
  })
})

test('Play Next rejects podcasts', () => {
  assert.throws(() => createPlaybackCommand({
    type: PLAYER_PLAY_NEXT,
    data: {
      p: { id: 'podcast', isPodcast: true },
    },
  }), /Unsupported Home Server track/)
})

test('Route Play Next to shared adapter', async () => {
  const calls = []

  const router = new PlaybackRouter({
    async insertNextTracks(ids) {
      calls.push(['insertNext', ids])
    },
  })

  await router.execute({
    type: PLAYER_PLAY_NEXT,
    data: songs,
  })

  assert.deepEqual(calls, [
    ['insertNext', ['a', 'b', 'c']],
  ])
})

test('Propagate Play Next adapter errors', async () => {
  const router = new PlaybackRouter({
    async insertNextTracks() {
      throw new Error('Insert failed')
    },
  })

  await assert.rejects(router.execute({
    type: PLAYER_PLAY_NEXT,
    data: songs,
  }), /Insert failed/)
})
