'use strict';

// Single source of truth. Loaded first, so later scripts can use these names.
const state = {
  currentView: 'dashboard',
  selectedDestination: {
    id: 2988507, name: 'Paris', region: 'Île-de-France', country: 'France', countryCode: 'FR',
    latitude: 48.8534, longitude: 2.3488, timezone: 'Europe/Paris', population: 2138551, currency: 'EUR'
  },
  weatherData: null,
  currencyData: null,
  savedTrips: [],          // each trip: { id, name, city, start, end, budget, activities: [] }
  favourites: [],
  activeTripId: null,
  filters: { date: 'all', category: 'all' },
  settings: { homeCurrency: 'INR', tempUnit: 'celsius' },
  loading: { search: false, weather: false, currency: false, compare: false },
  errors: { search: null, weather: null, currency: null, compare: null },
  theme: 'light'
};

const updateState = (changes) => Object.assign(state, changes);
const setLoading = (key, value) => { state.loading[key] = value; };
const setError = (key, message) => { state.errors[key] = message; };
const setFilters = (changes) => { state.filters = { ...state.filters, ...changes }; };
const isLoading = () => Object.values(state.loading).includes(true);
const createId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const getActiveTrip = () => state.savedTrips.find((trip) => trip.id === state.activeTripId) || null;

// Adds the item, or replaces the one with the same id
const upsert = (list, item) =>
  list.some((old) => old.id === item.id)
    ? list.map((old) => (old.id === item.id ? { ...old, ...item } : old))
    : [...list, item];

function saveTripToState(trip) {
  const id = trip.id || createId();
  const existing = state.savedTrips.find((t) => t.id === id);
  state.savedTrips = upsert(state.savedTrips, { activities: [], ...existing, ...trip, id });
  state.activeTripId = id;
}

function deleteTripFromState(id) {
  state.savedTrips = state.savedTrips.filter((trip) => trip.id !== id);
  if (state.activeTripId === id) state.activeTripId = state.savedTrips[0]?.id || null;
}

function saveActivityToState(activity) {
  const trip = getActiveTrip();
  if (!trip) return false;
  trip.activities = upsert(trip.activities, { ...activity, id: activity.id || createId() });
  return true;
}

function deleteActivityFromState(id) {
  const trip = getActiveTrip();
  if (trip) trip.activities = trip.activities.filter((a) => a.id !== id);
}

function getFilteredActivities() {
  const { date, category } = state.filters;
  return (getActiveTrip()?.activities || [])
    .filter((a) => date === 'all' || a.date === date)
    .filter((a) => category === 'all' || a.category === category)
    .sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`));
}

function toggleFavourite(place) {
  const exists = state.favourites.some((f) => f.id === place.id);
  state.favourites = exists
    ? state.favourites.filter((f) => f.id !== place.id)
    : [...state.favourites, place];
}
