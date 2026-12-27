'use strict';

const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast';
const CURRENCY_URL = 'https://api.frankfurter.dev/v1/latest';

// Open-Meteo does not return a currency, so map common country codes
const EURO = 'AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK'.split(' ');
const CURRENCIES = {
  IN: 'INR', US: 'USD', GB: 'GBP', JP: 'JPY', CH: 'CHF', AU: 'AUD', CA: 'CAD', CN: 'CNY',
  SG: 'SGD', TH: 'THB', NZ: 'NZD', ID: 'IDR', MY: 'MYR', KR: 'KRW', HK: 'HKD', ZA: 'ZAR',
  BR: 'BRL', MX: 'MXN', TR: 'TRY', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK',
  HU: 'HUF', RO: 'RON', IS: 'ISK', IL: 'ILS', PH: 'PHP'
};
const getCurrency = (code) => (EURO.includes(code) ? 'EUR' : CURRENCIES[code] || null);

// [codes, label, emoji]
const WEATHER_CODES = [
  [[0], 'Clear sky', '☀️'], [[1], 'Mainly clear', '🌤️'], [[2], 'Partly cloudy', '⛅'],
  [[3], 'Overcast', '☁️'], [[45, 48], 'Fog', '🌫️'], [[51, 53, 55], 'Drizzle', '🌦️'],
  [[56, 57], 'Freezing drizzle', '🌧️'], [[61, 63, 65], 'Rain', '🌧️'],
  [[66, 67], 'Freezing rain', '🌧️'], [[71, 73, 75, 77], 'Snow', '❄️'],
  [[80, 81, 82], 'Rain showers', '🌦️'], [[85, 86], 'Snow showers', '🌨️'],
  [[95, 96, 99], 'Thunderstorm', '⛈️']
];

function describeWeather(code) {
  const match = WEATHER_CODES.find(([codes]) => codes.includes(code));
  return match ? { label: match[1], icon: match[2] } : { label: 'Unknown', icon: '❔' };
}

async function fetchJSON(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    return await response.json();
  } catch (error) {
    // fetch throws TypeError when the network is unreachable
    if (error instanceof TypeError) throw new Error('Network error. Check your connection.');
    throw error;
  }
}

async function searchCities(query) {
  const name = query.trim();
  if (name.length < 2) return [];
  const data = await fetchJSON(`${GEO_URL}?name=${encodeURIComponent(name)}&count=5&language=en&format=json`);
  return (data.results || []).map((r) => ({
    id: r.id, name: r.name, region: r.admin1 || '', country: r.country || '',
    countryCode: r.country_code || '', latitude: r.latitude, longitude: r.longitude,
    timezone: r.timezone, population: r.population || null, currency: getCurrency(r.country_code)
  }));
}

async function fetchWeather({ latitude, longitude }, unit = 'celsius') {
  const url = `${WEATHER_URL}?latitude=${latitude}&longitude=${longitude}` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset' +
    `&temperature_unit=${unit}&forecast_days=7&timezone=auto`;
  const { current, daily } = await fetchJSON(url);
  if (!current || !daily) throw new Error('Weather data is incomplete.');

  const forecast = daily.time.map((date, i) => ({
    date,
    max: daily.temperature_2m_max[i],
    min: daily.temperature_2m_min[i],
    rain: daily.precipitation_probability_max[i],   // may be null
    sunrise: daily.sunrise[i],
    sunset: daily.sunset[i],
    ...describeWeather(daily.weather_code[i])
  }));

  return {
    temperature: current.temperature_2m,
    feelsLike: current.apparent_temperature,
    humidity: current.relative_humidity_2m,
    windSpeed: current.wind_speed_10m,               // km/h
    rain: forecast[0].rain,                          // today's maximum chance
    sunrise: forecast[0].sunrise,
    sunset: forecast[0].sunset,
    unit: unit === 'fahrenheit' ? '°F' : '°C',
    ...describeWeather(current.weather_code),
    forecast
  };
}

async function convertCurrency(amount, from, to) {
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) throw new Error('Enter an amount above zero.');
  // Frankfurter rejects converting a currency to itself
  if (from === to) return { amount: value, from, to, result: value, rate: 1, date: null };

  const data = await fetchJSON(`${CURRENCY_URL}?amount=${value}&from=${from}&to=${to}`);
  const result = data.rates?.[to];
  if (result === undefined) throw new Error(`No exchange rate for ${from} to ${to}.`);
  return { amount: value, from, to, result, rate: result / value, date: data.date };
}

async function fetchDestination(cityName, { homeCurrency, tempUnit }) {
  const [place] = await searchCities(cityName);
  if (!place) throw new Error(`No city found for “${cityName}”.`);
  const [weather, exchange] = await Promise.all([
    fetchWeather(place, tempUnit),
    // A missing rate should not hide the weather. Convert 1000 to keep precision.
    place.currency
      ? convertCurrency(1000, homeCurrency, place.currency).catch(() => null)
      : null
  ]);
  return { place, weather, exchange };
}

const compareDestinations = (cityA, cityB, settings) =>
  Promise.all([fetchDestination(cityA, settings), fetchDestination(cityB, settings)]);
