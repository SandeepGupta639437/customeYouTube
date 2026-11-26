import { useEffect, useRef, useState } from 'react'
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  ArrowDownUp,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clapperboard,
  Copy,
  ExternalLink,
  GripVertical,
  ListMusic,
  LogOut,
  Menu,
  MoreHorizontal,
  Moon,
  Pause,
  Play,
  Plus,
  Repeat,
  Search,
  Share2,
  SkipBack,
  SkipForward,
  Sun,
  Trash2,
  Volume2,
  X,
} from 'lucide-react'
import { onAuthStateChanged, signOut } from 'firebase/auth'
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore'
import AuthScreen from './AuthScreen.jsx'
import { auth, db, firebaseConfigured } from './firebase.js'
import './App.css'

const STORAGE_KEY = 'sideplay-playlists-v1'
const LEGACY_OWNER_KEY = 'sideplay-legacy-playlist-owner'
const USER_CACHE_PREFIX = 'sideplay-playlists-cache:'

function readLegacyPlaylists() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

function readUserCache(userId) {
  try {
    const saved = JSON.parse(localStorage.getItem(`${USER_CACHE_PREFIX}${userId}`) || '[]')
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

function getVideoId(value) {
  const trimmed = value.trim()
  if (/^[\w-]{11}$/.test(trimmed)) return trimmed

  try {
    const url = new URL(trimmed)
    const host = url.hostname.replace(/^www\./, '')
    let videoId = ''
    if (host === 'youtu.be') videoId = url.pathname.slice(1).split('/')[0]
    if (host.endsWith('youtube.com')) {
      const pathParts = url.pathname.split('/').filter(Boolean)
      videoId = url.searchParams.get('v') || pathParts[1] || ''
    }
    return /^[\w-]{11}$/.test(videoId) ? videoId : ''
  } catch {
    return ''
  }
}

function getRandomIndex(size) {
  return Math.floor(Math.random() * size)
}

function getPlayerErrorMessage(code) {
  if (code === 'offline') return 'The YouTube player could not load. Check your connection.'
  if (code === 2) return 'YouTube rejected this video ID (error 2). Check the video link.'
  if (code === 5) return 'YouTube could not play this video in the embedded HTML5 player (error 5).'
  if (code === 100) return 'This video is unavailable, private, or removed (error 100).'
  if (code === 101 || code === 150) return 'The video owner does not allow playback on other websites (error 101/150).'
  if (code === 153) return 'YouTube did not receive this site’s referrer information (error 153). Check browser privacy settings or extensions.'
  return `YouTube could not play this video (error ${code}). It may be restricted or unavailable.`
}

function SortableTrack({ track, index, active, canReorder, canManage, onSelect, onRemove }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: track.id, disabled: !canReorder })
  const style = { transform: CSS.Transform.toString(transform), transition }

  return (
    <li ref={setNodeRef} style={style} className={`track ${active ? 'is-active' : ''} ${isDragging ? 'is-dragging' : ''}`}>
      <button className="drag-handle icon-button" type="button" aria-label={`Reorder ${track.title}`} {...attributes} {...listeners}>
        <GripVertical size={17} />
      </button>
      <button className="track-select" type="button" onClick={() => onSelect(track)}>
        <span className="track-number">{active ? <Volume2 size={14} /> : String(index + 1).padStart(2, '0')}</span>
        <img src={`https://img.youtube.com/vi/${track.videoId}/mqdefault.jpg`} alt="" loading="lazy" />
        <span className="track-copy">
          <span className="track-title">{track.title}</span>
          <span className="track-channel">{track.channel || 'YouTube video'}</span>
        </span>
      </button>
      {canManage && <button className="icon-button remove-track" type="button" aria-label={`Remove ${track.title}`} onClick={() => onRemove(track.id)}><X size={16} /></button>}
    </li>
  )
}

