import { t } from './i18n.js';

const CATALONIA_CENTER = [41.72, 1.82];
const CATALONIA_ZOOM = 8;

const PIN_COLORS = {
  alta: '#dc2626',
  moderada: '#d97706',
  baixa: '#16a34a',
  sense_oferta: '#64748b'
};

function medianOf(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function computeFocusBounds(coords) {
  if (coords.length < 4) return coords;
  const medLat = medianOf(coords.map((pt) => pt[0]));
  const medLon = medianOf(coords.map((pt) => pt[1]));
  const distances = coords.map((pt) => Math.hypot(pt[0] - medLat, pt[1] - medLon));
  const mad = medianOf(distances);
  const threshold = Math.max(0.08, mad * 5);
  const inliers = coords.filter((pt, idx) => distances[idx] <= threshold);
  return inliers.length >= 2 ? inliers : coords;
}

function buildPopupElement(item, lang, onSelectDetail) {
  const { centre, summary } = item;
  const box = document.createElement('div');
  box.className = 'popup-box';

  const title = document.createElement('div');
  title.className = 'popup-title';
  title.textContent = centre.denominacioCompleta;
  box.appendChild(title);

  const territory = document.createElement('div');
  territory.className = 'popup-meta';
  const parts = [centre.nomMunicipi, centre.nomDistricte].filter(Boolean);
  territory.textContent = `${centre.codiCentre} · ${parts.join(' · ')}`;
  box.appendChild(territory);

  const metrics = document.createElement('div');
  metrics.className = 'popup-meta';
  const assignedText = t(lang, 'assignedInline', {
    total: summary.assignacionsTotal,
    first: summary.assignacions1aOpcio
  });
  metrics.textContent = `${t(lang, 'offeredPreLabel')}: ${summary.placesOfertades} · ${assignedText} · ${t(lang, 'freeSeatsLabel')}: ${summary.placesVacantsEstimades}`;
  box.appendChild(metrics);

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'popup-btn';
  button.textContent = t(lang, 'viewDetailBtn');
  button.addEventListener('click', () => onSelectDetail(centre.codiCentre, button));
  box.appendChild(button);

  return box;
}

export function createMapController(containerId) {
  const container = document.getElementById(containerId);
  const L = window.L;
  if (!container || !L) {
    return {
      setLiveTiles: () => {},
      renderMarkers: () => ({ mapped: 0 }),
      focusCentre: () => {},
      invalidateSize: () => {}
    };
  }

  const map = L.map(containerId, {
    center: CATALONIA_CENTER,
    zoom: CATALONIA_ZOOM,
    zoomControl: true,
    scrollWheelZoom: true
  });

  const markersLayer = L.layerGroup().addTo(map);
  const markerIndex = new Map();
  let tileLayer = null;

  function setLiveTiles(isLive) {
    if (isLive) {
      container.classList.remove('map-offline-grid');
      if (!tileLayer) {
        tileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap contributors'
        }).addTo(map);
      }
      return;
    }

    if (tileLayer) {
      map.removeLayer(tileLayer);
      tileLayer = null;
    }
    container.classList.add('map-offline-grid');
  }

  function renderMarkers(items, lang, onSelectDetail) {
    markersLayer.clearLayers();
    markerIndex.clear();
    const bounds = [];

    for (const item of items) {
      const { centre, summary } = item;
      if (typeof centre.lat !== 'number' || typeof centre.lon !== 'number') continue;

      const color = PIN_COLORS[summary.demandaNivell] || PIN_COLORS.sense_oferta;
      const marker = L.circleMarker([centre.lat, centre.lon], {
        radius: 8,
        weight: 2,
        color: '#ffffff',
        fillColor: color,
        fillOpacity: 0.92
      });

      marker.bindPopup(() => buildPopupElement(item, lang, onSelectDetail));
      marker.addTo(markersLayer);
      markerIndex.set(centre.codiCentre, marker);
      bounds.push([centre.lat, centre.lon]);
    }

    if (bounds.length > 0) {
      map.fitBounds(computeFocusBounds(bounds), { maxZoom: 14, padding: [28, 28] });
    } else {
      map.setView(CATALONIA_CENTER, CATALONIA_ZOOM);
    }

    return { mapped: bounds.length };
  }

  function focusCentre(codiCentre) {
    const marker = markerIndex.get(codiCentre);
    if (!marker) return;
    const latLng = marker.getLatLng();
    map.setView(latLng, Math.max(map.getZoom(), 14), { animate: true });
    marker.openPopup();
    container.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function invalidateSize() {
    map.invalidateSize();
  }

  return { setLiveTiles, renderMarkers, focusCentre, invalidateSize };
}
