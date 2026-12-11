export default function mapServerQueue(
  entries,
  previousQueue = [],
  createTrack,
) {
  const previous = new Map()

  for (const track of previousQueue) {
    const items = previous.get(track.trackId) || []
    items.push(track)
    previous.set(track.trackId, items)
  }

  return entries.map((entry) => {
    const trackId = entry.mediaFileId || entry.id

    if (!trackId) {
      throw new Error('Invalid server queue entry')
    }

    const existing = previous.get(trackId)?.shift()

    if (existing) {
      return existing
    }

    return createTrack(entry)
  })
}
