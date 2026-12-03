import {
  File, FileArchive, FileAudio, FileCode, FileImage, FileSpreadsheet, FileText, FileVideo,
  type LucideIcon
} from 'lucide-react';

export type DownloadFileTone = 'image' | 'archive' | 'video' | 'audio' | 'document' | 'sheet' | 'code' | 'generic';

export type DownloadFileMeta = { icon: LucideIcon; tone: DownloadFileTone; label: string };

const toneByExtension: Record<string, DownloadFileTone> = {};
const register = (tone: DownloadFileTone, extensions: string[]) => {
  for (const extension of extensions) toneByExtension[extension] = tone;
};

register('image', ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg', 'avif', 'heic', 'ico']);
register('archive', ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso', 'dmg', 'cab']);
register('video', ['mp4', 'mkv', 'webm', 'mov', 'avi', 'm4v', 'wmv']);
register('audio', ['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac', 'opus']);
register('document', ['pdf', 'doc', 'docx', 'txt', 'md', 'rtf', 'odt', 'epub', 'pptx', 'ppt']);
register('sheet', ['csv', 'xls', 'xlsx', 'ods', 'numbers']);
register('code', ['js', 'mjs', 'ts', 'json', 'html', 'htm', 'css', 'py', 'java', 'sh', 'xml', 'yml', 'yaml']);

const metaByTone: Record<DownloadFileTone, { icon: LucideIcon; label: string }> = {
  image: { icon: FileImage, label: 'Immagine' },
  archive: { icon: FileArchive, label: 'Archivio' },
  video: { icon: FileVideo, label: 'Video' },
  audio: { icon: FileAudio, label: 'Audio' },
  document: { icon: FileText, label: 'Documento' },
  sheet: { icon: FileSpreadsheet, label: 'Foglio di calcolo' },
  code: { icon: FileCode, label: 'Codice' },
  generic: { icon: File, label: 'File' }
};

export function downloadFileMeta(filename: string): DownloadFileMeta {
  const extension = filename.includes('.') ? filename.split('.').pop()?.toLowerCase() ?? '' : '';
  const tone = toneByExtension[extension] ?? 'generic';
  return { tone, ...metaByTone[tone] };
}
