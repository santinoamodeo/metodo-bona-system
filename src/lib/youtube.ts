const YOUTUBE_ID = /^[a-zA-Z0-9_-]{11}$/

export function youtubeId(url: string | null | undefined) {
  if (!url) return null
  const value = url.trim()
  if (!value) return null
  try {
    const parsed = new URL(value)
    const host = parsed.hostname.replace(/^www\./, '').toLowerCase()
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0] || ''
      return YOUTUBE_ID.test(id) ? id : null
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const fromQuery = parsed.searchParams.get('v')
      if (fromQuery && YOUTUBE_ID.test(fromQuery)) return fromQuery
      const parts = parsed.pathname.split('/').filter(Boolean)
      if ((parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && parts[1] && YOUTUBE_ID.test(parts[1])) {
        return parts[1]
      }
    }
  } catch {
    return null
  }
  return null
}

export function youtubeOk(url: string) {
  return youtubeId(url) !== null
}

export function youtubeWatchUrl(url: string) {
  const id = youtubeId(url)
  return id ? `https://www.youtube.com/watch?v=${id}` : url
}

export function youtubeEmbedUrl(url: string) {
  const id = youtubeId(url)
  return id ? `https://www.youtube-nocookie.com/embed/${id}` : null
}
