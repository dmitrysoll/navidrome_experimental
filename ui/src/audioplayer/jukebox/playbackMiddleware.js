import PlaybackRouter, {
  isPlaybackAction,
} from './PlaybackRouter.js'

let connection = null

export function registerServerPlayback(adapter, onError) {
  const registration = {
    router: new PlaybackRouter(adapter),
    onError,
  }

  connection = registration

  return () => {
    if (connection === registration) {
      connection = null
    }
  }
}

const playbackMiddleware = () => (next) => (action) => {
  if (!connection || !isPlaybackAction(action)) {
    return next(action)
  }

  const active = connection

  return active.router.execute(action).catch((error) => {
    if (connection === active) {
      active.onError?.(error)
    }
  })
}

export default playbackMiddleware
