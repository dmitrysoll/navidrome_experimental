export default class PlaybackController {
  constructor(adapter) {
    this.adapter = adapter
    this.device = 'local'
    this.switching = false
  }

  async connectToServer({ audio } = {}) {
    if (this.switching || this.device === 'server') {
      return
    }

    this.switching = true

    try {
      await this.adapter.refreshQueue()

      if (audio && !audio.paused) {
        audio.pause()
      }

      this.device = 'server'
      this.adapter.startMonitoring()

      return this.adapter.state
    } finally {
      this.switching = false
    }
  }

  async switchToServer({ audio, queue, index }) {
    if (this.switching || this.device === 'server') {
      return
    }

    if (!audio) {
      throw new Error('Local audio is unavailable')
    }

    if (!queue.length) {
      throw new Error('Playback queue is empty')
    }

    if (queue.some((item) => item.isRadio || !item.trackId)) {
      throw new Error('Queue contains unsupported tracks')
    }

    if (!Number.isInteger(index) || index < 0 || index >= queue.length) {
      throw new Error('Invalid playback index')
    }

    this.switching = true

    const position = audio.currentTime || 0
    const wasPlaying = !audio.paused
    const volume = audio.volume

    let serverTouched = false
    let localPaused = false

    try {
      await this.adapter.refreshQueue()

      if (!this.adapter.paused) {
        audio.pause()
        this.device = 'server'
        this.adapter.startMonitoring()

        return this.adapter.state
      }

      audio.pause()
      localPaused = true

      serverTouched = true

      await this.adapter.setQueue(queue.map((item) => item.trackId))

      await this.adapter.setVolume(volume)

      if (wasPlaying) {
        await this.adapter.playByIndex(index, position)
      } else {
        await this.adapter.client.skip(index, position)
        await this.adapter.refresh()
      }

      this.device = 'server'

      this.adapter.startMonitoring()

      return this.adapter.state
    } catch (error) {
      if (serverTouched) {
        try {
          await this.adapter.pause()
        } catch (stopError) {
          throw new Error(
            'Server playback state is uncertain: ' + stopError.message,
          )
        }
      }

      if (localPaused && wasPlaying) {
        await audio.play()
      }

      throw error
    } finally {
      this.switching = false
    }
  }

  async switchToLocal({ prepareLocal, cancelLocal }) {
    if (this.switching || this.device !== 'server') {
      return
    }

    if (
      typeof prepareLocal !== 'function' ||
      typeof cancelLocal !== 'function'
    ) {
      throw new Error('Local playback handlers are unavailable')
    }

    this.switching = true

    let wasPlaying = false
    let serverPaused = false
    let localTouched = false

    try {
      await this.adapter.refreshQueue()

      const before = this.adapter.getState()
      wasPlaying = before.playing

      if (wasPlaying) {
        await this.adapter.pause()
        serverPaused = true
      }

      await this.adapter.refreshQueue()

      const snapshot = {
        ...this.adapter.getState(),
        playing: wasPlaying,
      }

      if (this.adapter.getState().playing) {
        throw new Error('Server playback is still active')
      }

      this.adapter.stopMonitoring()

      localTouched = true
      await prepareLocal(snapshot)

      this.device = 'local'

      return snapshot
    } catch (error) {
      if (localTouched) {
        try {
          await cancelLocal()
        } catch (cancelError) {
          this.adapter.startMonitoring()

          throw new Error(
            'Local playback state is uncertain: ' + cancelError.message,
          )
        }
      }

      try {
        if (serverPaused && wasPlaying) {
          await this.adapter.play()
        }
      } catch (resumeError) {
        throw new Error(
          'Unable to resume server playback: ' + resumeError.message,
        )
      } finally {
        this.adapter.startMonitoring()
      }

      throw error
    } finally {
      this.switching = false
    }
  }

  destroy() {
    this.adapter.stopMonitoring()
  }
}
