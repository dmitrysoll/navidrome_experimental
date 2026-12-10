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
