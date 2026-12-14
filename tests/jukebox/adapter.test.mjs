import { test } from 'node:test'
import assert from 'node:assert/strict'
import JukeboxAudioAdapter from '../../ui/src/audioplayer/jukebox/JukeboxAudioAdapter.js'

function createMock() {
  const calls = []

  let entry = [
    { id: 'track-1', duration: 180 },
    { id: 'track-2', duration: 240 },
    { id: 'track-3', duration: 300 },
  ]

  let state = {
    currentIndex: 0,
    playing: false,
    position: 0,
    gain: 1,
  }

  const client = {
    async status() {
      calls.push(['status'])
      return { ...state }
    },

    async get() {
      calls.push(['get'])
      return { ...state, entry: [...entry] }
    },

    async start() {
      calls.push(['start'])
      state.playing = true
      return { ...state }
    },

    async stop() {
      calls.push(['stop'])
      state.playing = false
      return { ...state }
    },

    async skip(index, offset = 0) {
      calls.push(['skip', index, offset])
      state.currentIndex = index
      state.position = offset
      return { ...state }
    },

    async setGain(gain) {
      calls.push(['setGain', gain])
      state.gain = gain
      return { ...state }
    },

    async set(ids) {
      calls.push(['set', ids])
      entry = ids.map(id => ({ id, duration: 180 }))
      state.currentIndex = 0
      state.position = 0
      state.playing = false
      return { ...state }
    },

    async add(ids) {
      calls.push(['add', ids])
      entry.push(...ids.map(id => ({
        id,
        duration: 180,
      })))
      if (state.currentIndex < 0 && entry.length) {
        state.currentIndex = 0
      }
      return { ...state }
    },

    async insertNext(ids) {
      calls.push(['insertNext', ids])

      const index = Math.max(0, state.currentIndex + 1)

      entry.splice(index, 0, ...ids.map(id => ({
        id,
        duration: 180,
      })))

      if (state.currentIndex < 0 && entry.length) {
        state.currentIndex = 0
      }

      return { ...state }
    },

    async clear() {
      calls.push(['clear'])
      entry = []
      state.currentIndex = -1
      state.position = 0
      state.playing = false
      return { ...state }
    },
  }

  return {
    client,
    calls,
    adapter: new JukeboxAudioAdapter(client),
  }
}

test('Load server queue', async () => {
  const { adapter } = createMock()
  await adapter.refreshQueue()

  assert.equal(adapter.state.entry.length, 3)
  assert.equal(adapter.currentIndex, 0)
  assert.equal(adapter.currentTrack.id, 'track-1')
  assert.equal(adapter.duration, 180)
})

test('Play', async () => {
  const { adapter } = createMock()
  await adapter.play()
  assert.equal(adapter.paused, false)
})

test('Pause', async () => {
  const { adapter } = createMock()
  await adapter.play()
  await adapter.pause()
  assert.equal(adapter.paused, true)
})

test('Toggle playback', async () => {
  const { adapter } = createMock()

  await adapter.togglePlay()
  assert.equal(adapter.paused, false)

  await adapter.togglePlay()
  assert.equal(adapter.paused, true)
})

test('Next track', async () => {
  const { adapter } = createMock()
  await adapter.refreshQueue()
  await adapter.playNext()

  assert.equal(adapter.currentIndex, 1)
  assert.equal(adapter.currentTrack.id, 'track-2')
  assert.equal(adapter.duration, 240)
  assert.equal(adapter.paused, false)
})

test('Previous track', async () => {
  const { adapter } = createMock()
  await adapter.refreshQueue()
  await adapter.playByIndex(2)
  await adapter.playPrev()

  assert.equal(adapter.currentIndex, 1)
})

test('Select track by index', async () => {
  const { adapter } = createMock()
  await adapter.refreshQueue()
  await adapter.playByIndex(2, 45)

  assert.equal(adapter.currentIndex, 2)
  assert.equal(adapter.currentTime, 45)
  assert.equal(adapter.paused, false)
})

test('Seek', async () => {
  const { adapter } = createMock()
  await adapter.refreshQueue()
  await adapter.seek(75)

  assert.equal(adapter.currentTime, 75)
})

test('Volume', async () => {
  const { adapter } = createMock()
  await adapter.setVolume(0.35)

  assert.equal(adapter.volume, 0.35)
})

