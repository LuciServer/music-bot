import { DownloadIcon, HomeIcon, ListMusicIcon, UsersIcon } from 'lucide-react';
import type { ComponentType } from 'react';

export interface NavItem {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  active: (pathname: string) => boolean;
}

export const siteConfig = {
  name: 'MusicBot',
  description: 'Search and download Apple Music tracks, albums and playlists.',
};

export const NAV_ITEMS: NavItem[] = [
  {
    href: '/',
    label: 'Home',
    icon: HomeIcon,
    active: (pathname: string) => pathname === '/',
  },
  {
    href: '/playlists',
    label: 'Playlists',
    icon: ListMusicIcon,
    active: (pathname: string) => pathname.startsWith('/playlists'),
  },
  {
    href: '/downloads',
    label: 'Downloads',
    icon: DownloadIcon,
    active: (pathname: string) => pathname.startsWith('/downloads'),
  },
];

export const ADMIN_NAV_ITEM: NavItem = {
  href: '/admin/users',
  label: 'Users',
  icon: UsersIcon,
  active: (pathname: string) => pathname.startsWith('/admin'),
};
