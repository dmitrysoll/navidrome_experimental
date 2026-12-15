import React from 'react'
import { act, render } from '@testing-library/react'
import MusicPlayer from 'navidrome-music-player/es/index.js'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('sortablejs', () => ({
  default: class Sortable {
    static mount() {}
    destroy() {}
  },
  Swap: class Swap {},
}))

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
})

afterEach(() => vi.unstubAllGlobals())

it('omits the audio source for an empty queue', () => {
  render(<MusicPlayer audioLists={[]} />)
  expect(document.querySelector('audio')).not.toHaveAttribute('src')
})

it('sets the audio source only when the stream URL is ready', async () => {
  let resolveUrl
  const url = new Promise((resolve) => {
    resolveUrl = resolve
  })
  render(<MusicPlayer audioLists={[{ name: 'Track', musicSrc: () => url }]} />)
  const audio = document.querySelector('audio')
  expect(audio).not.toHaveAttribute('src')
  await act(async () => resolveUrl('/rest/stream?id=1'))
  expect(audio).toHaveAttribute('src', '/rest/stream?id=1')
})

it.each([
  [false, 'Click to pause'],
  [true, 'Click to play'],
])(
  'reflects the local audio after transfer when paused=%s',
  (paused, title) => {
    render(
      <MusicPlayer
        mode="full"
        locale="en_US"
        autoPlay={false}
        suspendAutoplay
        audioLists={[{ name: 'Transferred track', musicSrc: '/stream' }]}
      />,
    )
    const audio = document.querySelector('audio')
    Object.defineProperties(audio, {
      paused: { get: () => paused },
      networkState: { value: 1 },
    })
    if (!paused)
      act(() => {
        audio.dispatchEvent(new Event('play'))
      })
    act(() => {
      audio.dispatchEvent(new Event('canplay'))
    })
    expect(document.querySelector('.play-btn')).toHaveAttribute('title', title)
  },
)
