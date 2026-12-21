export interface MediaItem {
  id: string;
  catalogId?: string | null;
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
}

export interface PlaylistDetail {
  id: string;
  title: string;
  description: string;
  artwork: string;
  tracks: PlaylistTrack[];
}

export interface SongDetail {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumId: string | null;
  artwork: string;
  url: string | null;
  genre: string;
  releaseDate: string;
  durationMs: number;
}

export interface AlbumTrack {
  id: string;
  title: string;
  artist: string;
  artwork: string;
  url: string | null;
  durationMs: number;
  trackNumber: number;
}

export interface AlbumDetail {
  id: string;
  title: string;
  artist: string;
  artwork: string;
  url: string | null;
  releaseDate: string;
  genre: string;
  trackCount: number;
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
