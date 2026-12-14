export default class JukeboxAudioAdapter extends EventTarget {
  constructor(client, pollInterval = 2000) {
    super()

    this.client = client
    this.pollInterval = pollInterval
    this.timer = null
    this.monitoring = false
    this.pending = Promise.resolve()

    this.state = {
      currentIndex: -1,
      playing: false,
      position: 0,
      gain: 1,
      entry: [],
    }
  }

  get paused() {
    return !this.state.playing
  }

  get currentTime() {
    return this.state.position
  }

  get volume() {
    return this.state.gain
  }

  get currentIndex() {
    return this.state.currentIndex
  }

  get currentTrack() {
    return this.state.entry[this.currentIndex] ?? null
  }

  get duration() {
    return this.currentTrack?.duration ?? 0
  }

  removeTrack(index) {
    return this.execute(async () => {
      if (
        !Number.isInteger(index) ||
        index < 0 ||
        index >= this.state.entry.length
      ) {
        throw new RangeError('Invalid queue index')
      }

      await this.client.remove(index)

      const result = await this.client.get()

      return {
        ...result,
        entry: result.entry ?? [],
      }
    })
  }

  clearQueue() {
    return this.execute(async () => {
      await this.client.clear()

      const result = await this.client.get()

      return {
        ...result,
        entry: result.entry ?? [],
      }
    })
  }

  getState() {
    return {
      playing: this.state.playing,
      position: this.currentTime,
      duration: this.duration,
      gain: this.volume,
      currentIndex: this.currentIndex,
      currentTrack: this.currentTrack,
      entry: [...this.state.entry],
    }
  }

  subscribe(listener) {
    const handler = (event) => {
      listener(this.getState(), event.type)
    }

    this.addEventListener('statuschange', handler)
    this.addEventListener('error', handler)

    return () => {
      this.removeEventListener('statuschange', handler)
      this.removeEventListener('error', handler)
    }
  }

  emit(name) {
    this.dispatchEvent(new Event(name))
  }

  updateState(status) {
    if (!status || typeof status !== 'object') {
      throw new Error('Invalid Jukebox status')
    }

    const previous = this.state

    this.state = {
      ...previous,
      ...status,
    }

    if (previous.currentIndex !== this.currentIndex) {
      this.emit('trackchange')
    }

    if (previous.playing !== this.state.playing) {
      this.emit(this.paused ? 'pause' : 'play')
    }

    if (previous.position !== this.currentTime) {
      this.emit('timeupdate')
    }

    if (previous.gain !== this.volume) {
      this.emit('volumechange')
    }

    if (status.entry !== undefined) {
      this.emit('queuechange')
    }

    this.emit('statuschange')

    return this.state
  }

  execute(operation) {
    const task = this.pending.then(async () => {
      try {
        const status = await operation()
        return this.updateState(status)
      } catch (error) {
        this.lastError = error
        this.emit('error')
        throw error
      }
    })

    this.pending = task.catch(() => {})

    return task
  }

  refresh() {
    return this.execute(() => this.client.status())
  }

  refreshQueue() {
    return this.execute(async () => {
      const result = await this.client.get()

      return {
        ...result,
        entry: result.entry ?? [],
      }
    })
  }

  setQueue(ids) {
    return this.execute(async () => {
      if (ids.length) {
        await this.client.set(ids)
      } else {
        await this.client.clear()
      }

      const result = await this.client.get()

      return {
        ...result,
        entry: result.entry ?? [],
      }
    })
  }

  replaceAndPlay(ids, index = 0) {
    return this.execute(async () => {
      if (
        !ids.length ||
        !Number.isInteger(index) ||
        index < 0 ||
        index >= ids.length
      ) {
        throw new Error('Invalid playback queue')
      }

      await this.client.set(ids)
      await this.client.skip(index, 0)
      await this.client.start()

      const result = await this.client.get()

      return {
        ...result,
        entry: result.entry ?? [],
      }
    })
  }

  appendTracks(ids) {
    return this.execute(async () => {
      if (ids.length) {
        await this.client.add(ids)
      }

      const result = await this.client.get()

      return {
        ...result,
        entry: result.entry ?? [],
      }
    })
  }

  insertNextTracks(ids) {
    return this.execute(async () => {
      if (ids.length) {
        await this.client.insertNext(ids)
      }

      const result = await this.client.get()

      return {
        ...result,
        entry: result.entry ?? [],
      }
    })
  }

  play() {
    return this.execute(() => this.client.start())
  }

  pause() {
    return this.execute(() => this.client.stop())
  }

  togglePlay() {
    return this.execute(() =>
      this.paused ? this.client.start() : this.client.stop(),
    )
  }

  playByIndex(index, offset = 0) {
    return this.execute(async () => {
      if (index < 0 || index >= this.state.entry.length) {
        throw new Error('Invalid queue index')
      }

      await this.client.skip(index, offset)
      return this.client.start()
    })
  }

  playNext() {
    return this.execute(async () => {
      const index = this.currentIndex + 1

      if (index >= this.state.entry.length) {
        return this.client.status()
      }

      await this.client.skip(index, 0)
      return this.client.start()
    })
  }

  playPrev() {
    return this.execute(async () => {
      const index = Math.max(0, this.currentIndex - 1)

      if (!this.state.entry.length) {
        return this.client.status()
      }

      await this.client.skip(index, 0)
      return this.client.start()
    })
  }

  seek(seconds) {
    return this.execute(() => {
      if (this.currentIndex < 0) {
        throw new Error('No track selected')
      }

      return this.client.skip(this.currentIndex, seconds)
    })
  }

  setVolume(gain) {
    return this.execute(() => this.client.setGain(gain))
  }

  startMonitoring() {
    if (this.monitoring) return

    this.monitoring = true

    const poll = async () => {
      if (!this.monitoring) return

      try {
        await this.refreshQueue()
      } catch {
        // Errors are emitted by execute().
      }

      if (this.monitoring) {
        this.timer = setTimeout(poll, this.pollInterval)
      }
    }

    poll()
  }

  stopMonitoring() {
    this.monitoring = false
    clearTimeout(this.timer)
    this.timer = null
  }

  destroy() {
    this.stopMonitoring()
  }
}
