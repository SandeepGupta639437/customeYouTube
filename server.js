import express from 'express'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const app = express()
const port = Number(process.env.API_PORT || 5174)
const projectDirectory = path.dirname(fileURLToPath(import.meta.url))
const dataDirectory = path.join(projectDirectory, 'data')
const playlistsFile = path.join(dataDirectory, 'playlists.json')

app.use(express.json({ limit: '2mb' }))

app.get('/api/playlists', async (_request, response, next) => {
  try {
    const contents = await readFile(playlistsFile, 'utf8').catch((error) => {
      if (error.code === 'ENOENT') return '[]'
      throw error
    })
    response.json(JSON.parse(contents))
  } catch (error) {
    next(error)
  }
})

app.put('/api/playlists', async (request, response, next) => {
  const { body } = request
  const valid = Array.isArray(body) && body.every((playlist) =>
    playlist &&
    typeof playlist.id === 'string' &&
    typeof playlist.name === 'string' &&
    Array.isArray(playlist.videos) &&
    playlist.videos.every((video) =>
      video &&
      typeof video.id === 'string' &&
      typeof video.videoId === 'string' &&
      typeof video.title === 'string',
    ),
  )

  if (!valid) return response.status(400).json({ error: 'Invalid playlist data.' })

  try {
    await mkdir(dataDirectory, { recursive: true })
    await writeFile(playlistsFile, `${JSON.stringify(body, null, 2)}\n`, 'utf8')
    response.json({ saved: true })
  } catch (error) {
    next(error)
  }
})

app.use((error, _request, response, _next) => {
  console.error(error)
  response.status(500).json({ error: 'The playlist file could not be accessed.' })
})

app.listen(port, '127.0.0.1', () => {
  console.log(`Playlist API listening at http://127.0.0.1:${port}`)
})