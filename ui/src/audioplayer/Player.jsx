import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useInterval } from '../common'
import { useDispatch, useSelector } from 'react-redux'
import { useMediaQuery } from '@material-ui/core'
import { ThemeProvider } from '@material-ui/core/styles'
import {
  createMuiTheme,
  useAuthState,
  useDataProvider,
  useTranslate,
} from 'react-admin'
import ReactGA from 'react-ga'
import { GlobalHotKeys } from 'react-hotkeys'
import ReactJkMusicPlayer from 'navidrome-music-player'
import 'navidrome-music-player/assets/index.css'
import useCurrentTheme from '../themes/useCurrentTheme'
import config from '../config'
import useStyle from './styles'
import AudioTitle from './AudioTitle'
import {
  clearQueue,
  currentPlaying,
  refreshQueue,
  restorePlaybackQueue,
  setServerIndicator,
  setPlayMode,
  setTranscodingProfile,
  setVolume,
  syncQueue,
} from '../actions'
import PlayerToolbar from './PlayerToolbar'
import jukebox from './jukebox'
import JukeboxAudioAdapter from './jukebox/JukeboxAudioAdapter'
import PlaybackController from './jukebox/PlaybackController'
import { registerServerPlayback } from './jukebox/playbackMiddleware'
import mapServerQueue from './jukebox/mapServerQueue'
import prepareLocalAudio from './jukebox/prepareLocalAudio'
import { mapToAudioLists } from '../reducers/playerReducer'
import { sendNotification } from '../utils'
import subsonic from '../subsonic'
import locale from './locale'
import { keyMap } from '../hotkeys'
import keyHandlers from './keyHandlers'
import { calculateGain } from '../utils/calculateReplayGain'
import { detectBrowserProfile, decisionService } from '../transcode'

const getPlaybackDeviceKey = () =>
  `navidrome.playbackDevice.${localStorage.getItem('userId') || 'anonymous'}`

const getSavedPlaybackDevice = () =>
  localStorage.getItem(getPlaybackDeviceKey()) === 'server' ? 'server' : 'local'

