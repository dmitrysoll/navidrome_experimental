import test from 'node:test'
import assert from 'node:assert/strict'
import JukeboxAudioAdapter from '../../ui/src/audioplayer/jukebox/JukeboxAudioAdapter.js'

function setup() {
  const calls = []

  const state = {
    currentIndex: 0,
    playing: true,
    position: 15,
    gain: 0.5,
    entry: [
      { id: 'a', duration: 180 },
      { id: 'b', duration: 200 },
      { id: 'c', duration: 220 },
    ],
  }

  const client = {
    async remove(index) {
      calls.push(['remove', index])
      state.entry.splice(index, 1)
    },

    async clear() {
      calls.push(['clear'])
      state.entry = []
      state.currentIndex = -1
      state.playing = false
      state.position = 0
    },

    async get() {
      calls.push(['get'])
      return {
        ...state,
        entry: [...state.entry],
      }
    },
  }

  const adapter = new JukeboxAudioAdapter(client)

  adapter.updateState({
    ...state,
    entry: [...state.entry],
  })

  return { adapter, calls, client }
}

test('removeTrack updates the server queue', async () => {
  const { adapter, calls } = setup()

  await adapter.removeTrack(1)

  assert.deepEqual(calls, [['remove', 1], ['get']])
  assert.deepEqual(
    adapter.getState().entry.map(track => track.id),
    ['a', 'c'],
  )
  assert.equal(adapter.getState().playing, true)
  assert.equal(adapter.getState().position, 15)
})

test('removeTrack rejects invalid indexes', async () => {
  const { adapter, calls } = setup()

  for (const index of [-1, 3, 100, 1.5, NaN, '1']) {
    await assert.rejects(
      adapter.removeTrack(index),
      RangeError,
    )
  }

  assert.deepEqual(calls, [])
  assert.equal(adapter.getState().entry.length, 3)
})

test('clearQueue resets playback state', async () => {
  const { adapter, calls } = setup()

  await adapter.clearQueue()

  assert.deepEqual(calls, [['clear'], ['get']])
  assert.deepEqual(adapter.getState().entry, [])
  assert.equal(adapter.getState().currentIndex, -1)
  assert.equal(adapter.getState().playing, false)
  assert.equal(adapter.getState().position, 0)
  assert.equal(adapter.getState().currentTrack, null)
})

test('queue mutations execute sequentially', async () => {
  const { adapter, calls } = setup()

  await Promise.all([
    adapter.removeTrack(1),
    adapter.clearQueue(),
  ])

  assert.deepEqual(calls, [
    ['remove', 1],
    ['get'],
    ['clear'],
    ['get'],
  ])

  assert.deepEqual(adapter.getState().entry, [])
})

test('failed removal preserves adapter state', async () => {
  const { adapter, client } = setup()

  client.remove = async () => {
    throw new Error('Server error')
  }

  await assert.rejects(
    adapter.removeTrack(1),
    /Server error/,
  )

  assert.equal(adapter.getState().entry.length, 3)
  assert.equal(adapter.getState().playing, true)
})

test('removal notifies playback subscribers', async () => {
  const { adapter } = setup()
  const snapshots = []

  const unsubscribe = adapter.subscribe((state, event) => {
    snapshots.push({ state, event })
  })

  await adapter.removeTrack(1)

  assert.equal(snapshots.length, 1)
  assert.equal(snapshots[0].event, 'statuschange')
  assert.equal(snapshots[0].state.entry.length, 2)

  unsubscribe()
})
