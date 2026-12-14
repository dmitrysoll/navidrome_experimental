import { test } from 'node:test'
import assert from 'node:assert/strict'

import playbackMiddleware, {
  registerServerPlayback,
} from '../../ui/src/audioplayer/jukebox/playbackMiddleware.js'

import {
  PLAYER_PLAY_NEXT,
} from '../../ui/src/actions/player.js'

const action = {
  type: PLAYER_PLAY_NEXT,
  data: {
    a: { id: 'a' },
    b: { id: 'b' },
  },
}

test('Local Play Next passes through Redux', () => {
  const calls = []

  const dispatch = playbackMiddleware()((value) => {
    calls.push(value)
    return value
  })

  assert.equal(dispatch(action), action)
  assert.deepEqual(calls, [action])
})

test('Server Play Next bypasses local Redux queue', async () => {
  const calls = []

  const unregister = registerServerPlayback({
    async insertNextTracks(ids) {
      calls.push(ids)
    },
  })

  try {
    const dispatch = playbackMiddleware()(() => {
      assert.fail('Local queue must not be modified')
    })

    await dispatch(action)

    assert.deepEqual(calls, [['a', 'b']])
  } finally {
    unregister()
  }
})

test('Server middleware preserves unrelated actions', () => {
  const unregister = registerServerPlayback({})

  try {
    const other = { type: 'OTHER' }

    const dispatch = playbackMiddleware()(
      (value) => value,
    )

    assert.equal(dispatch(other), other)
  } finally {
    unregister()
  }
})

test('Server errors reach interface callback', async () => {
  const errors = []

  const unregister = registerServerPlayback({
    async insertNextTracks() {
      throw new Error('Server unavailable')
    },
  }, error => errors.push(error.message))

  try {
    const dispatch = playbackMiddleware()(() => {
      assert.fail('Unexpected local playback')
    })

    await dispatch(action)

    assert.deepEqual(errors, ['Server unavailable'])
  } finally {
    unregister()
  }
})

test('Unregister restores local playback routing', () => {
  const unregister = registerServerPlayback({})

  unregister()

  const dispatch = playbackMiddleware()(
    (value) => value,
  )

  assert.equal(dispatch(action), action)
})

test('Old registration cannot disconnect newer adapter', async () => {
  const calls = []

  const old = registerServerPlayback({})

  const current = registerServerPlayback({
    async insertNextTracks(ids) {
      calls.push(ids)
    },
  })

  try {
    old()

    const dispatch = playbackMiddleware()(() => {
      assert.fail('Unexpected local playback')
    })

    await dispatch(action)

    assert.deepEqual(calls, [['a', 'b']])
  } finally {
    current()
  }
})
