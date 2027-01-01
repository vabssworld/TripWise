'use strict';
// Controller: listens for events, calls the API, updates state, then asks ui.js to redraw.

let searchTimer;          // debounce timer
let searchId = 0;         // ids let us ignore replies that arrive late
let weatherId = 0;
let searchResults = [];

const persist = () => { if (!saveToStorage()) toast('Could not save in this browser.', 'error'); };

/* ---------- Search (debounced) ---------- */
function handleTyping() {
  clearTimeout(searchTimer);             // restart the wait on every keystroke
  searchId += 1;                         // any request in flight is now out of date
  setLoading('search', false);
  renderLoader();
  if ($('#search-input').value.trim().length < 2) { $('#search-results').hidden = true; return; }
  searchTimer = setTimeout(runSearch, 400);
}

async function runSearch() {
  const id = ++searchId;
  setLoading('search', true); setError('search', null);
  renderSearch(); renderLoader();
  try {
    const results = await searchCities($('#search-input').value);   // pause until the API replies
    if (id !== searchId) return;
    searchResults = results;
  } catch (error) {
    if (id !== searchId) return;
    setError('search', error.message);
  }
  setLoading('search', false);
  renderSearch(searchResults); renderLoader();
}

/* ---------- Weather and currency ---------- */
async function loadWeather() {
  const id = ++weatherId;
  setLoading('weather', true); setError('weather', null);
  updateState({ weatherData: null });
  renderWeather(); renderLoader();
  try {
    const weather = await fetchWeather(state.selectedDestination, state.settings.tempUnit);
    if (id !== weatherId) return;
    updateState({ weatherData: weather });
  } catch (error) {
    if (id !== weatherId) return;
    setError('weather', error.message);
  }
  setLoading('weather', false);
  renderWeather(); renderLoader();
}

function setSelectValue(select, value) {
  if (!value) return;
  if (![...select.options].some((o) => o.value === value)) select.append(el('option', '', value));
  select.value = value;
}

// The converter needs two different currencies, so fall back if they would match
function setTargetCurrency(currency) {
  const from = $('#from-currency').value;
  const fallback = from === 'USD' ? 'INR' : 'USD';
  setSelectValue($('#to-currency'), currency && currency !== from ? currency : fallback);
}

function selectDestination(place) {
  updateState({ selectedDestination: place, currencyData: null });
  setError('currency', null);
  setTargetCurrency(place.currency);
  persist();
  renderDestination(); renderConversion();
  loadWeather();
}

async function handleConvert() {
  if (state.loading.currency) return;
  const raw = $('#amount').value.trim();
  const from = $('#from-currency').value;
  const to = $('#to-currency').value;
  let problem = '';
  if (!raw) problem = 'Enter an amount. Letters are not allowed.';
  else if (!Number.isFinite(Number(raw)) || Number(raw) <= 0) problem = 'Amount must be a number above zero.';
  else if (from === to) problem = 'Choose two different currencies.';
  updateState({ currencyData: null });
  setError('currency', null);
  if (problem) { renderConversion(); toast(problem, 'error'); return; }

  setLoading('currency', true);          // also disables the button
  renderConversion(); renderLoader();
  try {
    updateState({ currencyData: await convertCurrency(raw, from, to) });
  } catch (error) {
    setError('currency', error.message);
  }
  setLoading('currency', false);
  renderConversion(); renderLoader();
}

/* ---------- Compare ---------- */
// Each city has its own try/catch, so one failure never hides the other
async function loadCompare(slot) {
  const name = $(`#city-${slot}`).value.trim();
  renderCompareCard(slot, { loading: true });
  try {
    if (name.length < 2) throw new Error('Enter at least 2 characters.');
    const data = await fetchDestination(name, state.settings);
    renderCompareCard(slot, { data });
  } catch (error) {
    renderCompareCard(slot, { error: error.message });
  }
}

async function handleCompare() {
  const submit = $('#compare-form button');
  submit.disabled = true;
  $('#compare-empty').hidden = true;
  const cards = ['a', 'b'].map((slot) => {
    const card = el('article', 'card'); card.id = `compare-${slot}`; return card;
  });
  $('#compare-results').replaceChildren(...cards);
  setLoading('compare', true); renderLoader();
  await Promise.all([loadCompare('a'), loadCompare('b')]);   // both run at the same time
  setLoading('compare', false); renderLoader();
  submit.disabled = false;
}