test('Replace queue', async () => {
  const { adapter } = createMock()
  await adapter.setQueue(['new-1', 'new-2'])

  assert.equal(adapter.state.entry.length, 2)
  assert.equal(adapter.currentTrack.id, 'new-1')
})

test('Clear queue', async () => {
  const { adapter } = createMock()
  await adapter.setQueue([])

  assert.equal(adapter.state.entry.length, 0)
  assert.equal(adapter.currentIndex, -1)
  assert.equal(adapter.currentTrack, null)
})

test('Playback events', async () => {
  const { adapter } = createMock()
  const events = []

  for (const name of ['play', 'pause']) {
    adapter.addEventListener(name, () => events.push(name))
  }

  await adapter.play()
  await adapter.pause()

  assert.deepEqual(events, ['play', 'pause'])
})

test('Track change event', async () => {
  const { adapter } = createMock()
  await adapter.refreshQueue()

  let count = 0
  adapter.addEventListener('trackchange', () => count++)

  await adapter.playNext()

  assert.equal(count, 1)
})

test('Time update event', async () => {
  const { adapter } = createMock()
  await adapter.refreshQueue()

  let count = 0
  adapter.addEventListener('timeupdate', () => count++)

  await adapter.seek(60)

  assert.equal(count, 1)
})

test('Volume change event', async () => {
  const { adapter } = createMock()

  let count = 0
  adapter.addEventListener('volumechange', () => count++)

  await adapter.setVolume(0.5)

  assert.equal(count, 1)
})

test('Commands execute sequentially', async () => {
  const { adapter, calls } = createMock()

  await Promise.all([
    adapter.play(),
    adapter.setVolume(0.5),
    adapter.pause(),
  ])

  assert.deepEqual(calls, [
    ['start'],
    ['setGain', 0.5],
    ['stop'],
  ])

  assert.equal(adapter.paused, true)
})

test('Recovery after failed command', async () => {
  const { adapter, client } = createMock()

  client.status = async () => {
    throw new Error('Connection failed')
  }

  await assert.rejects(adapter.refresh(), /Connection failed/)

  await adapter.play()

  assert.equal(adapter.paused, false)
})

test('Reject invalid track index', async () => {
  const { adapter } = createMock()
  await adapter.refreshQueue()

  await assert.rejects(
    adapter.playByIndex(99),
    /Invalid queue index/,
  )
})

test('Destroy does not stop server playback', async () => {
  const { adapter, calls } = createMock()

  await adapter.play()
  adapter.destroy()

  assert.equal(adapter.paused, false)
  assert.equal(adapter.monitoring, false)
  assert.equal(adapter.timer, null)
  assert.deepEqual(calls, [['start']])
})

test('Stop monitoring without stopping playback', async () => {
  const { adapter, calls } = createMock()

  await adapter.play()
  adapter.startMonitoring()
  await adapter.pending

  adapter.stopMonitoring()

  assert.equal(adapter.monitoring, false)
  assert.equal(adapter.timer, null)
  assert.equal(adapter.paused, false)
  assert.equal(calls.some(call => call[0] === 'stop'), false)
})


test('Replace queue and start playback', async () => {
  const { adapter, calls } = createMock()

  await adapter.replaceAndPlay(['a', 'b', 'c'], 1)

  assert.deepEqual(calls, [
    ['set', ['a', 'b', 'c']],
    ['skip', 1, 0],
    ['start'],
    ['get'],
  ])

  assert.equal(adapter.currentTrack.id, 'b')
  assert.equal(adapter.paused, false)
  assert.equal(adapter.currentIndex, 1)
})

test('Replace and play rejects empty queue', async () => {
  const { adapter, calls } = createMock()

  await assert.rejects(
    adapter.replaceAndPlay([]),
    /Invalid playback queue/,
  )

  assert.deepEqual(calls, [])
})

test('Replace and play rejects invalid index', async () => {
  const { adapter, calls } = createMock()

  await assert.rejects(
    adapter.replaceAndPlay(['a'], 5),
    /Invalid playback queue/,
  )

  assert.deepEqual(calls, [])
})

test('Append tracks without interrupting playback', async () => {
  const { adapter, calls } = createMock()

  await adapter.refreshQueue()
  await adapter.playByIndex(1, 45)

  calls.length = 0

  await adapter.appendTracks(['new-1', 'new-2'])

  assert.deepEqual(calls, [
    ['add', ['new-1', 'new-2']],
    ['get'],
  ])

  assert.equal(adapter.currentTrack.id, 'track-2')
  assert.equal(adapter.currentTime, 45)
  assert.equal(adapter.paused, false)
  assert.equal(adapter.state.entry.length, 5)
})

