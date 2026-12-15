import React, { useEffect, useRef, useState } from 'react'
import { useNotify } from 'react-admin'
import IconButton from '@material-ui/core/IconButton'
import Popover from '@material-ui/core/Popover'
import Slider from '@material-ui/core/Slider'
import Typography from '@material-ui/core/Typography'
import VolumeUpIcon from '@material-ui/icons/VolumeUp'
import VolumeDownIcon from '@material-ui/icons/VolumeDown'
import VolumeOffIcon from '@material-ui/icons/VolumeOff'
import { makeStyles } from '@material-ui/core/styles'

const useStyles = makeStyles((theme) => ({
  button: {
    width: 24,
    height: 24,
    padding: 0,
  },
  icon: {
    fontSize: 20,
  },
  panel: {
    width: 240,
    maxWidth: '75vw',
    padding: theme.spacing(2),
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing(1),
  },
}))

const gainToPercent = (gain) =>
  Math.round(Math.sqrt(Math.max(0, Math.min(1, gain))) * 100)

const PlaybackVolumeControl = ({ adapter, disabled = false }) => {
  const classes = useStyles()
  const notify = useNotify()
  const [anchor, setAnchor] = useState(null)
  const [volume, setVolume] = useState(() =>
    gainToPercent(adapter.getState().gain),
  )

  const dragging = useRef(false)
  const pending = useRef(false)

  useEffect(() => {
    const update = (snapshot) => {
      if (!dragging.current && !pending.current) {
        setVolume(gainToPercent(snapshot.gain))
      }
    }

    const unsubscribe = adapter.subscribe(update)
    update(adapter.getState())

    return unsubscribe
  }, [adapter])

  const handleChange = (_, value) => {
    dragging.current = true
    setVolume(value)
  }

  const handleCommit = async (_, value) => {
    dragging.current = false
    pending.current = true

    try {
      await adapter.setVolume((value / 100) ** 2)
    } catch (error) {
      notify('Unable to set server volume: ' + error.message, 'warning')
    } finally {
      pending.current = false
      if (!dragging.current) {
        setVolume(gainToPercent(adapter.getState().gain))
      }
    }
  }

  const handleClose = () => {
    dragging.current = false
    setAnchor(null)
    if (!pending.current) {
      setVolume(gainToPercent(adapter.getState().gain))
    }
  }

  const VolumeIcon =
    volume === 0 ? VolumeOffIcon : volume < 50 ? VolumeDownIcon : VolumeUpIcon

  return (
    <>
      <IconButton
        className={classes.button}
        disabled={disabled}
        aria-label="Server volume"
        aria-expanded={Boolean(anchor)}
        onClick={(event) => {
          event.stopPropagation()
          if (anchor) {
            handleClose()
          } else {
            setAnchor(event.currentTarget)
          }
        }}
      >
        <VolumeIcon className={classes.icon} />
      </IconButton>

      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={handleClose}
        anchorOrigin={{
          vertical: 'top',
          horizontal: 'center',
        }}
        transformOrigin={{
          vertical: 'bottom',
          horizontal: 'center',
        }}
      >
        <div className={classes.panel}>
          <div className={classes.header}>
            <Typography variant="caption">Home Server</Typography>
            <Typography variant="body2">{volume}%</Typography>
          </div>
          <Slider
            value={volume}
            min={0}
            max={100}
            step={1}
            onChange={handleChange}
            onChangeCommitted={handleCommit}
            aria-label="Server volume level"
            disabled={disabled}
          />
        </div>
      </Popover>
    </>
  )
}

export default PlaybackVolumeControl