const Player = () => {
  const theme = useCurrentTheme()
  const translate = useTranslate()
  const playerTheme = theme.player?.theme || 'dark'
  const dataProvider = useDataProvider()
  const playerState = useSelector((state) => state.player)
  const dispatch = useDispatch()
  const [currentTrackId, setCurrentTrackId] = useState(null)
  const [heartbeatTrackId, setHeartbeatTrackId] = useState(null)
  const lastPositionMsRef = useRef(0)
  const currentTrackIdRef = useRef(null)
  const stoppedRef = useRef(false)
  const [audioInstance, setAudioInstance] = useState(null)
  const [playbackDevice, setPlaybackDevice] = useState('local')
  const [switchingDevice, setSwitchingDevice] = useState(false)
  const [restoringDevice, setRestoringDevice] = useState(
    () => getSavedPlaybackDevice() === 'server',
  )
  const [suppressLocalAutoplay, setSuppressLocalAutoplay] = useState(
    () => getSavedPlaybackDevice() === 'server',
  )
  const [playbackError, setPlaybackError] = useState('')
  const [serverQueue, setServerQueue] = useState([])
  const [serverIndex, setServerIndex] = useState(-1)
  const serverQueueRef = useRef([])
  const localTransferRef = useRef(null)
  const [transferringToLocal, setTransferringToLocal] = useState(false)

  const playbackController = useMemo(
    () => new PlaybackController(new JukeboxAudioAdapter(jukebox)),
    [],
  )

  useEffect(() => {
    return () => playbackController.destroy()
  }, [playbackController])

  useEffect(() => {
    if (playbackDevice !== 'server') return

    const adapter = playbackController.adapter

    const synchronize = (snapshot, event) => {
      if (event === 'error') {
        setPlaybackError(adapter.lastError?.message || 'Jukebox error')
        return
      }

      try {
        const queue = mapServerQueue(
          snapshot.entry || [],
          serverQueueRef.current,
          mapToAudioLists,
        )

        serverQueueRef.current = queue
        setServerQueue(queue)
        setServerIndex(snapshot.currentIndex)
        dispatch(
          setServerIndicator({
            trackId: queue[snapshot.currentIndex]?.trackId,
            paused: !snapshot.playing,
          }),
        )
      } catch (error) {
        setPlaybackError(error.message)
      }
    }

    const unsubscribe = adapter.subscribe(synchronize)
    synchronize(adapter.getState())

    return () => {
      unsubscribe()
      dispatch(setServerIndicator(null))
    }
  }, [playbackDevice, playbackController, dispatch])

  const activateServerPlayback = useCallback(
    (previousQueue = []) => {
      const snapshot = playbackController.adapter.getState()

      const mappedQueue = mapServerQueue(
        snapshot.entry || [],
        previousQueue,
        mapToAudioLists,
      )

      serverQueueRef.current = mappedQueue
      setServerQueue(mappedQueue)
      setServerIndex(snapshot.currentIndex)
      setPlaybackDevice('server')
      setHeartbeatTrackId(null)
      setCurrentTrackId(null)
      setAudioInstance(null)

      localStorage.setItem(getPlaybackDeviceKey(), 'server')
    },
    [playbackController],
  )

  const handleLocalAudioInstance = useCallback((audio) => {
    setAudioInstance(audio)

    const transfer = localTransferRef.current

    if (!audio || !transfer || transfer.audio) return

    transfer.audio = audio

    prepareLocalAudio(
      audio,
      transfer.snapshot,
      15000,
      transfer.controller.signal,
    ).then(transfer.resolve, transfer.reject)
  }, [])

  const transferToLocal = useCallback(async () => {
    try {
      await playbackController.switchToLocal({
        prepareLocal: (snapshot) => {
          const queue = mapServerQueue(
            snapshot.entry || [],
            [],
            mapToAudioLists,
          )

          const gain = Math.max(0, Math.min(1, snapshot.gain ?? 1))

          return new Promise((resolve, reject) => {
            const controller = new AbortController()

            const transfer = {
              snapshot,
              controller,
              audio: null,
              resolve,
              reject,
              timer: null,
            }

            localTransferRef.current = transfer

            transfer.timer = setTimeout(() => {
              controller.abort()
              transfer.audio?.pause()
              reject(new Error('Local playback transfer timed out'))
            }, 20000)

            setTransferringToLocal(true)
            setSuppressLocalAutoplay(true)
            setAudioInstance(null)

            dispatch(
              restorePlaybackQueue({
                queue,
                index: snapshot.currentIndex,
                volume: Math.sqrt(gain),
              }),
            )

            setPlaybackDevice('local')

            if (!queue.length) resolve()
          })
        },

        cancelLocal: async () => {
          const transfer = localTransferRef.current

          if (transfer) {
            transfer.controller.abort()
            transfer.audio?.pause()
          }

          activateServerPlayback(serverQueueRef.current)
        },
      })

      try {
        localStorage.setItem(getPlaybackDeviceKey(), 'local')
      } catch (error) {
        console.warn('[PlaybackDevice] Unable to save device', error)
      }

      console.info('[PlaybackDevice] Local playback restored')
    } finally {
      const transfer = localTransferRef.current

      if (transfer) {
        clearTimeout(transfer.timer)
      }

      localTransferRef.current = null
      setTransferringToLocal(false)
      setSuppressLocalAutoplay(false)
    }
  }, [dispatch, playbackController, activateServerPlayback])

  const handlePlaybackDeviceChange = useCallback(
    async (device) => {
      if (device === playbackDevice || playbackController.switching) return
      if (device !== 'server' && device !== 'local') return

      setSwitchingDevice(true)
      setPlaybackError('')

      try {
        if (device === 'local') {
          await transferToLocal()
          return
        }

        const queue = playerState.queue.slice()
        const index = queue.findIndex(
          (item) => item.uuid === playerState.current?.uuid,
        )

        if (
          !audioInstance ||
          !queue.length ||
          index < 0 ||
          queue.some((item) => item.isRadio || !item.trackId)
        ) {
          await playbackController.connectToServer({
            audio: audioInstance,
          })
        } else {
          await playbackController.switchToServer({
            audio: audioInstance,
            queue,
            index,
          })
        }

        activateServerPlayback(queue)

        console.info(
          '[PlaybackDevice] Server state:',
          playbackController.adapter.state,
        )
      } catch (error) {
        setPlaybackError(error.message)
        console.error('[PlaybackDevice]', error)
      } finally {
        setSwitchingDevice(false)
      }
    },
    [
      audioInstance,
      playerState,
      playbackController,
      playbackDevice,
      activateServerPlayback,
      transferToLocal,
    ],
  )
  const isDesktop = useMediaQuery('(min-width:810px)')
  const isMobilePlayer =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent,
    )

  const { authenticated } = useAuthState()

  useEffect(() => {
    if (!authenticated || playbackDevice !== 'server') return

    return registerServerPlayback(playbackController.adapter, (error) =>
      setPlaybackError(error.message),
    )
  }, [authenticated, playbackDevice, playbackController])

  useEffect(() => {
    if (!authenticated || !restoringDevice) return

    let active = true

    const restore = async () => {
      try {
        await playbackController.connectToServer()

        if (!active) {
          playbackController.destroy()
          return
        }

        activateServerPlayback()
        setPlaybackError('')
      } catch (error) {
        if (active) {
          setPlaybackError(
            'Unable to reconnect to Home Server: ' + error.message,
          )
        }
      } finally {
        if (active) setRestoringDevice(false)
      }
    }

    restore()

    return () => {
      active = false
    }
  }, [
    authenticated,
    restoringDevice,
    playbackController,
    activateServerPlayback,
  ])

  // Keep a ref to playerState so the mount effect can read the latest value
  // without re-triggering on every queue/position change
  useEffect(() => {
    if (
      !restoringDevice &&
      suppressLocalAutoplay &&
      !transferringToLocal &&
      playbackDevice === 'local'
    ) {
      const enableLocalPlayback = () => {
        setSuppressLocalAutoplay(false)
      }

      window.addEventListener('pointerdown', enableLocalPlayback, {
        once: true,
      })

      return () => {
        window.removeEventListener('pointerdown', enableLocalPlayback)
      }
    }
  }, [
    restoringDevice,
    suppressLocalAutoplay,
    playbackDevice,
    transferringToLocal,
  ])

  const playerStateRef = useRef(playerState)
  playerStateRef.current = playerState

  currentTrackIdRef.current = currentTrackId

  useInterval(
    () => {
      if (heartbeatTrackId && !stoppedRef.current) {
        subsonic.reportPlayback(
          heartbeatTrackId,
          lastPositionMsRef.current,
          'playing',
        )
      }
    },
    heartbeatTrackId ? config.playbackReportIntervalMs : null,
  )

  // Detect browser codec profile and eagerly resolve transcode URLs for the
  // persisted queue once on mount (e.g. after a browser refresh)
  useEffect(() => {
    const profile = detectBrowserProfile()
    decisionService.setProfile(profile)
    dispatch(setTranscodingProfile(profile))

    const state = playerStateRef.current
    const currentIdx = state.savedPlayIndex || 0
    const trackIds = state.queue
      .slice(currentIdx, currentIdx + 4)
      .filter((item) => !item.isRadio && item.trackId)
      .map((item) => item.trackId)

    if (trackIds.length === 0) {
      dispatch(refreshQueue())
      return
    }

    Promise.allSettled(
      trackIds.map((id) =>
        decisionService.resolveStreamUrl(id).then((url) => [id, url]),
      ),
    ).then((results) => {
      const resolvedUrls = {}
      results.forEach((r) => {
        if (r.status === 'fulfilled') {
          resolvedUrls[r.value[0]] = r.value[1]
        }
      })
      dispatch(refreshQueue(resolvedUrls))
    })
  }, [dispatch])

  // Pre-fetch transcode decisions for next 2-3 songs when queue or position changes
  useEffect(() => {
    if (!playerState.queue.length) return

    const currentIdx = playerState.savedPlayIndex || 0
    const nextSongIds = playerState.queue
      .slice(currentIdx + 1, currentIdx + 4)
      .filter((item) => !item.isRadio)
      .map((item) => item.trackId)

    if (nextSongIds.length > 0) {
      decisionService.prefetchDecisions(nextSongIds)
    }
  }, [playerState.queue, playerState.savedPlayIndex])

  const visible =
    authenticated &&
    (playbackDevice === 'server' || playerState.queue.length > 0)
  const isRadio = playerState.current?.isRadio || false
  const classes = useStyle({
    isRadio,
    visible,
    enableCoverAnimation: config.enableCoverAnimation,
  })
  const showNotifications = useSelector(
    (state) => state.settings.notifications || false,
  )
  const gainInfo = useSelector((state) => state.replayGain)
  const [context, setContext] = useState(null)
  const [gainNode, setGainNode] = useState(null)

  const replayGainAudioRef = useRef(null)

  useEffect(() => {
    if (context && replayGainAudioRef.current !== audioInstance) {
      if (context.state !== 'closed') {
        context.close().catch(console.warn)
      }

      replayGainAudioRef.current = null
      setGainNode(null)
      setContext(null)
    }
  }, [audioInstance, context])

  useEffect(() => {
    if (
      context === null &&
      audioInstance &&
      config.enableReplayGain &&
      'AudioContext' in window &&
      (gainInfo.gainMode === 'album' || gainInfo.gainMode === 'track')
    ) {
      const ctx = new AudioContext()
      // we need this to support radios in firefox
      audioInstance.crossOrigin = 'anonymous'
      const source = ctx.createMediaElementSource(audioInstance)
      const gain = ctx.createGain()

      source.connect(gain)
      gain.connect(ctx.destination)

      replayGainAudioRef.current = audioInstance
      setContext(ctx)
      setGainNode(gain)
    }
  }, [audioInstance, context, gainInfo.gainMode])

  useEffect(() => {
    if (
      gainNode &&
      context &&
      context.state !== 'closed' &&
      replayGainAudioRef.current === audioInstance
    ) {
      const current = playerState.current || {}
      const song = current.song || {}

      const numericGain = calculateGain(gainInfo, song)
      gainNode.gain.setValueAtTime(numericGain, context.currentTime)
    }
  }, [audioInstance, context, gainNode, playerState, gainInfo])

  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (playerState.current?.uuid && audioInstance && !audioInstance.paused) {
        e.preventDefault()
        e.returnValue = ''
      }
    }

    const handlePageHide = () => {
      if (currentTrackIdRef.current && !playerState.current?.isRadio) {
        stoppedRef.current = true
        try {
          subsonic.reportPlaybackKeepalive(
            currentTrackIdRef.current,
            lastPositionMsRef.current,
            'stopped',
          )
        } catch {
          // fetch/sendBeacon may throw; ignore
        }
      }
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    window.addEventListener('pagehide', handlePageHide)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      window.removeEventListener('pagehide', handlePageHide)
    }
  }, [playerState, audioInstance])

  const defaultOptions = useMemo(
    () => ({
      theme: playerTheme,
      bounds: 'body',
      playMode: playerState.mode,
      mode: 'full',
      loadAudioErrorPlayNext: false,
      autoPlayInitLoadPlayList: true,
      clearPriorAudioLists: false,
      showDestroy: true,
      showDownload: false,
      showLyric: true,
      showReload: false,
      toggleMode: !isDesktop,
      glassBg: false,
      showThemeSwitch: false,
      showMediaSession: true,
      restartCurrentOnPrev: true,
      quietUpdate: true,
      defaultPosition: {
        top: 300,
        left: 120,
      },
      volumeFade: { fadeIn: 200, fadeOut: 200 },
      renderAudioTitle: (audioInfo, isMobile) => (
        <AudioTitle
          audioInfo={audioInfo}
          gainInfo={gainInfo}
          isMobile={isMobile}
        />
      ),
      locale: locale(translate),
      sortableOptions: { delay: 200, delayOnTouchOnly: true },
    }),
    [gainInfo, isDesktop, playerTheme, translate, playerState.mode],
  )

  const options = useMemo(() => {
    const remote = playbackDevice === 'server'
    const current = remote
      ? serverQueue[serverIndex] || {}
      : playerState.current || {}

    return {
      ...defaultOptions,
      audioLists: remote ? serverQueue : playerState.queue.map((item) => item),
      externalPlayback: remote ? playbackController.adapter : null,
      onExternalPlaybackError: (error) => setPlaybackError(error.message),
      playIndex: remote ? serverIndex : playerState.playIndex,
      autoPlay:
        !remote &&
        !restoringDevice &&
        !suppressLocalAutoplay &&
        playerState.queue.length > 0 &&
        playerState.autoPlay !== false &&
        (playerState.clear || playerState.playIndex === 0),
      suspendAutoplay: !remote && transferringToLocal,
      autoPlayInitLoadPlayList: !transferringToLocal,
      volumeFade: transferringToLocal
        ? { fadeIn: 0, fadeOut: 0 }
        : defaultOptions.volumeFade,
      clearPriorAudioLists: playerState.clear,
      extendsContent: (
        <PlayerToolbar
          id={current.trackId}
          isRadio={current.isRadio}
          playbackDevice={playbackDevice}
          switchingDevice={switchingDevice}
          onPlaybackDeviceChange={handlePlaybackDeviceChange}
          playbackAdapter={playbackController.adapter}
        />
      ),
      defaultVolume: isMobilePlayer ? 1 : playerState.volume,
      showMediaSession: !remote && !current.isRadio,
      showDestroy: !remote,
      showLyric: !remote,
    }
  }, [
    playerState,
    defaultOptions,
    isMobilePlayer,
    playbackDevice,
    switchingDevice,
    handlePlaybackDeviceChange,
    playbackController,
    serverQueue,
    serverIndex,
    restoringDevice,
    suppressLocalAutoplay,
    transferringToLocal,
  ])

  const onAudioListsChange = useCallback(
    (_, audioLists, audioInfo) => dispatch(syncQueue(audioInfo, audioLists)),
    [dispatch],
  )

  const onAudioProgress = useCallback((info) => {
    if (info.ended) {
      document.title = 'Navidrome'
    }
    if (!info.isRadio && info.currentTime != null) {
      lastPositionMsRef.current = Math.floor(info.currentTime * 1000)
    }
  }, [])

  const onAudioVolumeChange = useCallback(
    // sqrt to compensate for the logarithmic volume
    (volume) => dispatch(setVolume(Math.sqrt(volume))),
    [dispatch],
  )

  const onAudioPlay = useCallback(
    (info) => {
      if (context && context.state !== 'running') {
        context.resume()
      }

      // Auto-advance past a track flagged skipped, unless the user just
      // explicitly selected it (playIndex is only set for a pending explicit
      // selection - see reducePlayTracks/reduceSetTrack) - a deliberate
      // click on a dimmed row should still play it.
      const isExplicitSelection = playerStateRef.current?.playIndex != null
      if (!info.isRadio && info.song?.skipped && !isExplicitSelection) {
        if (audioInstance) {
          audioInstance.playNext()
        }
        return
      }

      dispatch(currentPlaying(info))
      if (info.duration) {
        const song = info.song
        document.title = `${song.title} - ${song.artist} - Navidrome`
        if (!info.isRadio) {
          const posMs = Math.floor(info.currentTime * 1000)
          lastPositionMsRef.current = posMs
          const isNewTrack = info.trackId !== currentTrackId
          if (isNewTrack) {
            subsonic
              .reportPlayback(info.trackId, posMs, 'starting')
              .then(() =>
                subsonic.reportPlayback(info.trackId, posMs, 'playing'),
              )
            setCurrentTrackId(info.trackId)
          } else {
            subsonic.reportPlayback(info.trackId, posMs, 'playing')
          }
          setHeartbeatTrackId(info.trackId)
        }
        if (config.gaTrackingId) {
          ReactGA.event({
            category: 'Player',
            action: 'Play song',
            label: `${song.title} - ${song.artist}`,
          })
        }
        if (showNotifications) {
          sendNotification(
            song.title,
            `${song.artist} - ${song.album}`,
            info.cover,
          )
        }
      }
    },
    [context, dispatch, showNotifications, currentTrackId, audioInstance],
  )

  const onAudioPlayTrackChange = useCallback(() => {
    if (currentTrackId) {
      subsonic.reportPlayback(
        currentTrackId,
        lastPositionMsRef.current,
        'stopped',
      )
    }
    setHeartbeatTrackId(null)
    setCurrentTrackId(null)
  }, [currentTrackId])

  const onAudioPause = useCallback(
    (info) => {
      dispatch(currentPlaying(info))
      if (!info.isRadio && currentTrackId) {
        const posMs = Math.floor(info.currentTime * 1000)
        lastPositionMsRef.current = posMs
        subsonic.reportPlayback(currentTrackId, posMs, 'paused')
      }
      setHeartbeatTrackId(null)
    },
    [dispatch, currentTrackId],
  )

  const onAudioEnded = useCallback(
    (currentPlayId, audioLists, info) => {
      if (currentTrackId && !info.isRadio) {
        const posMs = Math.floor((info.duration || 0) * 1000)
        subsonic.reportPlayback(currentTrackId, posMs, 'stopped')
      }
      setHeartbeatTrackId(null)
      setCurrentTrackId(null)
      dispatch(currentPlaying(info))
      dataProvider
        .getOne('keepalive', { id: info.trackId })
        // eslint-disable-next-line no-console
        .catch((e) => console.log('Keepalive error:', e))
    },
    [dispatch, dataProvider, currentTrackId],
  )

  const onCoverClick = useCallback((mode, audioLists, audioInfo) => {
    if (mode === 'full' && audioInfo?.song?.albumId) {
      window.location.href = `#/album/${audioInfo.song.albumId}/show`
    }
  }, [])

  const onAudioError = useCallback(
    (error, currentPlayId, audioLists, audioInfo) => {
      // Invalidate all cached decisions — token may be stale
      decisionService.invalidateAll()

      // Pre-fetch decisions for upcoming songs with fresh tokens
      const currentIdx = playerState.queue.findIndex(
        (item) => item.uuid === currentPlayId,
      )
      if (currentIdx >= 0) {
        const nextSongIds = playerState.queue
          .slice(currentIdx + 1, currentIdx + 4)
          .filter((item) => !item.isRadio)
          .map((item) => item.trackId)
        if (nextSongIds.length > 0) {
          decisionService.prefetchDecisions(nextSongIds)
        }
      }
    },
    [playerState.queue],
  )

  const onBeforeDestroy = useCallback(() => {
    return new Promise((resolve, reject) => {
      if (currentTrackId && !playerStateRef.current?.current?.isRadio) {
        subsonic.reportPlayback(
          currentTrackId,
          lastPositionMsRef.current,
          'stopped',
        )
      }
      setHeartbeatTrackId(null)
      setCurrentTrackId(null)
      dispatch(clearQueue())
      reject()
    })
  }, [dispatch, currentTrackId])

  if (!visible) {
    document.title = 'Navidrome'
  }

  const handlers = useMemo(
    () => keyHandlers(audioInstance, playerState),
    [audioInstance, playerState],
  )

  useEffect(() => {
    if (isMobilePlayer && audioInstance) {
      audioInstance.volume = 1
    }
  }, [isMobilePlayer, audioInstance])

  // Report every seek (including programmatic ones the library does not surface
  // via onAudioSeeked, e.g. restartCurrentOnPrev). Debounce coalesces drag
  // bursts into one report at the final position.
  useEffect(() => {
    if (!audioInstance) return
    let timer = null
    const flush = () => {
      timer = null
      if (
        !currentTrackIdRef.current ||
        playerStateRef.current?.current?.isRadio
      ) {
        return
      }
      const posMs = Math.floor((audioInstance.currentTime || 0) * 1000)
      const state = audioInstance.paused ? 'paused' : 'playing'
      subsonic.reportPlayback(currentTrackIdRef.current, posMs, state)
    }
    const handleSeeked = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(flush, 250)
    }
    audioInstance.addEventListener('seeked', handleSeeked)
    return () => {
      if (timer) clearTimeout(timer)
      audioInstance.removeEventListener('seeked', handleSeeked)
    }
  }, [audioInstance])

  return (
    <ThemeProvider theme={createMuiTheme(theme)}>
      {playbackError && (
        <div
          style={{
            position: 'fixed',
            bottom: 110,
            right: 20,
            zIndex: 9999,
            background: '#8b3030',
            color: '#fff',
            padding: 12,
          }}
        >
          {playbackError}
        </div>
      )}

      {(switchingDevice || restoringDevice) && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2147483647,
            background: 'rgba(0,0,0,0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
          }}
        >
          {restoringDevice
            ? 'Connecting to Home Server...'
            : 'Transferring playback...'}
        </div>
      )}

      {!restoringDevice && (
        <ReactJkMusicPlayer
          key={playbackDevice}
          {...options}
          className={classes.player}
          onAudioListsChange={
            playbackDevice === 'local' ? onAudioListsChange : undefined
          }
          onAudioVolumeChange={
            playbackDevice === 'local' ? onAudioVolumeChange : undefined
          }
          onAudioProgress={
            playbackDevice === 'local' ? onAudioProgress : undefined
          }
          onAudioPlay={playbackDevice === 'local' ? onAudioPlay : undefined}
          onAudioPlayTrackChange={
            playbackDevice === 'local' ? onAudioPlayTrackChange : undefined
          }
          onAudioPause={playbackDevice === 'local' ? onAudioPause : undefined}
          onPlayModeChange={(mode) => dispatch(setPlayMode(mode))}
          onAudioEnded={playbackDevice === 'local' ? onAudioEnded : undefined}
          onCoverClick={onCoverClick}
          onAudioError={playbackDevice === 'local' ? onAudioError : undefined}
          onBeforeDestroy={
            playbackDevice === 'local' ? onBeforeDestroy : undefined
          }
          getAudioInstance={
            playbackDevice === 'local' ? handleLocalAudioInstance : undefined
          }
        />
      )}

      {playbackDevice === 'local' && !switchingDevice && !restoringDevice && (
        <GlobalHotKeys handlers={handlers} keyMap={keyMap} allowChanges />
      )}
    </ThemeProvider>
  )
}

export { Player }
