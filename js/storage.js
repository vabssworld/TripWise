'use strict';

const STORAGE_KEYS = {
  savedTrips: 'tripwise.trips',
  favourites: 'tripwise.favourites',
  theme: 'tripwise.theme',
  activeTripId: 'tripwise.activeTripId',
  selectedDestination: 'tripwise.destination',
  settings: 'tripwise.settings'
};

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// Returns the fallback if the value is missing, unreadable or the wrong shape
function readItem(key, isValid, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const value = JSON.parse(raw);
    if (isValid(value)) return value;
    throw new Error('Unexpected data shape');
  } catch (error) {
    console.warn(`Resetting ${key}:`, error.message);
    try { localStorage.removeItem(key); } catch { /* storage is blocked */ }
    return fallback;
  }
}

function writeItem(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn(`Could not save ${key}:`, error.message);
    return false;
  }
}

const isTrip = (t) => isObject(t) && typeof t.id === 'string' && typeof t.name === 'string';
const isPlace = (p) => isObject(p) && typeof p.name === 'string' &&
  Number.isFinite(p.latitude) && Number.isFinite(p.longitude);

function loadFromStorage() {
  const trips = readItem(STORAGE_KEYS.savedTrips, Array.isArray, []);
  state.savedTrips = trips.filter(isTrip).map((t) => ({
    ...t, activities: Array.isArray(t.activities) ? t.activities.filter(isObject) : []
  }));
  state.favourites = readItem(STORAGE_KEYS.favourites, Array.isArray, []).filter(isPlace);
  state.theme = readItem(STORAGE_KEYS.theme, (v) => v === 'light' || v === 'dark', 'light');
  state.selectedDestination = readItem(STORAGE_KEYS.selectedDestination, isPlace, state.selectedDestination);
  state.settings = { ...state.settings, ...readItem(STORAGE_KEYS.settings, isObject, {}) };

  const savedId = readItem(STORAGE_KEYS.activeTripId, (v) => v === null || typeof v === 'string', null);
  state.activeTripId = state.savedTrips.some((t) => t.id === savedId)
    ? savedId
    : state.savedTrips[0]?.id || null;
}

// Call after any change you want to keep. Returns false if a write failed.
function saveToStorage() {
  return Object.entries(STORAGE_KEYS)
    .map(([stateKey, storageKey]) => writeItem(storageKey, state[stateKey]))
    .every(Boolean);
}

function clearStorage() {
  try {
    Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key));
  } catch (error) {
    console.warn('Could not clear storage:', error.message);
  }
}
