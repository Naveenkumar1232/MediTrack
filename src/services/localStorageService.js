export function getScopedStorageKey(key) {
  const activeUid = window.localStorage.getItem('meditrack_active_uid');
  if (!activeUid || activeUid === 'demo-user') {
    return key;
  }
  return `${activeUid}_${key}`;
}

export function readStoredData(key, fallback) {
  const scopedKey = getScopedStorageKey(key);
  const value = window.localStorage.getItem(scopedKey);
  return value === null ? fallback : JSON.parse(value);
}

export function writeStoredData(key, value) {
  const scopedKey = getScopedStorageKey(key);
  window.localStorage.setItem(scopedKey, JSON.stringify(value));
  window.dispatchEvent(new Event('meditrack-local-data-changed'));
  return value;
}

export function updateStoredData(key, updater, fallback) {
  return writeStoredData(key, updater(readStoredData(key, fallback)));
}
