# TripWise — Smart Travel Planner

A travel planning dashboard built with plain HTML5, CSS3 and vanilla JavaScript (ES6+). It has no frameworks, libraries or build step.

**Live demo:** https://vabssworld.github.io/TripWise/

## Problem statement

Planning a trip usually means switching between a weather site, a currency converter, a notes app and a budget spreadsheet. TripWise brings destination details, forecasts, exchange rates, an itinerary and a budget into one page, and keeps your plans in the browser without an account.

## Features

### Mandatory features
- Destination search with a results dropdown
- Current weather: temperature, feels-like, humidity, wind, rain chance, sunrise and sunset
- 7-day forecast and the destination's local time
- Currency converter
- Saved trips: create, open, rename, edit, duplicate and delete
- Itinerary: add, edit and delete activities, grouped by date and filtered by date or category
- Budget: total, spent, remaining, daily average, percentage used and cost by category
- Light and dark mode, and a temperature unit and home currency setting
- Responsive layout with loading, empty and error states

### Advanced features
1. **Debounced search** that ignores out-of-date responses
2. **Overlap detection** that warns before saving clashing activities
3. **Side-by-side comparison** that fetches two cities in parallel, each with its own error state
4. **Self-repairing storage** that resets corrupted saved values instead of crashing

## APIs

| API | Used for | Credit |
|---|---|---|
| [Open-Meteo Geocoding](https://open-meteo.com/en/docs/geocoding-api) | City search | Location data from [GeoNames](https://www.geonames.org) |
| [Open-Meteo Forecast](https://open-meteo.com/en/docs) | Weather | Weather data by [Open-Meteo.com](https://open-meteo.com), CC BY 4.0 |
| [Frankfurter](https://frankfurter.dev) | Exchange rates | Daily reference rates, not live market rates |

No API keys are needed. Open-Meteo's free service is for non-commercial use.

## Run locally

1. Clone or download this repository.
2. Open the folder in VS Code.
3. Right-click `index.html` and choose **Open with Live Server**, or double-click the file.

An internet connection is needed for search, weather and exchange rates.

## Project structure

```
index.html       Page structure, views and modals
css/style.css    Theme variables, layout and responsive rules
js/state.js      Central state object and update helpers
js/storage.js    localStorage load, save and validation
js/api.js        fetch calls and weather code mapping
js/ui.js         Rendering functions
js/app.js        Event listeners, validation and startup
```

Scripts load in this order: state, storage, api, ui, app. Each one uses names defined earlier.

## Technical notes

### 1. DOM manipulation and event delegation
- Elements are found with `querySelector` and built with `createElement`, through the small `el()` and `box()` helpers in `ui.js`.
- Text is inserted with `textContent`, so user input and API data are never run as HTML.
- Lists are redrawn from state with `replaceChildren`. `classList` and `hidden` switch views and highlights.
- Event delegation puts one listener on a parent. It reads `event.target.closest('[data-action]')`, then uses `dataset` to decide what to do. This also works for buttons created after the page loads.
- Delegated parents include the sidebar, search results, trip list, activity list and main area (retry buttons). There are no inline handlers.

### 2. Asynchronous JavaScript
- **`async/await`:** `fetchJSON` awaits `fetch`, checks `response.ok` and turns network failures into readable messages. Callers use `try/catch`.
- **`Promise.all`:** the comparison loads both cities at once. Inside each city, weather and exchange rate are also fetched together. A failed rate shows a dash instead of hiding the weather.
- **Debouncing:** each keystroke calls `clearTimeout`, then starts a new 400 ms `setTimeout`. The API is called only after typing pauses, with at least 2 characters.
- **Late responses:** search and weather requests carry an id. A reply with an old id is ignored.

### 3. localStorage and corruption handling

| Key | Contents |
|---|---|
| `tripwise.trips` | Trips and their activities |
| `tripwise.activeTripId` | Last selected trip |
| `tripwise.destination` | Last selected destination |
| `tripwise.favourites` | Reserved for favourite destinations |
| `tripwise.theme` | `light` or `dark` |
| `tripwise.settings` | Home currency and temperature unit |

`readItem` wraps `JSON.parse` in `try/catch` and checks the value's basic shape. A bad value is removed and replaced with a default. Trips missing an id or name are skipped. Writes are also wrapped, and a failed save shows a message.

To test it, run `localStorage.setItem('tripwise.trips', '{bad')` in the console and reload.

### 4. Validation and interface states

| Input | Rules |
|---|---|
| Search | At least 2 characters |
| Converter | Amount is a number above 0; the two currencies differ; button disabled while loading |
| Activity | Title, location, date, start and end required; end after start; cost 0 or more |
| Trip | All fields required; end date not before start; budget 0 or more |

- **Loading:** a header progress bar, plus skeletons or status text in the affected area.
- **Empty:** messages for no search results, trips, activities or comparison.
- **Error:** search, weather, conversion and comparison show a message with a Retry button.

## Responsive behaviour
- **Above 900px:** sidebar with two-column dashboard panels.
- **900px and below:** the top panels stack, and some header labels are hidden.
- **700px and below:** the sidebar becomes a bottom navigation bar.
- The forecast scrolls sideways on narrow screens, and animations respect reduced-motion settings.

## Screenshots

_Add images to a `screenshots/` folder, then remove the comment markers._

<!--
![Dashboard](screenshots/dashboard.png)
![Itinerary](screenshots/itinerary.png)
![Compare](screenshots/compare.png)
![Mobile view](screenshots/mobile.png)
-->

## Known limitations
- Data stays in one browser and is not synced or backed up.
- Changing the home currency relabels budgets and costs without converting them.
- City currencies come from a partial country list, and Frankfurter does not cover every currency.
- Comparing or opening a trip uses the first search match for the city name.
- Activities cannot run past midnight and are not restricted to the trip's dates.
- Modals do not trap keyboard focus, and search results cannot be chosen with arrow keys.
- There is no offline support.

## Future improvements
- Favourite destination buttons
- Currency conversion for budgets
- Export and import of trips as JSON
- Better keyboard accessibility
