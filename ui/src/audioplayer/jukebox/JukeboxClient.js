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

  skip(index, offset = 0) {
    return this.control('skip', {
      index,
      offset: Math.max(0, Math.floor(offset)),
    })
  }

  add(ids) {
    return this.control('add', { id: ids })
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
