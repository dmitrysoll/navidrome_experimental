import test from 'node:test'
import assert from 'node:assert/strict'
import mapServerQueue from '../../ui/src/audioplayer/jukebox/mapServerQueue.js'

let counter = 0

const createTrack = (entry) => ({
  trackId: entry.mediaFileId || entry.id,
  uuid: `queue-${++counter}`,
  name: entry.title,
  song: entry,
})

const first = { id: 'a', title: 'First It Giveth' }
const second = { id: 'b', title: 'Battery Acid' }

test('maps server queue entries', () => {
  const queue = mapServerQueue(
    [first, second], [], createTrack,
  )

  assert.deepEqual(
    queue.map((item) => item.trackId),
    ['a', 'b'],
  )
})

test('preserves existing queue identities', () => {
  const previous = mapServerQueue(
    [first, second], [], createTrack,
  )

  const queue = mapServerQueue(
    [first, second], previous, createTrack,
  )

  assert.deepEqual(queue, previous)
  assert.equal(queue[0], previous[0])
})

test('preserves duplicate tracks', () => {
  const queue = mapServerQueue(
    [first, first], [], createTrack,
  )

  assert.equal(queue.length, 2)
  assert.equal(queue[0].trackId, queue[1].trackId)
  assert.notEqual(queue[0].uuid, queue[1].uuid)
})

test('preserves duplicate identities on refresh', () => {
  const previous = mapServerQueue(
    [first, first], [], createTrack,
  )

  const queue = mapServerQueue(
    [first, first], previous, createTrack,
  )

  assert.deepEqual(queue, previous)
})

test('follows server queue order', () => {
  const previous = mapServerQueue(
    [first, second], [], createTrack,
  )

  const queue = mapServerQueue(
    [second, first], previous, createTrack,
  )

  assert.equal(queue[0], previous[1])
  assert.equal(queue[1], previous[0])
})

test('removes tracks missing from server queue', () => {
  const previous = mapServerQueue(
    [first, second], [], createTrack,
  )

  const queue = mapServerQueue(
    [second], previous, createTrack,
  )

  assert.equal(queue.length, 1)
  assert.equal(queue[0], previous[1])
})

test('adds new server tracks', () => {
  const previous = mapServerQueue(
    [first], [], createTrack,
  )

  const queue = mapServerQueue(
    [first, second], previous, createTrack,
  )

  assert.equal(queue[0], previous[0])
  assert.equal(queue[1].trackId, 'b')
})

test('handles empty server queue', () => {
  const previous = mapServerQueue(
    [first], [], createTrack,
  )

  assert.deepEqual(
    mapServerQueue([], previous, createTrack),
    [],
  )
})

test('rejects invalid server entries', () => {
  assert.throws(
    () => mapServerQueue([{}], [], createTrack),
    /Invalid server queue entry/,
  )
})
