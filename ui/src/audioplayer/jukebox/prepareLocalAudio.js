export default async function prepareLocalAudio(
  audio,
  snapshot,
  timeout = 15000,
  signal,
) {
  if (!audio) {
    throw new Error('Local audio is unavailable')
  }

  if (signal?.aborted) {
    throw new Error('Local playback transfer cancelled')
  }

  audio.pause()

  if (audio.readyState < 1) {
    await new Promise((resolve, reject) => {
      let timer

      const cleanup = () => {
        clearTimeout(timer)
        audio.removeEventListener('loadedmetadata', ready)
        audio.removeEventListener('error', failed)
        signal?.removeEventListener('abort', aborted)
      }

      const ready = () => {
        cleanup()
        resolve()
      }

      const failed = () => {
        cleanup()
        reject(new Error(
          'Unable to load local audio: ' +
          JSON.stringify({
            code: audio.error?.code,
            message: audio.error?.message,
            readyState: audio.readyState,
            networkState: audio.networkState,
            hasSrc: Boolean(audio.getAttribute?.('src')),
            hasCurrentSrc: Boolean(audio.currentSrc),
            paused: audio.paused,
            duration: audio.duration,
          })
        ))
      }

      const aborted = () => {
        cleanup()
        reject(new Error('Local playback transfer cancelled'))
      }

      audio.addEventListener('loadedmetadata', ready)
      audio.addEventListener('error', failed)
      signal?.addEventListener('abort', aborted, { once: true })

      timer = setTimeout(() => {
        cleanup()
        reject(new Error('Local audio loading timed out'))
      }, timeout)

      if (signal?.aborted) {
        aborted()
      } else if (audio.readyState >= 1) {
        ready()
      } else if (audio.error) {
        failed()
      }
    })
  }

  if (signal?.aborted) {
    throw new Error('Local playback transfer cancelled')
  }

  if (Number.isFinite(snapshot.gain)) {
    audio.volume = Math.max(0, Math.min(1, snapshot.gain))
  }

  const position = snapshot.position || 0

  if (position > 0) {
    try {
      for (let i = 0; i < audio.seekable.length; i++) {
        if (
          position >= audio.seekable.start(i) &&
          position <= audio.seekable.end(i)
        ) {
          audio.currentTime = position
          break
        }
      }
    } catch (error) {
      console.debug('[PlaybackDevice] Seek unavailable', error)
    }
  }

  if (snapshot.playing) {
    await audio.play()

    if (signal?.aborted) {
      audio.pause()
      throw new Error('Local playback transfer cancelled')
    }
  } else {
    audio.pause()
  }

  return audio
}
