import { test } from 'node:test'
import assert from 'node:assert/strict'
import JukeboxClient from '../../ui/src/audioplayer/jukebox/JukeboxClient.js'

const commands = [
  ['status', [], { action: 'status' }],
  ['get', [], { action: 'get' }],
  ['set', [['track-1', 'track-2']], {
    action: 'set',
    id: ['track-1', 'track-2'],
  }],
  ['start', [], { action: 'start' }],
  ['stop', [], { action: 'stop' }],
  ['skip', [2, 45], {
    action: 'skip',
    index: 2,
    offset: 45,
  }],
  ['add', [['track-3']], {
    action: 'add',
    id: ['track-3'],
  }],
  ['insertNext', [['track-4', 'track-5']], {
    action: 'insertNext',
    id: ['track-4', 'track-5'],
  }],
  ['remove', [1], {
    action: 'remove',
    index: 1,
  }],
  ['clear', [], { action: 'clear' }],
  ['shuffle', [], { action: 'shuffle' }],
  ['setGain', [0.5], {
    action: 'setGain',
    gain: 0.5,
  }],
]

for (const [method, args, expected] of commands) {
  test(`Jukebox: ${method}`, async () => {
    const client = new JukeboxClient(async (command, params) => {
      assert.equal(command, 'jukeboxControl')
      assert.deepEqual(params, expected)
      return { playing: true }
    })

    const result = await client[method](...args)
    assert.deepEqual(result, { playing: true })
  })
}

test('Gain cannot exceed 1', async () => {
  const client = new JukeboxClient(async (_, params) => params)
  assert.equal((await client.setGain(2)).gain, 1)
})

test('Gain cannot be negative', async () => {
  const client = new JukeboxClient(async (_, params) => params)
  assert.equal((await client.setGain(-1)).gain, 0)
})

test('Negative seek offset becomes zero', async () => {
  const client = new JukeboxClient(async (_, params) => params)
  assert.equal((await client.skip(0, -10)).offset, 0)
})

test('Seek offset is an integer', async () => {
  const client = new JukeboxClient(async (_, params) => params)
  assert.equal((await client.skip(0, 45.8)).offset, 45)
})

test('Request errors are propagated', async () => {
  const client = new JukeboxClient(async () => {
    throw new Error('Connection failed')
  })

  await assert.rejects(client.status(), /Connection failed/)
})
