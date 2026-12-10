import test from 'node:test'
import assert from 'node:assert/strict'

import PlaybackController from '../../ui/src/audioplayer/jukebox/PlaybackController.js'

function setup({ playing = true, serverPlaying = false } = {}) {
  const calls = []

  const audio = {
    paused: !playing,
    currentTime: 42.8,
    volume: 0.7,

    pause() {
      calls.push(['local.pause'])
      this.paused = true
    },

    async play() {
      calls.push(['local.play'])
      this.paused = false
    },
  }

  const adapter = {
    paused: !serverPlaying,
    state: {},

    async refreshQueue() {
      calls.push(['server.refreshQueue'])
    },

    async setQueue(ids) {
      calls.push(['server.setQueue', ids])
    },

    async setVolume(volume) {
      calls.push(['server.setVolume', volume])
    },

    async playByIndex(index, position) {
      calls.push(['server.playByIndex', index, position])
      this.paused = false
    },

    async pause() {
      calls.push(['server.pause'])
      this.paused = true
    },

    async refresh() {
      calls.push(['server.refresh'])
    },

    startMonitoring() {
      calls.push(['server.startMonitoring'])
    },

    stopMonitoring() {
      calls.push(['server.stopMonitoring'])
    },

    client: {
      async skip(index, position) {
        calls.push(['server.skip', index, position])
      },
    },
  }

  const queue = [
    { trackId: 'track-1' },
    { trackId: 'track-2' },
    { trackId: 'track-3' },
  ]

  const controller = new PlaybackController(adapter)
  const input = { audio, queue, index: 1 }

  return { controller, adapter, audio, input, calls }
}

test('Transfer active playback to server', async () => {
  const { controller, input, audio, adapter } = setup()

  await controller.switchToServer(input)

  assert.equal(controller.device, 'server')
  assert.equal(audio.paused, true)
  assert.equal(adapter.paused, false)
})

test('Preserve queue order, index and position', async () => {
  const { controller, input, calls } = setup()

  await controller.switchToServer(input)

  assert.deepEqual(calls, [
    ['server.refreshQueue'],
    ['local.pause'],
    ['server.setQueue', ['track-1', 'track-2', 'track-3']],
    ['server.setVolume', 0.7],
    ['server.playByIndex', 1, 42.8],
    ['server.startMonitoring'],
  ])
})

test('Transfer paused playback without starting server', async () => {
  const { controller, input, adapter, calls } = setup({
    playing: false,
  })

  await controller.switchToServer(input)

  assert.equal(controller.device, 'server')
  assert.equal(adapter.paused, true)

  assert.ok(calls.some(([name]) => name === 'server.skip'))
  assert.ok(!calls.some(([name]) => name === 'server.playByIndex'))
})

test('Do not interrupt active server playback', async () => {
  const { controller, input, audio, calls } = setup({
    serverPlaying: true,
  })

  await assert.rejects(
    controller.switchToServer(input),
    /already playing/,
  )

  assert.equal(controller.device, 'local')
  assert.equal(audio.paused, false)
  assert.deepEqual(calls, [['server.refreshQueue']])
})

test('Reject empty queue', async () => {
  const { controller, input, calls } = setup()

  await assert.rejects(
    controller.switchToServer({ ...input, queue: [] }),
    /queue is empty/,
  )

  assert.equal(calls.length, 0)
})

test('Reject radio tracks', async () => {
  const { controller, input, calls } = setup()

  input.queue.push({ trackId: 'radio-1', isRadio: true })

  await assert.rejects(
    controller.switchToServer(input),
    /unsupported tracks/,
  )

  assert.equal(calls.length, 0)
})

test('Reject missing track ID', async () => {
  const { controller, input } = setup()

  input.queue.push({})

  await assert.rejects(
    controller.switchToServer(input),
    /unsupported tracks/,
  )
})

test('Reject invalid index', async () => {
  const { controller, input } = setup()

  await assert.rejects(
    controller.switchToServer({ ...input, index: 99 }),
    /Invalid playback index/,
  )
})

test('Reject missing audio instance', async () => {
  const { controller, input } = setup()

  await assert.rejects(
    controller.switchToServer({ ...input, audio: null }),
    /Local audio is unavailable/,
  )
})

test('Resume local playback after server failure', async () => {
  const { controller, adapter, audio, input, calls } = setup()

  adapter.playByIndex = async () => {
    throw new Error('Server playback failed')
  }

  await assert.rejects(
    controller.switchToServer(input),
    /Server playback failed/,
  )

  assert.equal(controller.device, 'local')
  assert.equal(controller.switching, false)
  assert.equal(audio.paused, false)

  assert.deepEqual(calls.slice(-2), [
    ['server.pause'],
    ['local.play'],
  ])
})

test('Keep local playback paused if server state is uncertain', async () => {
  const { controller, adapter, audio, input } = setup()

  adapter.playByIndex = async () => {
    throw new Error('Playback failed')
  }

  adapter.pause = async () => {
    throw new Error('Connection lost')
  }

  await assert.rejects(
    controller.switchToServer(input),
    /Server playback state is uncertain/,
  )

  assert.equal(audio.paused, true)
  assert.equal(controller.switching, false)
})

test('Ignore repeated switching requests', async () => {
  const { controller, input, calls } = setup()

  await Promise.all([
    controller.switchToServer(input),
    controller.switchToServer(input),
  ])

  assert.equal(
    calls.filter(([name]) => name === 'server.setQueue').length,
    1,
  )
})

test('Destroy controller without stopping server playback', async () => {
  const { controller, adapter, input, calls } = setup()

  await controller.switchToServer(input)

  controller.destroy()

  assert.equal(adapter.paused, false)
  assert.deepEqual(calls.at(-1), ['server.stopMonitoring'])
})
