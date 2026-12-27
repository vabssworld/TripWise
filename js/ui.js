'use strict';
// UI layer: reads `state` and draws it. It never calls an API or changes data.

const $ = (selector) => document.querySelector(selector);

// DOM helper around createElement. textContent treats user text as text, never as HTML.
function el(tag, className = '', text = '', data = {}) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  Object.assign(node.dataset, data);   // e.g. data-action="delete"
  return node;
}
// Creates a parent element and puts children inside it
function box(tag, className, ...children) {
  const node = el(tag, className);
  node.append(...children);
  return node;
}
const button = (text, action, id = '', className = 'btn') => {
  const b = el('button', className, text, { action, id });
  b.type = 'button';
  return b;
};
const stat = (name, value) => box('div', '', el('dt', '', name), el('dd', '', value));
const money = (n) => `${state.settings.homeCurrency} ${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const sum = (list) => list.reduce((total, a) => total + Number(a.cost), 0);

function toast(message, type = '') {
  const node = el('div', `toast ${type}`, message);
  $('#toast-container').append(node);
  setTimeout(() => node.remove(), 3500);
}

function errorBox(message, action, id = '') {
  return box('div', 'state error', el('p', '', message), button('Retry', action, id));
}

function showView(view) {
  updateState({ currentView: view });
  document.querySelectorAll('.view').forEach((s) => { s.hidden = s.id !== `view-${view}`; });
  document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.view === view));
}

const renderTheme = () => { document.documentElement.dataset.theme = state.theme; };
const renderLoader = () => { $('#global-loader').hidden = !isLoading(); };

function renderSearch(results = []) {
  const list = $('#search-results');
  const { search: loading } = state.loading;
  const { search: error } = state.errors;
  let items;
  if (loading) items = [el('li', 'skeleton', 'Searching')];
  else if (error) items = [box('li', '', errorBox(error, 'retry-search'))];
  else if (!results.length) items = [el('li', 'muted', 'No destinations found')];
  else items = results.map((r, index) =>
    el('li', '', [r.name, r.region, r.country].filter(Boolean).join(', '), { index }));
  list.replaceChildren(...items);
  list.hidden = false;
}

function renderClock() {
  const node = $('#local-time');
  if (!node) return;
  try {
    node.textContent = new Date().toLocaleTimeString('en-GB',
      { hour: '2-digit', minute: '2-digit', timeZone: state.selectedDestination.timezone });
  } catch { node.textContent = 'Unavailable'; }
}

function renderDestination() {
  const p = state.selectedDestination;
  $('#city-badge').textContent = `📍 ${p.name}, ${p.country}`;
  const time = stat('Local time', '');
  time.querySelector('dd').id = 'local-time';
  $('#city-card').replaceChildren(el('h1', '', `${p.name}, ${p.country}`), el('p', 'muted', p.region),
    box('dl', 'stats', time, stat('Timezone', p.timezone || '—'),
      stat('Coordinates', `${p.latitude.toFixed(2)}, ${p.longitude.toFixed(2)}`),
      stat('Population', p.population ? p.population.toLocaleString() : '—'),
      stat('Currency', p.currency || '—')));
  renderClock();
}

const percent = (value) => (value === null ? '—' : `${value}%`);

function renderWeather() {
  const w = state.weatherData;
  const loading = state.loading.weather;
  const card = $('#weather-card');
  $('#forecast-error').hidden = !state.errors.weather;
  if (state.errors.weather) $('#forecast-error p').textContent = state.errors.weather;

  if (loading || !w) {   // skeletons while waiting, nothing extra after an error
    card.replaceChildren(el('div', loading ? 'skeleton' : 'muted', loading ? '' : 'Weather unavailable'));
    $('#forecast').replaceChildren(...(loading ? Array.from({ length: 7 }, () => el('div', 'card skeleton')) : []));
    return;
  }
  card.replaceChildren(
    box('div', 'row', el('h2', '', `${w.label}, feels like ${Math.round(w.feelsLike)}${w.unit}`),
      el('span', 'temp', `${w.icon} ${Math.round(w.temperature)}${w.unit}`)),
    box('dl', 'stats', stat('Wind', `${w.windSpeed} km/h`), stat('Humidity', `${w.humidity}%`),
      stat('Rain', percent(w.rain)), stat('Sunrise', w.sunrise.slice(11)), stat('Sunset', w.sunset.slice(11))));
  $('#forecast').replaceChildren(...w.forecast.map((d, i) =>
    box('div', `card ${i === 0 ? 'active' : ''}`,
      el('h3', '', new Date(`${d.date}T12:00`).toLocaleDateString('en-GB', { weekday: 'short' })),
      el('div', 'temp', d.icon),
      el('p', '', `${Math.round(d.max)}° / ${Math.round(d.min)}°`),
      el('p', 'muted', d.label),
      el('span', 'badge teal', `${percent(d.rain)} rain`))));
}

function renderConversion() {
  const c = state.currencyData;
  const output = $('#convert-result');
  $('#currency-form button').disabled = state.loading.currency;
  if (state.loading.currency) output.textContent = 'Converting…';
  else if (state.errors.currency) output.replaceChildren(errorBox(state.errors.currency, 'retry-currency'));
  else if (c) output.textContent = `${c.amount} ${c.from} = ${c.result.toFixed(2)} ${c.to}` +
    (c.date ? ` (rate date ${c.date})` : '');
  else output.textContent = 'Enter an amount and select Convert.';
}

// Every budget number is recalculated from the activities, so it can never go stale
function renderBudget() {
  const trip = getActiveTrip();
  const activities = trip?.activities || [];
  const total = Number(trip?.budget || 0);
  const spent = sum(activities);
  const days = new Set(activities.map((a) => a.date)).size;
  const used = total ? Math.round((spent / total) * 100) : 0;
  const tile = (name, value) => box('div', '', el('span', '', name), el('strong', '', value));
  // reduce builds an object such as { Food: 500, Stay: 2000 }
  const byCategory = activities.reduce((acc, a) => ({ ...acc, [a.category]: (acc[a.category] || 0) + Number(a.cost) }), {});

  $('#budget-summary').replaceChildren(tile('Total', money(total)), tile('Spent', money(spent)),
    tile('Remaining', money(total - spent)), tile('Daily average', money(days ? spent / days : 0)),
    tile('Used', `${used}%`), ...Object.entries(byCategory).map(([name, cost]) => tile(name, money(cost))));
  $('#budget-bar').value = Math.min(used, 100);
  const over = spent > total;
  const status = $('#budget-status');
  status.textContent = !trip ? 'No trip' : over ? 'Over budget' : 'On track';
  status.className = `badge ${over ? 'amber' : 'teal'}`;

  const today = new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD
  const upcoming = activities.filter((a) => a.date >= today)
    .sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`)).slice(0, 3);
  $('#upcoming-list').replaceChildren(...(upcoming.length
    ? upcoming.map((a) => el('li', '', `${a.date} ${a.start} · ${a.title}`))
    : [el('li', 'muted', 'No upcoming activities')]));
}