test('Catalog and player commands execute sequentially', async () => {
  const { adapter, calls } = createMock()

  await Promise.all([
    adapter.replaceAndPlay(['a', 'b', 'c'], 0),
    adapter.playNext(),
    adapter.setVolume(0.5),
  ])

  assert.deepEqual(calls, [
    ['set', ['a', 'b', 'c']],
    ['skip', 0, 0],
    ['start'],
    ['get'],
    ['skip', 1, 0],
    ['start'],
    ['setGain', 0.5],
  ])

  assert.equal(adapter.currentTrack.id, 'b')
  assert.equal(adapter.volume, 0.5)
})

test('Append tracks preserves paused playback', async () => {
  const { adapter } = createMock()

  await adapter.refreshQueue()
  await adapter.appendTracks(['new-1'])

  assert.equal(adapter.paused, true)
  assert.equal(adapter.state.entry.length, 4)
})


test('Insert next without interrupting playback', async () => {
  const { adapter, calls } = createMock()

  await adapter.refreshQueue()
  await adapter.playByIndex(1, 45)
  await adapter.setVolume(0.35)

  calls.length = 0

  await adapter.insertNextTracks(['x', 'y'])

  assert.deepEqual(calls, [
    ['insertNext', ['x', 'y']],
    ['get'],
  ])

  assert.deepEqual(
    adapter.state.entry.map(track => track.id),
    ['track-1', 'track-2', 'x', 'y', 'track-3'],
  )

  assert.equal(adapter.currentTrack.id, 'track-2')
  assert.equal(adapter.currentIndex, 1)
  assert.equal(adapter.currentTime, 45)
  assert.equal(adapter.volume, 0.35)
  assert.equal(adapter.paused, false)
})

test('Insert next preserves paused playback', async () => {
  const { adapter } = createMock()

  await adapter.refreshQueue()
  await adapter.insertNextTracks(['x'])

  assert.equal(adapter.paused, true)
  assert.equal(adapter.currentTrack.id, 'track-1')
  assert.equal(adapter.state.entry[1].id, 'x')
})

test('Insert next into empty queue without starting playback', async () => {
  const { adapter } = createMock()

  await adapter.setQueue([])
  await adapter.insertNextTracks(['x', 'y'])

  assert.equal(adapter.currentIndex, 0)
  assert.equal(adapter.currentTrack.id, 'x')
  assert.equal(adapter.paused, true)
})

test('Insert next with empty list does not modify queue', async () => {
  const { adapter, calls } = createMock()

  await adapter.refreshQueue()

  const previous = adapter.getState()
  calls.length = 0

  await adapter.insertNextTracks([])

  assert.deepEqual(calls, [['get']])
  assert.deepEqual(adapter.getState(), previous)
})

test('Repeated Play Next preserves batch order', async () => {
  const { adapter } = createMock()

  await adapter.refreshQueue()
  await adapter.insertNextTracks(['x', 'y'])
  await adapter.insertNextTracks(['z'])

  assert.deepEqual(
    adapter.state.entry.map(track => track.id),
    ['track-1', 'z', 'x', 'y', 'track-2', 'track-3'],
  )
})

test('Play Next and Play Later execute sequentially', async () => {
  const { adapter, calls } = createMock()

  await adapter.refreshQueue()
  calls.length = 0

  await Promise.all([
    adapter.insertNextTracks(['x']),
    adapter.appendTracks(['y']),
    adapter.playNext(),
  ])

  assert.deepEqual(calls, [
    ['insertNext', ['x']],
    ['get'],
    ['add', ['y']],
    ['get'],
    ['skip', 1, 0],
    ['start'],
  ])

  assert.equal(adapter.currentTrack.id, 'x')
  assert.equal(adapter.paused, false)
})

test('Insert next errors are propagated and queue recovers', async () => {
  const { adapter, client } = createMock()

  await adapter.refreshQueue()

  const previous = adapter.getState()

  client.insertNext = async () => {
    throw new Error('Insert failed')
  }

  await assert.rejects(
    adapter.insertNextTracks(['x']),
    /Insert failed/,
  )

  assert.deepEqual(adapter.getState(), previous)

  await adapter.appendTracks(['y'])

  assert.equal(adapter.state.entry.at(-1).id, 'y')
})
