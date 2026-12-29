import { youtubeEmbedUrl, youtubeWatchUrl } from '../lib/youtube'

export function YoutubePreview({ url, title }: { url: string; title: string }) {
  const embed = youtubeEmbedUrl(url)
  const watch = youtubeWatchUrl(url)
  if (!embed) {
    return (
      <p>
        <a className="btn secondary" href={url} target="_blank" rel="noreferrer">Abrir video</a>
      </p>
    )
  }
  return (
    <div className="video-box">
      <div className="video-frame">
        <iframe
          src={embed}
          title={`Video de ${title}`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
      <a className="btn secondary" href={watch} target="_blank" rel="noreferrer">Abrir en YouTube</a>
    </div>
  )
}