function renderItinerary() {
  const all = getActiveTrip()?.activities || [];
  const dates = [...new Set(all.map((a) => a.date))].sort();
  $('#day-tabs').replaceChildren(...['all', ...dates].map((date) => {
    const tab = button(date === 'all' ? 'All days' : date, 'date', date);
    tab.classList.toggle('active', state.filters.date === date);
    return tab;
  }));

  const shown = getFilteredActivities();   // filtered and sorted in state.js
  const rows = [];
  [...new Set(shown.map((a) => a.date))].forEach((date) => {   // one group per date
    const day = shown.filter((a) => a.date === date);
    rows.push(el('li', '', `${date} · day total ${money(sum(day))}`));
    day.forEach((a) => rows.push(box('li', '',
      el('b', '', `${a.start}–${a.end}`),
      el('span', '', `${a.title} @ ${a.location} · ${a.category} · ${a.status} · ${money(a.cost)}${a.notes ? ` · ${a.notes}` : ''}`),
      box('span', 'actions', button('Edit', 'edit', a.id), button('Delete', 'delete', a.id, 'btn danger')))));
  });
  $('#activity-list').replaceChildren(...rows);
  $('#activities-empty').hidden = shown.length > 0;
}

function renderTrips() {
  $('#trip-list').replaceChildren(...state.savedTrips.map((t) =>
    box('article', `card ${t.id === state.activeTripId ? 'winner' : ''}`,
      el('h2', '', t.name), el('p', 'muted', `${t.city} · ${t.start} to ${t.end}`),
      el('p', '', `${money(sum(t.activities))} of ${money(t.budget)}`),
      box('div', 'tabs', button('Open', 'open', t.id), button('Rename', 'rename', t.id),
        button('Edit dates', 'dates', t.id), button('Duplicate', 'duplicate', t.id),
        button('Delete', 'delete', t.id, 'btn danger')))));
  $('#trips-empty').hidden = state.savedTrips.length > 0;
  const trip = getActiveTrip();
  $('#active-trip').replaceChildren(el('small', '', 'Active trip'), el('strong', '', trip?.name || 'None yet'),
    el('small', '', trip ? `${trip.start} to ${trip.end}` : ''));
}

function renderTripData() { renderTrips(); renderItinerary(); renderBudget(); }

// slot is 'a' or 'b'; each card has its own loading, error and result
function renderCompareCard(slot, { loading, error, data }) {
  const card = $(`#compare-${slot}`);
  if (loading) card.replaceChildren(el('div', 'skeleton'));
  else if (error) card.replaceChildren(errorBox(error, 'retry-compare', slot));
  else {
    const { place, weather: w, exchange } = data;
    card.replaceChildren(el('h2', '', `${place.name}, ${place.country}`),
      el('p', 'temp', `${w.icon} ${Math.round(w.temperature)}${w.unit}`),
      box('dl', 'stats', stat('Condition', w.label), stat('Rain', percent(w.rain)), stat('Humidity', `${w.humidity}%`),
        stat('Wind', `${w.windSpeed} km/h`), stat('Timezone', place.timezone),
        stat(`1000 ${state.settings.homeCurrency}`, exchange ? `${exchange.result.toFixed(2)} ${exchange.to}` : '—')));
  }
}