function YoutubePlayer({ videoId, playing, onEnded, onPlaybackChange, onError }) {
  const mountRef = useRef(null)
  const playerRef = useRef(null)
  const mountedRef = useRef(true)
  const loadedIdRef = useRef(videoId)
  const onEndedRef = useRef(onEnded)
  const onPlaybackChangeRef = useRef(onPlaybackChange)
  const onErrorRef = useRef(onError)
  const [ready, setReady] = useState(false)
  const hasVideo = Boolean(videoId)

  useEffect(() => {
    onEndedRef.current = onEnded
    onPlaybackChangeRef.current = onPlaybackChange
    onErrorRef.current = onError
  }, [onEnded, onPlaybackChange, onError])

  useEffect(() => {
    if (!hasVideo) return
    mountedRef.current = true

    const createPlayer = () => {
      if (!mountedRef.current || !mountRef.current || playerRef.current || !window.YT?.Player) return
      loadedIdRef.current = videoId
      playerRef.current = new window.YT.Player(mountRef.current, {
        videoId,
        playerVars: { autoplay: 0, controls: 1, playsinline: 1, rel: 0, origin: window.location.origin },
        events: {
          onReady: () => {
            if (mountedRef.current) setReady(true)
          },
          onStateChange: (event) => {
            if (event.data === window.YT.PlayerState.ENDED) {
              onPlaybackChangeRef.current(false)
              onEndedRef.current()
            }
            if (event.data === window.YT.PlayerState.PLAYING) {
              onErrorRef.current(null)
              onPlaybackChangeRef.current(true)
            }
            if (event.data === window.YT.PlayerState.PAUSED || event.data === window.YT.PlayerState.CUED) {
              onPlaybackChangeRef.current(false)
            }
          },
          onError: (event) => {
            onPlaybackChangeRef.current(false)
            onErrorRef.current(event.data)
          },
        },
      })
    }

    if (window.YT?.Player) {
      createPlayer()
    } else {
      const previousCallback = window.onYouTubeIframeAPIReady
      window.onYouTubeIframeAPIReady = () => {
        previousCallback?.()
        createPlayer()
      }
      if (!document.querySelector('script[data-youtube-iframe-api]')) {
        const script = document.createElement('script')
        script.src = 'https://www.youtube.com/iframe_api'
        script.async = true
        script.dataset.youtubeIframeApi = 'true'
        script.onerror = () => onErrorRef.current('offline')
        document.head.appendChild(script)
      }
    }

  }, [hasVideo, videoId])

  useEffect(() => () => {
      mountedRef.current = false
      playerRef.current?.destroy()
      playerRef.current = null
  }, [])

  useEffect(() => {
    if (!ready || !playerRef.current || !videoId || loadedIdRef.current === videoId) return
    loadedIdRef.current = videoId
    playerRef.current.loadVideoById(videoId)
  }, [ready, videoId])

  useEffect(() => {
    if (!ready || !playerRef.current) return
    if (playing) playerRef.current.playVideo()
    else playerRef.current.pauseVideo()
  }, [playing, ready])

  return <div className="youtube-player" ref={mountRef} aria-label="YouTube video player" />
}

