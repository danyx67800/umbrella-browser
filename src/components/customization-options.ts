import type { SidebarItemVisibility, ToolbarItemVisibility } from '../../electron/storage';
import {
  ArrowLeft, ArrowRight, Bookmark, Clock3, Download, EyeOff, Gauge,
  Globe2, PanelLeft, Plus, RotateCw, Shield, ShieldCheck, Puzzle
} from 'lucide-react';

export const sidebarVisibilityOptions: { key: keyof SidebarItemVisibility; label: string; icon: typeof Bookmark }[] = [
  { key: 'newTab', label: 'Pulsante Nuova scheda', icon: Plus },
  { key: 'bookmarks', label: 'Preferiti', icon: Bookmark },
  { key: 'history', label: 'Cronologia', icon: Clock3 },
  { key: 'downloads', label: 'Download', icon: Download }
];

export const toolbarVisibilityOptions: { key: keyof ToolbarItemVisibility; label: string; icon: typeof Bookmark }[] = [
  { key: 'sidebarToggle', label: 'Mostra o nascondi barra laterale', icon: PanelLeft },
  { key: 'back', label: 'Indietro', icon: ArrowLeft },
  { key: 'forward', label: 'Avanti', icon: ArrowRight },
  { key: 'reload', label: 'Ricarica / interrompi', icon: RotateCw },
  { key: 'privacy', label: 'Privacy e permessi del sito', icon: Shield },
  { key: 'bookmark', label: 'Aggiungi ai preferiti', icon: Bookmark },
  { key: 'downloads', label: 'Download', icon: Download },
  { key: 'adBlock', label: 'Protezione annunci e tracker del sito', icon: ShieldCheck },
  { key: 'incognito', label: 'Nuova scheda in incognito', icon: EyeOff },
  { key: 'extensions', label: 'Estensioni', icon: Puzzle },
  { key: 'vpn', label: 'Umbrella VPN', icon: Globe2 },
  { key: 'performanceMode', label: 'Modalità performance', icon: Gauge }
];
