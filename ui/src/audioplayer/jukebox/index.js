import subsonic from '../../subsonic'
import JukeboxClient from './JukeboxClient'

const jukebox = new JukeboxClient(async (command, params) => {
  if (command !== 'jukeboxControl') {
    throw new Error(`Unsupported command: ${command}`)
  }

  const response = await subsonic.jukeboxControl(params)
  const result = response.json?.['subsonic-response']

  if (!result || result.status !== 'ok') {
    throw new Error(
      result?.error?.message || 'Jukebox request failed',
    )
  }

  return result.jukeboxPlaylist ?? result.jukeboxStatus
})

export default jukebox