/* ---------- Modals ---------- */
function openModal(id, item = {}) {
  const modal = $(`#${id}`);
  const form = modal.querySelector('form');
  form.reset();
  form.elements.id.value = '';                       // reset() keeps hidden values
  Object.entries(item).forEach(([key, value]) => {   // pre-fill when editing
    const field = form.elements.namedItem(key);
    if (field) field.value = value;
  });
  form.querySelector('h2').textContent = `${item.id ? 'Edit' : 'Add'} ${id === 'trip-modal' ? 'trip' : 'activity'}`;
  modal.hidden = false;
  form.querySelector('input:not([type="hidden"])').focus();
}
const closeModals = () => document.querySelectorAll('.modal').forEach((m) => { m.hidden = true; });
// Turns the form fields into a plain object, with spaces trimmed
const readForm = (form) => Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));

function submitActivity(form) {
  const a = readForm(form);
  if (!a.title || !a.location) return toast('Title and location are required.', 'error');
  if (!a.date || !a.start || !a.end) return toast('Date, start and end time are required.', 'error');
  if (a.end <= a.start) return toast('End time must be after start time.', 'error');
  const cost = Number(a.cost);
  if (a.cost === '' || !Number.isFinite(cost) || cost < 0) return toast('Cost must be 0 or more.', 'error');

  // Two time ranges overlap if each one starts before the other ends
  const clash = getActiveTrip().activities.find((b) =>
    b.id !== a.id && b.date === a.date && a.start < b.end && b.start < a.end);
  if (clash && !confirm(`This overlaps “${clash.title}” (${clash.start}–${clash.end}). Save anyway?`)) return;

  saveActivityToState({ ...a, cost });
  setFilters({ date: 'all', category: 'all' });
  $('#category-filter').value = 'all';
  persist(); closeModals(); renderTripData();
  toast(clash ? 'Saved with a time overlap.' : 'Activity saved.');
}

function submitTrip(form) {
  const t = readForm(form);
  if (!t.name || !t.city || !t.start || !t.end) return toast('Fill in every field.', 'error');
  if (t.end < t.start) return toast('End date cannot be before start date.', 'error');
  const budget = Number(t.budget);
  if (t.budget === '' || !Number.isFinite(budget) || budget < 0) return toast('Budget must be 0 or more.', 'error');
  saveTripToState({ ...t, budget });
  setFilters({ date: 'all' });
  persist(); closeModals(); renderTripData();
  toast('Trip saved.');
}

/* ---------- Trip and activity buttons ---------- */
async function openTrip(trip) {
  updateState({ activeTripId: trip.id });
  setFilters({ date: 'all' });
  persist(); renderTripData(); showView('dashboard');
  try {
    const [place] = await searchCities(trip.city);
    if (state.activeTripId !== trip.id) return;   // another trip was opened meanwhile
    if (place) selectDestination(place);
    else toast('No destination found for this trip.', 'error');
  } catch (error) {
    toast(error.message, 'error');
  }
}

function handleTripClick(action, id) {
  const trip = state.savedTrips.find((t) => t.id === id);
  if (!trip) return;
  if (action === 'open') return openTrip(trip);
  if (action === 'rename' || action === 'dates') {
    openModal('trip-modal', trip);
    $(`#trip-form [name="${action === 'dates' ? 'start' : 'name'}"]`).focus();
    return;
  }
  if (action === 'duplicate') {
    saveTripToState({ ...trip, id: '', name: `${trip.name} (copy)`,
      activities: trip.activities.map((a) => ({ ...a, id: createId() })) });
  }
  if (action === 'delete') {
    if (!confirm(`Delete “${trip.name}” and its activities?`)) return;
    deleteTripFromState(id);
  }
  setFilters({ date: 'all' });
  persist(); renderTripData();
}

