import test from 'node:test'
import assert from 'node:assert/strict'
import JukeboxAudioAdapter from '../../ui/src/audioplayer/jukebox/JukeboxAudioAdapter.js'

test('Initial playback state', () => {
  const adapter = new JukeboxAudioAdapter({})

  assert.deepEqual(adapter.getState(), {
    playing: false,
    position: 0,
    duration: 0,
    gain: 1,
    currentIndex: -1,
    currentTrack: null,
    entry: [],
  })
})

test('Current track and playback state', () => {
  const adapter = new JukeboxAudioAdapter({})
  const track = { id: 'track-1', duration: 192 }

  adapter.updateState({
    playing: true,
    position: 42,
    gain: 0.7,
    currentIndex: 0,
    entry: [track],
  })

  const state = adapter.getState()

  assert.equal(state.playing, true)
  assert.equal(state.position, 42)
  assert.equal(state.duration, 192)
  assert.equal(state.gain, 0.7)
  assert.equal(state.currentIndex, 0)
  assert.deepEqual(state.currentTrack, track)
})

test('Queue snapshot is a separate array', () => {
  const adapter = new JukeboxAudioAdapter({})

  adapter.updateState({
    entry: [{ id: 'track-1' }],
  })

  const state = adapter.getState()
  state.entry.push({ id: 'track-2' })

  assert.equal(adapter.getState().entry.length, 1)
})

test('Subscribe to playback state', () => {
  const adapter = new JukeboxAudioAdapter({})
  const events = []

  const unsubscribe = adapter.subscribe((state, event) => {
    events.push({ state, event })
  })

  adapter.updateState({
    playing: true,
    position: 15,
  })

  assert.equal(events.length, 1)
  assert.equal(events[0].event, 'statuschange')
  assert.equal(events[0].state.playing, true)
  assert.equal(events[0].state.position, 15)

  unsubscribe()
})

test('Unsubscribe from playback state', () => {
  const adapter = new JukeboxAudioAdapter({})
  let calls = 0

  const unsubscribe = adapter.subscribe(() => {
    calls++
  })

  adapter.updateState({ position: 10 })
  unsubscribe()
  adapter.updateState({ position: 20 })

  assert.equal(calls, 1)
})

test('Subscriber receives command errors', async () => {
  const adapter = new JukeboxAudioAdapter({
    status: async () => {
      throw new Error('Connection lost')
    },
  })

  const events = []

  const unsubscribe = adapter.subscribe((state, event) => {
    events.push(event)
  })

  await assert.rejects(
    adapter.refresh(),
    /Connection lost/,
  )

  assert.deepEqual(events, ['error'])
  unsubscribe()
})
