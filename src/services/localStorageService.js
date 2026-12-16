export function readStoredData(key, fallback) {
  const value = window.localStorage.getItem(key);
  return value === null ? fallback : JSON.parse(value);
}

export function writeStoredData(key, value) {
  window.localStorage.setItem(key, JSON.stringify(value));
  window.dispatchEvent(new Event('meditrack-local-data-changed'));
  return value;
}

export function updateStoredData(key, updater, fallback) {
  return writeStoredData(key, updater(readStoredData(key, fallback)));
}
