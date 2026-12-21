"use client";

import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";

export interface PlayerTrack {
  title: string;
  artist: string;
  artwork?: string;
  url?: string | null;
}

interface PlayerState {
  track: PlayerTrack | null;
  select: (track: PlayerTrack) => void;
}

const PlayerContext = createContext<PlayerState>({
  track: null,
  select: () => {},
});

export function usePlayer(): PlayerState {
  return useContext(PlayerContext);
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [track, setTrack] = useState<PlayerTrack | null>(null);
  return (
    <PlayerContext.Provider value={{ track, select: setTrack }}>
      {children}
    </PlayerContext.Provider>
  );
}
