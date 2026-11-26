# Sideplay

Sideplay is a YouTube playlist manager built with React and Vite. It supports playlist creation, video queues, custom ordering, and embedded playback.

## Run locally

```sh
npm install
npm run dev
```

The development command starts the Vite app and a local API. Playlists are written to `data/playlists.json`; existing browser-saved playlists are copied there the first time the API starts. If the API is unavailable, the app falls back to browser storage.

## Checks

```sh
npm run build
npm run lint
```