function handleActivityClick(action, id) {
  const activity = getActiveTrip()?.activities.find((a) => a.id === id);
  if (!activity) return;
  if (action === 'edit') openModal('activity-modal', activity);
  if (action === 'delete' && confirm(`Delete “${activity.title}”?`)) {
    deleteActivityFromState(id);
    if (!getActiveTrip().activities.some((a) => a.date === state.filters.date)) setFilters({ date: 'all' });
    persist(); renderTripData();
  }
}

/* ---------- Event listeners (delegation) ---------- */
// One listener on a parent handles clicks from all its children, including ones created later
function onClick(selector, handler) {
  $(selector).addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (target) handler(target.dataset.action, target.dataset.id);
  });
}

function bindEvents() {
  $('.sidebar').addEventListener('click', (e) => {
    const item = e.target.closest('[data-view]');
    if (item) showView(item.dataset.view);
  });
  $('.logo').addEventListener('click', (e) => { e.preventDefault(); showView('dashboard'); });

  $('#search-input').addEventListener('input', handleTyping);
  $('#search-results').addEventListener('click', (e) => {
    if (e.target.closest('[data-action="retry-search"]')) return runSearch();
    const item = e.target.closest('[data-index]');
    if (!item) return;
    $('#search-results').hidden = true;
    $('#search-input').value = '';
    showView('dashboard');
    selectDestination(searchResults[item.dataset.index]);
  });
  // Close the dropdown on outside clicks. composedPath still works if the button was redrawn.
  document.addEventListener('click', (e) => {
    if (!e.composedPath().includes($('.search'))) $('#search-results').hidden = true;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeModals(); $('#search-results').hidden = true; }
  });

  $('#refresh-btn').addEventListener('click', loadWeather);
  $('#theme-toggle').addEventListener('click', () => {
    updateState({ theme: state.theme === 'light' ? 'dark' : 'light' });
    renderTheme(); persist();
  });

  onClick('main', (action, id) => {
    if (action === 'retry') loadWeather();
    if (action === 'retry-currency') handleConvert();
    if (action === 'retry-compare') loadCompare(id);
    if (action === 'date') { setFilters({ date: id }); renderItinerary(); }
    if (action === 'clear-data' && confirm('Delete all saved data?')) { clearStorage(); location.reload(); }
  });
  onClick('#trip-list', handleTripClick);
  onClick('#activity-list', handleActivityClick);

  document.querySelectorAll('[data-modal]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.modal === 'activity-modal' && !getActiveTrip()) {
      return toast('Save a trip first, then add activities.', 'error');
    }
    openModal(b.dataset.modal);
  }));
  document.querySelectorAll('.modal').forEach((modal) => modal.addEventListener('click', (e) => {
    if (e.target === modal || e.target.closest('[data-action="close-modal"]')) closeModals();
  }));

  // preventDefault stops the page from reloading when a form is submitted
  const onSubmit = (selector, handler) => $(selector).addEventListener('submit', (e) => {
    e.preventDefault(); handler(e.target);
  });
  onSubmit('#activity-form', submitActivity);
  onSubmit('#trip-form', submitTrip);
  onSubmit('#currency-form', handleConvert);
  onSubmit('#compare-form', handleCompare);
  onSubmit('#settings-form', () => {
    updateState({ settings: { homeCurrency: $('#home-currency').value, tempUnit: $('#temp-unit').value } });
    persist(); renderTripData(); loadWeather(); toast('Settings saved.');
  });
  $('#category-filter').addEventListener('change', (e) => {
    setFilters({ category: e.target.value }); renderItinerary();
  });
}

/* ---------- Start ---------- */
function tick() { renderClock(); setTimeout(tick, 1000); }

function init() {
  loadFromStorage();
  // These forms show their own messages, so turn off the browser's pop-up validation
  document.querySelectorAll('form').forEach((f) => { f.noValidate = true; });
  setSelectValue($('#home-currency'), state.settings.homeCurrency);
  setSelectValue($('#temp-unit'), state.settings.tempUnit);
  setSelectValue($('#from-currency'), state.settings.homeCurrency);
  setTargetCurrency(state.selectedDestination.currency);
  bindEvents();
  renderTheme(); renderDestination(); renderTripData(); renderConversion();
  tick();
  loadWeather();
}
init();
