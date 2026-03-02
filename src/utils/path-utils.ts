/**
 * Path Utilities for converting between local and remote paths
 */

export function localToRemotePath(
  localPath: string,
  vaultFolder: string,
  userId: string
): string {
  // Remove vault folder prefix, add user ID
  const relativePath = localPath.replace(vaultFolder + '/', '')
  return `${userId}/${relativePath}`
}

export function remoteToLocalPath(
  remotePath: string,
  vaultFolder: string,
  userId: string
): string {
  // Remove user ID, add vault folder prefix
  const relativePath = remotePath.replace(`${userId}/`, '')
  return `${vaultFolder}/${relativePath}`
}

export function getParentFolder(path: string): string {
  return path.substring(0, path.lastIndexOf('/'))
}

export function getFileName(path: string): string {
  return path.substring(path.lastIndexOf('/') + 1)
}