function App() {
  const [playlists, setPlaylists] = useState([])
  const [activePlaylistId, setActivePlaylistId] = useState(null)
  const [user, setUser] = useState(null)
  const [authReady, setAuthReady] = useState(!firebaseConfigured)
  const [currentVideoId, setCurrentVideoId] = useState(null)
  const [playing, setPlaying] = useState(false)
  const [shuffle, setShuffle] = useState(false)
  const [repeat, setRepeat] = useState(false)
  const [url, setUrl] = useState('')
  const [urlError, setUrlError] = useState('')
  const [search, setSearch] = useState('')
  const [newPlaylistOpen, setNewPlaylistOpen] = useState(false)
  const [newPlaylistName, setNewPlaylistName] = useState('')
  const [shareModalOpen, setShareModalOpen] = useState(false)
  const [shareUrl, setShareUrl] = useState('')
  const [shareMessage, setShareMessage] = useState('')
  const [shareError, setShareError] = useState('')
  const [shareBusy, setShareBusy] = useState(false)
  const [sharedPlaylist, setSharedPlaylist] = useState(null)
  const [sharedLoading, setSharedLoading] = useState(() => Boolean(new URLSearchParams(window.location.search).get('share')))
  const [sharedError, setSharedError] = useState('')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [renameValue, setRenameValue] = useState('')
  const [playerError, setPlayerError] = useState('')
  const [saveStatus, setSaveStatus] = useState('checking')
  const [storageReady, setStorageReady] = useState(false)
  const [dataError, setDataError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [theme, setTheme] = useState(() => localStorage.getItem('sideplay-theme') === 'dark' ? 'dark' : 'light')
  const sharedId = new URLSearchParams(window.location.search).get('share')
  const isSharedView = Boolean(sharedId)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  const activePlaylist = isSharedView
    ? sharedPlaylist
    : playlists.find((playlist) => playlist.id === activePlaylistId) || null
  const videos = activePlaylist
    ? activePlaylist.videos
    : isSharedView ? [] : playlists.flatMap((playlist) => playlist.videos.map((video) => ({ ...video, playlistName: playlist.name })))
  const currentVideo = videos.find((video) => video.videoId === currentVideoId) || null
  const visibleVideos = videos.filter((video) => `${video.title} ${video.channel || ''}`.toLowerCase().includes(search.toLowerCase()))

  useEffect(() => {
    if (!firebaseConfigured || !auth) return

    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser)
      setAuthReady(true)
      setPlaylists([])
      setActivePlaylistId(null)
      setStorageReady(false)
      setDataError('')
      setLoadAttempt(0)
      setSaveStatus(nextUser ? 'checking' : 'signed-out')
    })
  }, [])

  useEffect(() => {
    if (!sharedId || !db) return
    let cancelled = false

    getDoc(doc(db, 'sharedPlaylists', sharedId)).then((snapshot) => {
      if (cancelled) return
      const data = snapshot.data()
      if (!snapshot.exists() || data?.public !== true || !data.playlist) {
        setSharedError('This playlist link is unavailable or sharing has been turned off.')
      } else {
        setSharedPlaylist({ ...data.playlist, shareId: sharedId })
      }
    }).catch(() => {
      if (!cancelled) setSharedError('Could not load this shared playlist. Check your connection and try again.')
    }).finally(() => {
      if (!cancelled) setSharedLoading(false)
    })

    return () => { cancelled = true }
  }, [sharedId])

  useEffect(() => {
    if (!authReady || !user || !db || isSharedView) return
    let cancelled = false

    async function loadUserPlaylists() {
      setDataError('')
      try {
        const playlistCollection = collection(db, 'users', user.uid, 'playlists')
        const snapshot = await getDocs(playlistCollection)
        let loaded = snapshot.docs.map((playlistDoc) => ({ ...playlistDoc.data(), id: playlistDoc.id }))
        const legacyOwner = localStorage.getItem(LEGACY_OWNER_KEY)
        const userCache = readUserCache(user.uid)
        let legacy = []

        if (!legacyOwner || legacyOwner === user.uid) {
          legacy = readLegacyPlaylists()
          if (!legacy.length) {
            try {
              const response = await fetch('/api/playlists')
              if (response.ok) {
                const filePlaylists = await response.json()
                if (Array.isArray(filePlaylists)) legacy = filePlaylists
              }
            } catch {
              legacy = []
            }
          }
        }

        if (!loaded.length) {
          const recoverable = new Map(legacy.filter((playlist) => playlist?.id).map((playlist) => [playlist.id, playlist]))
          userCache.forEach((playlist) => {
            if (playlist?.id) recoverable.set(playlist.id, playlist)
          })
          const toImport = [...recoverable.values()]
          if (toImport.length) {
            const batch = writeBatch(db)
            toImport.forEach((playlist) => batch.set(doc(playlistCollection, playlist.id), {
              id: playlist.id,
              name: playlist.name,
              videos: playlist.videos,
              shareId: playlist.shareId || null,
              updatedAt: serverTimestamp(),
            }))
            await batch.commit()
            loaded = toImport
          }
        } else if (!legacyOwner) {
          const knownIds = new Set(loaded.map((playlist) => playlist.id))
          const toImport = legacy.filter((playlist) => playlist?.id && !knownIds.has(playlist.id))
          if (toImport.length) {
            const batch = writeBatch(db)
            toImport.forEach((playlist) => batch.set(doc(playlistCollection, playlist.id), {
              id: playlist.id,
              name: playlist.name,
              videos: playlist.videos,
              updatedAt: serverTimestamp(),
            }))
            await batch.commit()
            loaded = [...toImport, ...loaded]
          }
        }

        if (!legacyOwner) {
          localStorage.setItem(LEGACY_OWNER_KEY, user.uid)
          localStorage.removeItem(STORAGE_KEY)
        }

        if (cancelled) return
        localStorage.setItem(`${USER_CACHE_PREFIX}${user.uid}`, JSON.stringify(loaded))
        setPlaylists(loaded)
        setActivePlaylistId(loaded[0]?.id || null)
        setStorageReady(true)
        setSaveStatus('cloud')
      } catch (error) {
        if (cancelled) return
        setDataError(error.code === 'permission-denied'
          ? 'Firestore denied access. Publish firestore.rules in your Firebase project. Your local recovery copy has been kept.'
          : `Could not load playlists (${error.code || 'connection error'}). Your local recovery copy has been kept.`)
        setSaveStatus('error')
      }
    }

    loadUserPlaylists()
    return () => { cancelled = true }
  }, [authReady, user, isSharedView, loadAttempt])

  useEffect(() => {
    if (!storageReady || !user || !db || isSharedView) return
    let cancelled = false
    localStorage.setItem(`${USER_CACHE_PREFIX}${user.uid}`, JSON.stringify(playlists))
    const timeout = setTimeout(() => {
      const playlistCollection = collection(db, 'users', user.uid, 'playlists')
      getDocs(playlistCollection).then((snapshot) => {
        if (cancelled) return
        const batch = writeBatch(db)
        const currentIds = new Set(playlists.map((playlist) => playlist.id))

        playlists.forEach((playlist) => {
          const storedPlaylist = { id: playlist.id, name: playlist.name, videos: playlist.videos, shareId: playlist.shareId || null }
          batch.set(doc(playlistCollection, playlist.id), { ...storedPlaylist, updatedAt: serverTimestamp() })
          if (playlist.shareId) {
            batch.set(doc(db, 'sharedPlaylists', playlist.shareId), {
              ownerUid: user.uid,
              public: true,
              playlist: { id: playlist.id, name: playlist.name, videos: playlist.videos },
              updatedAt: serverTimestamp(),
            })
          }
        })
        snapshot.docs.forEach((playlistDoc) => {
          if (!currentIds.has(playlistDoc.id)) batch.delete(playlistDoc.ref)
        })
        return batch.commit()
      }).then(() => {
        if (!cancelled) {
          setDataError('')
          setSaveStatus('cloud')
        }
      }).catch((error) => {
        if (!cancelled) {
          setDataError(error.code === 'permission-denied'
            ? 'Firestore denied playlist writes. Publish firestore.rules. A recovery copy is saved in this browser.'
            : `Firestore sync failed (${error.code || 'connection error'}). A recovery copy is saved in this browser.`)
          setSaveStatus('error')
        }
      })
    }, 350)

    return () => {
      cancelled = true
      clearTimeout(timeout)
    }
  }, [playlists, user, storageReady, isSharedView])

  useEffect(() => {
    localStorage.setItem('sideplay-theme', theme)
  }, [theme])

  useEffect(() => {
    if (!mobileMenuOpen) return

    function closeOnEscape(event) {
      if (event.key === 'Escape') setMobileMenuOpen(false)
    }

    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [mobileMenuOpen])

  function updateActivePlaylist(update) {
    setPlaylists((current) => current.map((playlist) => playlist.id === activePlaylistId ? update(playlist) : playlist))
  }

  function selectPlaylist(playlist) {
    setActivePlaylistId(playlist.id)
    setCurrentVideoId(null)
    setPlaying(false)
    setSearch('')
    setPlayerError('')
  }

  function selectAllVideos() {
    setActivePlaylistId(null)
    setCurrentVideoId(null)
    setPlaying(false)
    setSearch('')
  }

  function addPlaylist(event) {
    event.preventDefault()
    const name = newPlaylistName.trim()
    if (!name) return
    const playlist = { id: crypto.randomUUID(), name, videos: [] }
    setPlaylists((current) => [...current, playlist])
    setActivePlaylistId(playlist.id)
    setCurrentVideoId(null)
    setPlaying(false)
    setNewPlaylistName('')
    setNewPlaylistOpen(false)
  }

  function deletePlaylist(playlistId) {
    const deletedPlaylist = playlists.find((playlist) => playlist.id === playlistId)
    if (deletedPlaylist?.shareId && db) {
      deleteDoc(doc(db, 'sharedPlaylists', deletedPlaylist.shareId)).catch(() => setDataError('Could not revoke the deleted playlist share link.'))
    }
    const remaining = playlists.filter((playlist) => playlist.id !== playlistId)
    setPlaylists(remaining)
    if (activePlaylistId === playlistId) {
      setActivePlaylistId(remaining[0]?.id || null)
      setCurrentVideoId(remaining[0]?.videos[0]?.videoId || null)
      setPlaying(false)
    }
  }

  async function addVideo(event) {
    event.preventDefault()
    const videoId = getVideoId(url)
    if (!videoId) {
      setUrlError('Paste a valid YouTube video link or 11-character video ID.')
      return
    }
    if (!activePlaylist) {
      setUrlError('Create a playlist before adding videos.')
      return
    }
    if (activePlaylist.videos.some((video) => video.videoId === videoId)) {
      setUrlError('That video is already in this playlist.')
      return
    }

    const track = { id: crypto.randomUUID(), videoId, title: 'YouTube video', channel: 'Loading video details...' }
    updateActivePlaylist((playlist) => ({ ...playlist, videos: [...playlist.videos, track] }))
    setUrl('')
    setUrlError('')
    try {
      const response = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`)
      if (!response.ok) return
      const details = await response.json()
      setPlaylists((current) => current.map((playlist) => ({
        ...playlist,
        videos: playlist.videos.map((video) => video.id === track.id ? { ...video, title: details.title, channel: details.author_name } : video),
      })))
    } catch {
      setPlaylists((current) => current.map((playlist) => ({
        ...playlist,
        videos: playlist.videos.map((video) => video.id === track.id ? { ...video, title: `YouTube video ${videoId}`, channel: 'YouTube' } : video),
      })))
    }
  }

  function selectVideo(track) {
    setCurrentVideoId(track.videoId)
    setPlayerError('')
  }

  function moveToNext() {
    if (!videos.length) return
    const currentIndex = videos.findIndex((video) => video.videoId === currentVideoId)
    if (shuffle && videos.length > 1) {
      const choices = videos.filter((video) => video.videoId !== currentVideoId)
      setCurrentVideoId(choices[getRandomIndex(choices.length)].videoId)
      setPlaying(true)
      return
    }
    if (currentIndex < videos.length - 1) {
      setCurrentVideoId(videos[currentIndex + 1].videoId)
      setPlaying(true)
    } else if (repeat) {
      setCurrentVideoId(videos[0].videoId)
      setPlaying(true)
    } else {
      setPlaying(false)
    }
  }

  function moveToPrevious() {
    if (!videos.length) return
    const currentIndex = videos.findIndex((video) => video.videoId === currentVideoId)
    const previousIndex = currentIndex > 0 ? currentIndex - 1 : repeat ? videos.length - 1 : 0
    setCurrentVideoId(videos[previousIndex].videoId)
    setPlaying(true)
  }

  function reorderTracks(event) {
    if (!activePlaylist) return
    const { active, over } = event
    if (!over || active.id === over.id) return
    updateActivePlaylist((playlist) => {
      const oldIndex = playlist.videos.findIndex((video) => video.id === active.id)
      const newIndex = playlist.videos.findIndex((video) => video.id === over.id)
      return { ...playlist, videos: arrayMove(playlist.videos, oldIndex, newIndex) }
    })
  }

  function removeTrack(trackId) {
    const removed = videos.find((video) => video.id === trackId)
    if (activePlaylist) {
      updateActivePlaylist((playlist) => ({ ...playlist, videos: playlist.videos.filter((video) => video.id !== trackId) }))
    } else {
      setPlaylists((current) => current.map((playlist) => ({
        ...playlist,
        videos: playlist.videos.filter((video) => video.id !== trackId),
      })))
    }
    if (removed?.videoId === currentVideoId) {
      const next = videos.find((video) => video.id !== trackId)
      setCurrentVideoId(next?.videoId || null)
      setPlaying(false)
    }
  }

  function savePlaylistName(event) {
    event.preventDefault()
    const name = renameValue.trim()
    if (name) updateActivePlaylist((playlist) => ({ ...playlist, name }))
    setRenaming(false)
  }

  async function createShareLink() {
    if (!activePlaylist || !user || !db) return
    setShareBusy(true)
    setShareModalOpen(true)
    setShareUrl('')
    setShareError('')
    setShareMessage('')

    try {
      const shareId = activePlaylist.shareId || crypto.randomUUID()
      await setDoc(doc(db, 'sharedPlaylists', shareId), {
        ownerUid: user.uid,
        public: true,
        playlist: { id: activePlaylist.id, name: activePlaylist.name, videos: activePlaylist.videos },
        updatedAt: serverTimestamp(),
      })
      if (!activePlaylist.shareId) updateActivePlaylist((playlist) => ({ ...playlist, shareId }))
      const link = new URL(window.location.href)
      link.searchParams.set('share', shareId)
      link.hash = ''
      setShareUrl(link.toString())
      setShareModalOpen(true)
    } catch (error) {
      setShareError(error.code === 'permission-denied'
        ? 'Firestore rules blocked sharing. Deploy the included firestore.rules file.'
        : 'Could not create the share link. Check your connection and try again.')
    } finally {
      setShareBusy(false)
    }
  }

  async function copyShareLink() {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setShareMessage('Link copied to clipboard.')
    } catch {
      setShareMessage('Copy the link from the field above.')
    }
  }

  async function shareWithDevice() {
    if (!navigator.share) {
      await copyShareLink()
      return
    }
    try {
      await navigator.share({ title: activePlaylist?.name || 'Sideplay playlist', url: shareUrl })
    } catch (error) {
      if (error.name !== 'AbortError') setShareMessage('Use Copy link to share this playlist.')
    }
  }

  async function stopSharing() {
    if (!activePlaylist?.shareId || !db) return
    setShareBusy(true)
    try {
      await deleteDoc(doc(db, 'sharedPlaylists', activePlaylist.shareId))
      updateActivePlaylist((playlist) => ({ ...playlist, shareId: null }))
      setShareModalOpen(false)
      setShareUrl('')
      setShareMessage('')
      setShareError('')
    } catch {
      setShareError('Could not turn off sharing. Check your connection and try again.')
    } finally {
      setShareBusy(false)
    }
  }

  async function handleSignOut() {
    if (!auth) return
    await signOut(auth)
    setShareModalOpen(false)
  }

  const canManagePlaylists = Boolean(user && !isSharedView)

  if (!isSharedView && !authReady) {
    return <main className="auth-screen"><div className="auth-status">Checking your account...</div></main>
  }

  if (isSharedView && !firebaseConfigured) {
    return <main className="auth-screen"><div className="auth-status">Shared playlists require Firebase configuration. Configure this app, then reopen the link.</div></main>
  }

  if (isSharedView && (sharedLoading || (!sharedPlaylist && !sharedError))) {
    return <main className="auth-screen"><div className="auth-status">Loading shared playlist...</div></main>
  }

  if (isSharedView && sharedError) {
    return <main className="auth-screen"><div className="auth-status" role="alert">{sharedError}</div></main>
  }

  if (!isSharedView && !user) return <AuthScreen theme={theme} onToggleTheme={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')} />

  if (!isSharedView && user && !storageReady && !dataError) {
    return <main className="auth-screen"><div className="auth-status">Loading your playlists from Firestore...</div></main>
  }

  if (!isSharedView && user && !storageReady && dataError) {
    return (
      <main className="auth-screen" data-theme={theme}>
        <section className="auth-panel firestore-error-panel" role="alert">
          <span className="eyebrow">PLAYLIST SYNC</span>
          <h1>Your library isn’t loaded</h1>
          <p className="auth-intro">{dataError}</p>
          <p className="auth-intro">Your playlist recovery copy stays in this browser. Once Firestore access is fixed, retry to restore it.</p>
          <div className="firestore-retry-actions">
            <button className="auth-submit" type="button" onClick={() => { setDataError(''); setSaveStatus('checking'); setLoadAttempt((attempt) => attempt + 1) }}>Retry Firestore</button>
            <button className="auth-text-button" type="button" onClick={handleSignOut}>Log out</button>
          </div>
        </section>
      </main>
    )
  }

  return (
    <div className={`app-shell ${isSharedView ? 'is-shared-view' : ''}`} data-theme={theme}>
      <header className="topbar">
        <a className="brand" href="#home" aria-label="Sideplay home">
          <span className="brand-mark"><ListMusic size={19} strokeWidth={2.2} /></span>
          <span>sideplay<span className="brand-period">.</span></span>
        </a>
        {!isSharedView && <button className="mobile-menu-trigger" type="button" aria-label="Open playlist menu" aria-expanded={mobileMenuOpen} aria-controls="mobile-playlist-drawer" onClick={() => setMobileMenuOpen(true)}><Menu size={19} /><span>Playlists</span><ChevronDown size={14} /></button>}
        <div className="topbar-actions">
          <div className={`topbar-note storage-${saveStatus}`} title={isSharedView ? 'Anyone with this link can view this playlist' : 'Your private playlists are stored in your Firebase account'}><span className="status-dot" />{isSharedView ? 'SHARED PLAYLIST' : saveStatus === 'cloud' ? 'FIRESTORE ACTIVE' : saveStatus === 'checking' ? 'SYNCING PLAYLISTS' : saveStatus === 'error' ? 'DATABASE ERROR' : 'FIRESTORE'}</div>
          <button className="theme-toggle icon-button" type="button" title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')}>
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          {canManagePlaylists && <div className="account-controls"><span className="account-email">{user.email}</span><button className="icon-button" type="button" title="Log out" aria-label="Log out" onClick={handleSignOut}><LogOut size={17} /></button></div>}
          {!isSharedView && <button className="help-button" type="button" title="Your playlists are private to your account unless shared" aria-label="About Sideplay"><CircleHelp size={18} /></button>}
        </div>
      </header>

      {!isSharedView && mobileMenuOpen && (
        <div className="mobile-drawer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setMobileMenuOpen(false) }}>
          <aside className="mobile-playlist-drawer" id="mobile-playlist-drawer" role="dialog" aria-modal="true" aria-label="Playlist navigation">
            <div className="mobile-drawer-heading">
              <div><span className="eyebrow">YOUR LIBRARY</span><h2>Playlists</h2></div>
              <button className="icon-button" type="button" aria-label="Close playlist menu" onClick={() => setMobileMenuOpen(false)}><X size={19} /></button>
            </div>
            <nav className="mobile-drawer-nav" aria-label="Choose a playlist">
              <button className={`mobile-drawer-item ${!activePlaylist ? 'selected' : ''}`} type="button" aria-current={!activePlaylist ? 'page' : undefined} onClick={() => { selectAllVideos(); setMobileMenuOpen(false) }}>
                <span className="drawer-item-icon"><Clapperboard size={17} /></span>
                <span className="drawer-item-copy"><span>All videos</span><small>Every playlist</small></span>
                <span className="drawer-item-count">{playlists.reduce((count, playlist) => count + playlist.videos.length, 0)}</span>
              </button>
              {playlists.map((playlist, index) => (
                <button className={`mobile-drawer-item ${playlist.id === activePlaylistId ? 'selected' : ''}`} type="button" key={playlist.id} aria-current={playlist.id === activePlaylistId ? 'page' : undefined} onClick={() => { selectPlaylist(playlist); setMobileMenuOpen(false) }}>
                  <span className={`playlist-art art-${index % 4}`}><ListMusic size={17} /></span>
                  <span className="drawer-item-copy"><span>{playlist.name}</span><small>{playlist.videos.length} {playlist.videos.length === 1 ? 'video' : 'videos'}</small></span>
                  <span className="drawer-item-count">{playlist.videos.length}</span>
                </button>
              ))}
            </nav>
            <button className="drawer-create-playlist" type="button" onClick={() => { setMobileMenuOpen(false); setNewPlaylistOpen(true) }}><Plus size={17} /> New playlist</button>
          </aside>
        </div>
      )}

      <div className="workspace">
        {!isSharedView && <aside className="sidebar">
          <div className="sidebar-heading">
            <div>
              <span className="eyebrow">YOUR LIBRARY</span>
              <h2>Playlists</h2>
            </div>
            <button className="icon-button add-playlist-button" type="button" title="Create playlist" aria-label="Create playlist" onClick={() => setNewPlaylistOpen(true)}><Plus size={19} /></button>
          </div>
          <button className={`library-link ${!activePlaylist ? 'library-active' : ''}`} type="button" onClick={selectAllVideos}>
            <Clapperboard size={17} /> All videos <span>{playlists.reduce((count, playlist) => count + playlist.videos.length, 0)}</span>
          </button>
          <div className="playlist-label">COLLECTIONS <ChevronDown size={14} /></div>
          <nav className="playlist-nav" aria-label="Your playlists">
            {playlists.map((playlist, index) => (
              <div className={`playlist-item ${playlist.id === activePlaylistId ? 'selected' : ''}`} key={playlist.id}>
                <button type="button" className="playlist-select" onClick={() => selectPlaylist(playlist)}>
                  <span className={`playlist-art art-${index % 4}`}><ListMusic size={16} /></span>
                  <span className="playlist-label-copy"><span>{playlist.name}</span><small>{playlist.videos.length} {playlist.videos.length === 1 ? 'video' : 'videos'}</small></span>
                </button>
                <button className="icon-button playlist-delete" type="button" title={`Delete ${playlist.name}`} aria-label={`Delete ${playlist.name}`} onClick={() => deletePlaylist(playlist.id)}><Trash2 size={14} /></button>
              </div>
            ))}
          </nav>
          <button className="new-playlist-link" type="button" onClick={() => setNewPlaylistOpen(true)}><Plus size={16} /> New playlist</button>
          <div className="sidebar-bottom">
            <div className="sidebar-stamp">SP<span> / </span>01</div>
            <p>A little more intention<br />in what you watch.</p>
          </div>
        </aside>}

        <main className={`main-content ${isSharedView ? 'shared-view' : ''}`}>
          <section className="queue-panel" aria-label="Playlist queue">
            <div className="content-kicker"><span>YOUR QUEUE</span><span className="kicker-line" /><span>01 / {String(Math.max(playlists.length, 1)).padStart(2, '0')}</span></div>
            <div className="playlist-heading">
              <div className="heading-art"><ListMusic size={28} /></div>
              <div className="heading-copy">
                {renaming ? (
                  <form className="rename-form" onSubmit={savePlaylistName}>
                    <input autoFocus value={renameValue} onChange={(event) => setRenameValue(event.target.value)} onBlur={savePlaylistName} aria-label="Playlist name" />
                    <button className="icon-button" type="submit" title="Save name"><Check size={17} /></button>
                  </form>
                ) : (
                  <button className="playlist-title-button" type="button" disabled={!activePlaylist || !canManagePlaylists} title={canManagePlaylists ? 'Click to rename playlist' : ''} onClick={() => { if (!canManagePlaylists) return; setRenameValue(activePlaylist?.name || ''); setRenaming(true) }}>
                    <h1>{activePlaylist?.name || 'All videos'}</h1><MoreHorizontal size={19} />
                  </button>
                )}
                <p>{activePlaylist ? 'A hand-picked queue, in exactly your order.' : 'All the videos across your playlists.'}</p>
                {activePlaylist && canManagePlaylists && <button className="share-playlist-button" type="button" onClick={createShareLink} disabled={shareBusy}><Share2 size={15} />{shareBusy ? 'Creating link...' : activePlaylist.shareId ? 'Manage share link' : 'Share playlist'}</button>}
                {dataError && <p className="form-error" role="alert">{dataError}</p>}
              </div>
            </div>

            {!isSharedView && <form className="add-video-form" onSubmit={addVideo}>
              <span className="input-icon"><Plus size={18} /></span>
              <input value={url} onChange={(event) => { setUrl(event.target.value); setUrlError('') }} placeholder="Paste a YouTube link to add a video" aria-label="YouTube video URL" />
              <button type="submit" disabled={!activePlaylist || !url.trim()}><span>Add video</span><ChevronRight size={16} /></button>
            </form>}
            {urlError && <p className="form-error" role="alert">{urlError}</p>}
            {isSharedView && <p className="shared-readonly-note">Shared playlist · viewing only</p>}

            <div className="queue-toolbar">
              <div className="queue-count"><span className="count-number">{String(videos.length).padStart(2, '0')}</span><span>IN THIS PLAYLIST</span></div>
              <label className="search-box"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a video" aria-label="Search playlist" /></label>
            </div>

            {videos.length > 0 ? (
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={reorderTracks}>
                <SortableContext items={visibleVideos.map((video) => video.id)} strategy={verticalListSortingStrategy}>
                  <ol className="track-list">
                    {visibleVideos.map((video) => (
                      <SortableTrack key={video.id} track={video} index={videos.indexOf(video)} active={video.videoId === currentVideoId} canReorder={Boolean(activePlaylist) && canManagePlaylists} canManage={canManagePlaylists} onSelect={selectVideo} onRemove={removeTrack} />
                    ))}
                  </ol>
                </SortableContext>
              </DndContext>
            ) : (
              <div className="empty-queue"><span className="empty-icon"><ArrowDownUp size={21} /></span><strong>{activePlaylist ? 'This playlist is ready for its first video.' : 'No videos saved yet.'}</strong><span>{activePlaylist ? 'Paste any YouTube video link above to build your queue.' : 'Create a playlist to start building your library.'}</span></div>
            )}

            {videos.length > 0 && visibleVideos.length === 0 && <p className="no-results">No videos match “{search}”.</p>}

            {!isSharedView && <div className="queue-footnote"><GripVertical size={15} /><span>{activePlaylist ? 'Drag a video to change its place in the queue' : 'Choose a playlist to arrange its videos'}</span></div>}
          </section>

          <section className="player-panel" aria-label="Video player">
            <div className="player-topline"><span><span className="live-dot" /> NOW PLAYING</span><button type="button" className="icon-button player-menu" title="Player options" aria-label="Player options"><MoreHorizontal size={19} /></button></div>
            <div className={`player-frame ${currentVideoId ? '' : 'is-empty'}`}>
              <YoutubePlayer videoId={currentVideoId} playing={playing} onEnded={moveToNext} onPlaybackChange={setPlaying} onError={(code) => setPlayerError(code === null ? '' : getPlayerErrorMessage(code))} />
              {!currentVideoId && <div className="player-empty"><div className="empty-record"><span /></div><p>MAKE ROOM FOR<br /><strong>YOUR NEXT FAVORITE</strong></p><span className="player-empty-caption">Add a video, then press play.</span></div>}
              {playerError && <div className="player-error"><CircleHelp size={19} /><span>{playerError}</span><a href={`https://www.youtube.com/watch?v=${currentVideoId}`} target="_blank" rel="noreferrer">Open video</a><button type="button" onClick={() => setPlayerError('')} aria-label="Dismiss message"><X size={15} /></button></div>}
            </div>
            <div className="now-playing-info">
              <div className="now-playing-copy">
                <span className="eyebrow">UP NEXT, RIGHT HERE</span>
                <h2>{currentVideo?.title || 'Nothing playing yet'}</h2>
                <p>{currentVideo?.channel || 'Pick something from your queue to begin.'}</p>
              </div>
              <div className="video-index">{currentVideo ? `${String(videos.findIndex((video) => video.videoId === currentVideoId) + 1).padStart(2, '0')} / ${String(videos.length).padStart(2, '0')}` : '-- / --'}</div>
            </div>
            <div className="player-controls">
              <button className={`control-button ${shuffle ? 'control-active' : ''}`} type="button" title={shuffle ? 'Turn shuffle off' : 'Shuffle playlist'} aria-label="Toggle shuffle" onClick={() => setShuffle((value) => !value)}><ArrowDownUp size={17} /></button>
              <button className="control-button skip-button" type="button" title="Previous video" aria-label="Previous video" disabled={!videos.length} onClick={moveToPrevious}><SkipBack size={20} fill="currentColor" /></button>
              <button className="play-button" type="button" title={playing ? 'Pause' : 'Play'} aria-label={playing ? 'Pause' : 'Play'} disabled={!videos.length} onClick={() => {
                if (!currentVideoId) {
                  setCurrentVideoId(videos[0].videoId)
                } else {
                  setPlaying((value) => !value)
                }
              }}>{playing ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" />}</button>
              <button className="control-button skip-button" type="button" title="Next video" aria-label="Next video" disabled={!videos.length} onClick={moveToNext}><SkipForward size={20} fill="currentColor" /></button>
              <button className={`control-button ${repeat ? 'control-active' : ''}`} type="button" title={repeat ? 'Repeat off' : 'Repeat playlist'} aria-label="Toggle repeat" onClick={() => setRepeat((value) => !value)}><Repeat size={17} /></button>
            </div>
            <div className="player-bottomline"><span>{activePlaylist?.name || 'SIDEPLAY'}</span><span>YOUTUBE EMBED <ChevronRight size={13} /></span></div>
          </section>
        </main>
      </div>

      <footer className="app-footer"><span>BUILT FOR THE WAY YOU WATCH</span><span>NO ALGORITHMS. JUST YOUR ORDER.</span></footer>

      {newPlaylistOpen && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setNewPlaylistOpen(false) }}>
          <form className="playlist-modal" onSubmit={addPlaylist}>
            <button className="modal-close icon-button" type="button" aria-label="Close" onClick={() => setNewPlaylistOpen(false)}><X size={18} /></button>
            <span className="eyebrow">START A COLLECTION</span>
            <h2>Name your playlist</h2>
            <input autoFocus value={newPlaylistName} onChange={(event) => setNewPlaylistName(event.target.value)} placeholder="e.g. Sunday morning" aria-label="New playlist name" maxLength={48} />
            <button className="modal-submit" type="submit" disabled={!newPlaylistName.trim()}>Create playlist <ChevronRight size={16} /></button>
          </form>
        </div>
      )}

      {shareModalOpen && activePlaylist && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShareModalOpen(false) }}>
          <section className="playlist-modal share-modal" role="dialog" aria-modal="true" aria-labelledby="share-title">
            <button className="modal-close icon-button" type="button" aria-label="Close share dialog" onClick={() => setShareModalOpen(false)}><X size={18} /></button>
            <span className="eyebrow">PUBLIC LINK</span>
            <h2 id="share-title">Share {activePlaylist.name}</h2>
            <p className="share-description">Anyone with this link can view and play the playlist. Your other playlists stay private.</p>
            <label className="share-link-label" htmlFor="share-url">Playlist link</label>
            <input id="share-url" className="share-url-input" readOnly value={shareUrl} onFocus={(event) => event.target.select()} />
            {shareError && <p className="form-error" role="alert">{shareError}</p>}
            {shareMessage && <p className="share-success" role="status">{shareMessage}</p>}
            <div className="share-actions">
              <button className="modal-submit" type="button" onClick={copyShareLink}><Copy size={16} /> Copy link</button>
              <button className="share-native-button" type="button" onClick={shareWithDevice}><ExternalLink size={16} /> Share...</button>
            </div>
            {activePlaylist.shareId && <button className="stop-sharing-button" type="button" disabled={shareBusy} onClick={stopSharing}>Stop sharing this playlist</button>}
          </section>
        </div>
      )}
    </div>
  )
}

export default App
