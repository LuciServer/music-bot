export interface MediaItem {
  id: string;
  catalogId?: string | null;
  albumId?: string | null;
  title: string;
  artist: string;
  album?: string;
  artwork: string;
  url: string | null;
}

export interface SearchResults {
  songs: MediaItem[];
  albums: MediaItem[];
}

export interface LibraryPlaylist {
  id: string;
  title: string;
  trackCount: number | null;
  artwork: string;
  owner?: string | null;
  sharedWith?: string[];
}

export interface LibraryData {
  playlists: LibraryPlaylist[];
  songs: MediaItem[];
  albums: MediaItem[];
}

export interface PlaylistTrack {
  id: string;
  title: string;
  artist: string;
  artwork: string;
  url: string | null;
  catalogId?: string | null;
  albumId?: string | null;
  durationMs?: number;
  trackNumber?: number;
  discNumber?: number;
  explicit?: boolean;
  hasLyrics?: boolean;
  composer?: string;
}

export interface PlaylistDetail {
  id: string;
  title: string;
  description: string;
  artwork: string;
  tracks: PlaylistTrack[];
  owner?: string | null;
  sharedWith?: string[];
}

export interface SongDetail {
  id: string;
  title: string;
  artist: string;
  primaryArtist: string;
  albumArtist: string;
  album: string;
  albumId: string | null;
  artwork: string;
  url: string | null;
  genre: string;
  releaseDate: string;
  durationMs: number;
  trackNumber: number;
  discNumber: number;
  composer: string;
  isrc: string;
  explicit: boolean;
  hasLyrics: boolean;
  appleDigitalMaster: boolean;
  masteredForItunes: boolean;
  artistId: string | null;
}

export interface AlbumTrack {
  id: string;
  title: string;
  artist: string;
  artwork: string;
  url: string | null;
  durationMs: number;
  trackNumber: number;
  discNumber: number;
  composer: string;
  explicit: boolean;
  hasLyrics: boolean;
}

export interface AlbumDetail {
  id: string;
  title: string;
  artist: string;
  primaryArtist: string;
  artwork: string;
  url: string | null;
  releaseDate: string;
  genre: string;
  trackCount: number;
  recordLabel: string;
  copyright: string;
  upc: string;
  editorialNotes: string;
  isSingle: boolean;
  isCompilation: boolean;
  explicit: boolean;
  masteredForItunes: boolean;
  totalDurationMs: number;
  artistId: string | null;
  tracks: AlbumTrack[];
}

export interface DownloadJob {
  id: string;
  url: string;
  state: string;
  progress: number;
  done: boolean;
  ok: boolean;
  message: string;
  out_dir: string;
}
