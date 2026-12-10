import React from 'react'
import {
  IconButton,
  Menu,
  MenuItem,
  ListItemIcon,
  ListItemText,
  Tooltip,
} from '@material-ui/core'

import DevicesIcon from '@material-ui/icons/Devices'
import ComputerIcon from '@material-ui/icons/Computer'
import SpeakerIcon from '@material-ui/icons/Speaker'
import CheckIcon from '@material-ui/icons/Check'

export default function PlaybackDeviceSelector({
  device = 'local',
  onChange,
  available = false,
  disabled = false,
}) {
  const [anchorEl, setAnchorEl] = React.useState(null)

  const selectDevice = (value) => {
    setAnchorEl(null)

    if (value !== device) {
      onChange?.(value)
    }
  }

  return (
    <>
      <Tooltip title="Playback device">
        <span>
          <IconButton
            size="small"
            disabled={disabled}
            color={device === 'server' ? 'primary' : 'inherit'}
            aria-label="Playback device"
            aria-haspopup="true"
            onClick={(event) => setAnchorEl(event.currentTarget)}
          >
            <DevicesIcon />
          </IconButton>
        </span>
      </Tooltip>

      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={() => setAnchorEl(null)}
      >
        <MenuItem
          selected={device === 'local'}
          onClick={() => selectDevice('local')}
        >
          <ListItemIcon>
            <ComputerIcon />
          </ListItemIcon>

          <ListItemText
            primary="This device"
            secondary="Browser playback"
          />

          {device === 'local' && <CheckIcon fontSize="small" />}
        </MenuItem>

        <MenuItem
          disabled={!available}
          selected={device === 'server'}
          onClick={() => selectDevice('server')}
        >
          <ListItemIcon>
            <SpeakerIcon />
          </ListItemIcon>

          <ListItemText
            primary="Home Server"
            secondary={
              available
                ? 'Jukebox audio output'
                : 'Jukebox unavailable'
            }
          />

          {device === 'server' && <CheckIcon fontSize="small" />}
        </MenuItem>
      </Menu>
    </>
  )
}
