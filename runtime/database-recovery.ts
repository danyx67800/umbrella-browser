import { copyFileSync, constants } from 'node:fs';

export function preserveCorruptDatabase(path: string, timestamp = Date.now()) {
  const backupPath = `${path}.corrupt-${timestamp}`;
  copyFileSync(path, backupPath, constants.COPYFILE_EXCL);
  return backupPath;
}
