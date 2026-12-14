export default class JukeboxClient {
  constructor(request) {
    this.request = request
  }

  async control(action, params = {}) {
    return this.request('jukeboxControl', {
      ...params,
      action,
    })
  }

  status() {
    return this.control('status')
  }

  get() {
    return this.control('get')
  }

  set(ids) {
    return this.control('set', { id: ids })
  }

  start() {
    return this.control('start')
  }

  stop() {
    return this.control('stop')
  }

  async skip(index, offset = 0) {
    const params = {
      index,
      offset: Math.max(0, Math.floor(offset)),
    }

    const deadline = Date.now() + 3000

    while (true) {
      try {
        return await this.control('skip', params)
      } catch (error) {
        const retryable = String(error.message).includes(
          'mpv error: property unavailable',
        )

        if (!retryable || Date.now() >= deadline) {
          throw error
        }

        console.debug('[Jukebox] MPV not ready, retrying seek')

        await new Promise((resolve) => setTimeout(resolve, 200))
      }
    }
  }

  add(ids) {
    return this.control('add', { id: ids })
  }

  insertNext(ids) {
    return this.control('insertNext', { id: ids })
  }

  remove(index) {
    return this.control('remove', { index })
  }

  clear() {
    return this.control('clear')
  }

  shuffle() {
    return this.control('shuffle')
  }

  setGain(gain) {
    return this.control('setGain', {
      gain: Math.max(0, Math.min(1, gain)),
    })
  }
}
