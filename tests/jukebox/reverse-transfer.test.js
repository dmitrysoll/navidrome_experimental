import test from 'node:test'
import assert from 'node:assert/strict'

import PlaybackController from '../../ui/src/audioplayer/jukebox/PlaybackController.js'

function setup(playing = true) {
  const calls = []

  const state = {
    playing,
    currentIndex: 1,
    position: 42,
    gain: 0.6,
    entry: [
      { id: 'track-a' },
      { id: 'track-b' },
      { id: 'track-a' },
    ],
  }

  const adapter = {
    getState() {
      return {
        ...state,
        entry: state.entry.slice(),
      }
    },

    async refreshQueue() {
      calls.push('refresh')
    },

    async pause() {
      calls.push('pause')
      state.playing = false
    },

    async play() {
      calls.push('play')
      state.playing = true
    },

    stopMonitoring() {
      calls.push('stopMonitoring')
    },

    startMonitoring() {
      calls.push('startMonitoring')
    },
  }

  const controller = new PlaybackController(adapter)
  controller.device = 'server'

  const handlers = {
    async prepareLocal(snapshot) {
      calls.push('prepareLocal')
      assert.equal(state.playing, false)
      assert.equal(snapshot.playing, playing)
    },

    async cancelLocal() {
      calls.push('cancelLocal')
    },
  }

  return { controller, adapter, state, handlers, calls }
}

test('Transfer active server playback to local', async () => {
  const { controller, state, handlers, calls } = setup()

  const result = await controller.switchToLocal(handlers)

  assert.equal(controller.device, 'local')
  assert.equal(controller.switching, false)
  assert.equal(state.playing, false)
  assert.equal(result.playing, true)

  assert.deepEqual(calls, [
    'refresh',
    'pause',
    'refresh',
    'stopMonitoring',
    'prepareLocal',
  ])
})

test('Preserve queue order and duplicate tracks', async () => {
  const { controller, handlers } = setup()

  const result = await controller.switchToLocal(handlers)

  assert.deepEqual(
    result.entry.map((item) => item.id),
    ['track-a', 'track-b', 'track-a'],
  )

  assert.equal(result.currentIndex, 1)
  assert.equal(result.position, 42)
  assert.equal(result.gain, 0.6)
})

test('Transfer paused playback without starting audio', async () => {
  const { controller, state, handlers, calls } = setup(false)

  const result = await controller.switchToLocal(handlers)

  assert.equal(result.playing, false)
  assert.equal(state.playing, false)
  assert.equal(controller.device, 'local')
  assert.ok(!calls.includes('pause'))
  assert.ok(!calls.includes('play'))
})

test('Resume server after local preparation failure', async () => {
  const { controller, state, handlers, calls } = setup()

  handlers.prepareLocal = async () => {
    throw new Error('Browser playback failed')
  }

  await assert.rejects(
    controller.switchToLocal(handlers),
    /Browser playback failed/,
  )

  assert.equal(controller.device, 'server')
  assert.equal(controller.switching, false)
  assert.equal(state.playing, true)

  assert.deepEqual(calls.slice(-3), [
    'cancelLocal',
    'play',
    'startMonitoring',
  ])
})

test('Keep paused server paused after local failure', async () => {
  const { controller, state, handlers, calls } = setup(false)

  handlers.prepareLocal = async () => {
    throw new Error('Browser playback failed')
  }

  await assert.rejects(
    controller.switchToLocal(handlers),
    /Browser playback failed/,
  )

  assert.equal(controller.device, 'server')
  assert.equal(state.playing, false)
  assert.ok(!calls.includes('play'))
})

test('Do not start local audio when server pause fails', async () => {
  const { controller, adapter, handlers, calls } = setup()

  adapter.pause = async () => {
    throw new Error('Server unavailable')
  }

  await assert.rejects(
    controller.switchToLocal(handlers),
    /Server unavailable/,
  )

  assert.equal(controller.device, 'server')
  assert.equal(controller.switching, false)
  assert.ok(!calls.includes('prepareLocal'))
})

test('Do not resume server when local cleanup fails', async () => {
  const { controller, state, handlers, calls } = setup()

  handlers.prepareLocal = async () => {
    throw new Error('Browser playback failed')
  }

  handlers.cancelLocal = async () => {
    throw new Error('Local cleanup failed')
  }

  await assert.rejects(
    controller.switchToLocal(handlers),
    /Local playback state is uncertain/,
  )

  assert.equal(controller.device, 'server')
  assert.equal(state.playing, false)
  assert.ok(!calls.includes('play'))
})

test('Ignore concurrent reverse transfers', async () => {
  const { controller, handlers, calls } = setup()

  await Promise.all([
    controller.switchToLocal(handlers),
    controller.switchToLocal(handlers),
  ])

  assert.equal(
    calls.filter((name) => name === 'prepareLocal').length,
    1,
  )
})

test('Transfer an empty server queue', async () => {
  const { controller, state, handlers } = setup(false)

  state.entry = []
  state.currentIndex = -1
  state.position = 0

  const result = await controller.switchToLocal(handlers)

  assert.deepEqual(result.entry, [])
  assert.equal(result.currentIndex, -1)
  assert.equal(controller.device, 'local')
})

test('Ignore reverse transfer when already local', async () => {
  const { controller, handlers, calls } = setup()

  controller.device = 'local'

  await controller.switchToLocal(handlers)

  assert.equal(calls.length, 0)
})

test('Reject missing local playback handlers', async () => {
  const { controller, calls } = setup()

  await assert.rejects(
    controller.switchToLocal({}),
    /Local playback handlers are unavailable/,
  )

  assert.equal(calls.length, 0)
})

test('Reject transfer if server continues playing', async () => {
  const { controller, adapter, handlers, calls } = setup()

  adapter.pause = async () => {}

  await assert.rejects(
    controller.switchToLocal(handlers),
    /Server playback is still active/,
  )

  assert.ok(!calls.includes('prepareLocal'))
  assert.equal(controller.device, 'server')
})
