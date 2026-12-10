import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import GISMap, { FeatureDetailsPanel } from './GISMap';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

jest.mock('react-leaflet', () => {
  const React = require('react');
  return {
    MapContainer: ({ children, lang }) => <div data-testid="map-container" lang={lang}>{children}</div>,
    useMapEvents: (handlers) => {
      global.mockLeafletDrawEvents = handlers;
      return global.mockLeafletMap;
    },
    Marker: ({ children, position, icon, title, alt }) => (
      <div data-testid="map-marker" data-position={JSON.stringify(position)} data-icon-class={icon?.options?.className} data-alt={alt} title={title}>{children}</div>
    ),
    Polygon: ({ children, pathOptions, positions, eventHandlers }) => (
      <div data-testid="map-polygon" data-color={pathOptions.color} data-positions={JSON.stringify(positions)} onClick={eventHandlers?.click}>{children}</div>
    ),
    Popup: ({ children }) => <div>{children}</div>,
    TileLayer: ({ url, attribution, pane, zIndex, opacity, eventHandlers }) => {
      global.mockLeafletTileErrors[url] = eventHandlers?.tileerror;
      return (
        <div
          data-testid="tile-layer"
          data-url={url}
          data-attribution={attribution}
          data-pane={pane}
          data-z-index={zIndex}
          data-opacity={opacity}
        />
      );
    },
    useMap: () => global.mockLeafletMap,
  };
});

jest.mock('../context/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('../services/api', () => ({
  api: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

const featureTypes = ['Forest', 'Wildlife', 'Inspection', 'Other'];
const selectableLayers = [
  { label: 'Forest Boundaries', featureName: 'Forest map feature' },
  { label: 'Wildlife Sightings', featureName: 'Wildlife map feature' },
  { label: 'Forest Inspections', featureName: 'Inspection map feature' },
  { label: 'Other GIS Features', featureName: 'Other map feature' },
];
const mapFeatures = featureTypes.map((type, index) => ({
  id: `${type.toLowerCase()}-map`,
  name: `${type} map feature`,
  type,
  geometry: { type: 'Point', coordinates: [78 + index, 20 + index] },
  properties: type === 'Wildlife'
    ? { reportType: 'Sighting', speciesName: 'Test species' }
    : type === 'Inspection'
      ? { status: 'Scheduled', incidentType: 'None' }
      : {},
}));

const storedMapFeatures = [
  {
    id: 'other-araku',
    name: 'Araku demo point',
    type: 'Other',
    geometry: { type: 'Point', coordinates: [83.0, 18.3] },
    properties: {},
  },
  {
    id: 'other-chintapalli',
    name: 'Chintapalli Demo Point',
    type: 'Other',
    geometry: { type: 'Point', coordinates: ['82.35', '17.82'] },
    properties: {},
  },
  {
    id: 'wildlife-demo',
    name: 'Demo Wildlife GIS Point',
    type: 'Wildlife',
    geometry: { type: 'Point', coordinates: [82.5, 17.9] },
    properties: {},
  },
];

const chintapalliTownCenter = {
  id: 'other-6b14fe278ad04be65d6c3389',
  name: 'Chintapalli Town Center',
  type: 'Other',
  geometry: { type: 'Point', coordinates: [82.3518, 17.8707] },
  properties: { source: 'other' },
  sourceRecord: { kind: 'GISFeature', id: '6b14fe278ad04be65d6c3389', name: 'Chintapalli Town Center' },
};
const originalGeolocation = navigator.geolocation;

function NavigationProbe() {
  const location = useLocation();
  return <output data-testid="current-location">{location.pathname}{location.search}</output>;
}

beforeEach(() => {
  global.mockFullscreenContainer = {
    requestFullscreen: jest.fn().mockResolvedValue(undefined),
  };
  global.mockLeafletMap = {
    setView: jest.fn(),
    fitBounds: jest.fn(),
    getCenter: () => ({ lat: 17.87, lng: 82.35 }),
    getZoom: () => 5,
    zoomIn: jest.fn(),
    zoomOut: jest.fn(),
    invalidateSize: jest.fn(),
    getContainer: () => ({
      closest: jest.fn(() => global.mockFullscreenContainer),
      requestFullscreen: jest.fn().mockResolvedValue(undefined),
    }),
  };
  global.mockLeafletTileErrors = {};
  global.mockLeafletDrawEvents = {};
  window.localStorage.removeItem('ecotrack.gis.publicTileProviders');
  useAuth.mockReturnValue({ user: { role: 'Admin' } });
  api.get.mockImplementation((path) => {
    if (path.startsWith('/gis/layers?')) return Promise.resolve({ items: mapFeatures, total: mapFeatures.length });
    if (path.startsWith('/gis/features?')) {
      return Promise.resolve({
        items: [{ _id: 'stored-feature', name: 'Stored record', type: 'Other', geometry: { type: 'Point' } }],
        page: 1,
        pageSize: 20,
        total: 1,
        totalPages: 1,
      });
    }
    return Promise.reject(new Error(`Unexpected API request: ${path}`));
  });
});

function renderStoredMapFeatures() {
  api.get.mockImplementation((path) => {
    if (path.startsWith('/gis/layers?')) {
      return Promise.resolve({ items: storedMapFeatures, total: storedMapFeatures.length });
    }
    if (path.startsWith('/gis/features?')) {
      return Promise.resolve({
        items: storedMapFeatures.map((feature) => ({ ...feature, _id: feature.id })),
        page: 1,
        pageSize: 20,
        total: storedMapFeatures.length,
        totalPages: 1,
      });
    }
    return Promise.reject(new Error(`Unexpected API request: ${path}`));
  });
  renderGISMap();
}

function renderMapWithFeatures(features) {
  api.get.mockImplementation((path) => {
    if (path.startsWith('/gis/layers?')) return Promise.resolve({ items: features, total: features.length });
    if (path.startsWith('/gis/features?')) return Promise.resolve({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
    return Promise.reject(new Error(`Unexpected API request: ${path}`));
  });
  renderGISMap();
}

function renderGISMap() {
  return render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <GISMap />
      <NavigationProbe />
    </MemoryRouter>
  );
}

function drawPolygonOnMap(points) {
  fireEvent.click(screen.getByRole('button', { name: /Draw .*polygon on map/ }));
  points.forEach(([longitude, latitude]) => {
    act(() => global.mockLeafletDrawEvents.click({ latlng: { lng: longitude, lat: latitude } }));
  });
  fireEvent.click(screen.getByRole('button', { name: 'Finish polygon' }));
}

afterEach(() => {
  jest.clearAllMocks();
  if (originalGeolocation) {
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: originalGeolocation });
  } else {
    delete navigator.geolocation;
  }
});

test('renders the English GIS map without state or language selection controls', async () => {
  renderGISMap();
  await screen.findByText('Stored record');

  const mapContainer = screen.getByTestId('map-container');
  expect(within(mapContainer).queryByRole('combobox')).not.toBeInTheDocument();
  expect(screen.queryByText(/Indian state or Union Territory|Interface language|State boundary filtering is paused/i)).not.toBeInTheDocument();
  expect(screen.queryByTestId('gis-map-overlay')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'GIS Map Integration' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Search map' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument();
  expect(screen.getByLabelText('Center latitude')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Layers' })).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: 'Forest Boundaries' })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Base map' })).toHaveValue('osm');
  expect(screen.getByRole('option', { name: 'Satellite' })).toBeEnabled();
  expect(screen.getByText(/OpenStreetMap is the default fallback/)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Add GIS feature' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Stored GIS features' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'Name' })).toBeInTheDocument();
  expect(screen.getByRole('columnheader', { name: 'Geometry' })).toBeInTheDocument();
  expect(screen.getAllByTestId('map-marker')).toHaveLength(4);
  expect(screen.getByTestId('tile-layer')).toHaveAttribute('data-url', 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png');
  expect(api.get).toHaveBeenCalledWith('/gis/layers?radiusKm=50');
  expect(screen.getByText('Stored record')).toBeInTheDocument();
});

test('map controls retain OpenStreetMap fallback and the layer panel can collapse', async () => {
  renderGISMap();
  await screen.findByText('Stored record');

  const baseMap = screen.getByRole('combobox', { name: 'Base map' });
  expect(baseMap).toHaveValue('osm');
  expect(screen.getByRole('option', { name: 'Terrain' })).toBeEnabled();
  fireEvent.change(baseMap, { target: { value: 'osm' } });
  expect(screen.getByTestId('tile-layer')).toHaveAttribute('data-attribution', '&copy; OpenStreetMap contributors');

  await waitFor(() => expect(screen.getByRole('button', { name: 'Zoom in' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
  expect(global.mockLeafletMap.zoomIn).toHaveBeenCalledTimes(1);
  expect(global.mockLeafletMap.zoomOut).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'Hide layers' }));
  expect(screen.queryByRole('heading', { name: 'Forest condition' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Show layers' }));
  expect(screen.getByRole('heading', { name: 'Forest condition' })).toBeInTheDocument();
});

test('fullscreen mode keeps an exit control inside the fullscreen map panel', async () => {
  const fullscreenElementDescriptor = Object.getOwnPropertyDescriptor(document, 'fullscreenElement');
  const exitFullscreenDescriptor = Object.getOwnPropertyDescriptor(document, 'exitFullscreen');
  const exitFullscreen = jest.fn().mockResolvedValue(undefined);
  try {
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exitFullscreen });
    renderGISMap();
    await screen.findByText('Stored record');

    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      value: global.mockFullscreenContainer,
    });
    fireEvent(document, new Event('fullscreenchange'));

    const mapPanel = screen.getByTestId('map-container').parentElement;
    const exitButton = await within(mapPanel).findByRole('button', { name: 'Exit fullscreen' });
    fireEvent.click(exitButton);
    expect(exitFullscreen).toHaveBeenCalledTimes(1);
  } finally {
    if (fullscreenElementDescriptor) {
      Object.defineProperty(document, 'fullscreenElement', fullscreenElementDescriptor);
    } else {
      delete document.fullscreenElement;
    }
    if (exitFullscreenDescriptor) {
      Object.defineProperty(document, 'exitFullscreen', exitFullscreenDescriptor);
    } else {
      delete document.exitFullscreen;
    }
  }
});

test('tile errors show a recoverable message while preserving the OpenStreetMap base layer', async () => {
  renderGISMap();
  await screen.findByText('Stored record');

  const baseMap = screen.getByRole('combobox', { name: 'Base map' });
  fireEvent.change(baseMap, { target: { value: 'satellite' } });
  const satelliteUrl = 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  act(() => global.mockLeafletTileErrors[satelliteUrl]());

  expect(await screen.findByRole('alert')).toHaveTextContent('Some tiles from Esri World Imagery failed to load');
  expect(baseMap).toHaveValue('satellite');
  expect(screen.getByTestId('tile-layer')).toHaveAttribute('data-url', satelliteUrl);
  expect(screen.getByRole('button', { name: 'Switch to OpenStreetMap' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Switch to OpenStreetMap' }));
  expect(baseMap).toHaveValue('osm');
  expect(screen.getByTestId('tile-layer')).toHaveAttribute('data-url', 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png');
});

test('all basemaps switch without remounting the map or losing GIS overlays and selection', async () => {
  const forest = {
    id: 'forest-selection',
    name: 'Selected reserve',
    type: 'Forest',
    geometry: { type: 'Polygon', coordinates: [[[82, 17], [82.2, 17], [82.2, 17.2], [82, 17]]] },
    properties: { status: 'Healthy' },
  };
  const wildlife = {
    id: 'wildlife-selection',
    name: 'Tiger sighting',
    type: 'Wildlife',
    geometry: { type: 'Point', coordinates: [82.1, 17.1] },
    properties: { reportType: 'Sighting', speciesName: 'Tiger' },
  };
  renderMapWithFeatures([forest, wildlife]);
  await screen.findByTestId('map-polygon');
  fireEvent.click(screen.getByTestId('map-polygon'));
  expect(screen.getByRole('region', { name: 'Feature details' })).toHaveTextContent('Selected reserve');

  const mapContainer = screen.getByTestId('map-container');
  const viewOperations = global.mockLeafletMap.setView.mock.calls.length + global.mockLeafletMap.fitBounds.mock.calls.length;
  const layers = [
    {
      id: 'satellite',
      urls: ['https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      attribution: 'Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community',
    },
    {
      id: 'terrain',
      urls: ['https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png'],
      attribution: 'Map data: © OpenStreetMap contributors, SRTM | Map style: © OpenTopoMap (CC-BY-SA)',
    },
    {
      id: 'hybrid',
      urls: [
        'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Reference_Overlay/MapServer/tile/{z}/{y}/{x}',
      ],
      attribution: null,
    },
    {
      id: 'osm',
      urls: ['https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'],
      attribution: '&copy; OpenStreetMap contributors',
    },
    {
      id: 'hybrid',
      urls: [
        'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Reference_Overlay/MapServer/tile/{z}/{y}/{x}',
      ],
      attribution: null,
    },
  ];

  for (const layer of layers) {
    fireEvent.change(screen.getByRole('combobox', { name: 'Base map' }), { target: { value: layer.id } });
    expect(screen.getByTestId('map-container')).toBe(mapContainer);
    expect(screen.getAllByTestId('tile-layer')).toHaveLength(layer.urls.length);
    expect(screen.getAllByTestId('tile-layer').map((tile) => tile.getAttribute('data-url'))).toEqual(layer.urls);
    expect(screen.getAllByTestId('map-marker')).toHaveLength(1);
    expect(screen.getByTestId('map-polygon')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Feature details' })).toHaveTextContent('Selected reserve');
    expect(global.mockLeafletMap.getCenter()).toEqual({ lat: 17.87, lng: 82.35 });
    expect(global.mockLeafletMap.getZoom()).toBe(5);
    expect(global.mockLeafletMap.setView.mock.calls.length + global.mockLeafletMap.fitBounds.mock.calls.length).toBe(viewOperations);
    if (layer.attribution) {
      expect(screen.getByTestId('tile-layer')).toHaveAttribute('data-attribution', layer.attribution);
    } else {
      expect(screen.getAllByTestId('tile-layer').every((tile) => tile.getAttribute('data-attribution'))).toBe(true);
    }
  }
});

test('administrator can save a valid provider configuration and apply it immediately', async () => {
  renderGISMap();
  await screen.findByText('Stored record');
  fireEvent.click(screen.getByRole('button', { name: 'Configure providers' }));
  fireEvent.change(screen.getByLabelText('Tile URL'), {
    target: { value: 'https://tiles.example.org/{z}/{x}/{y}.png' },
  });
  fireEvent.change(screen.getByLabelText('Attribution'), { target: { value: 'Example public map provider' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save and use provider' }));

  expect(screen.getByRole('combobox', { name: 'Base map' })).toHaveValue('satellite');
  expect(screen.getByTestId('tile-layer')).toHaveAttribute('data-url', 'https://tiles.example.org/{z}/{x}/{y}.png');
  expect(screen.getByTestId('tile-layer')).toHaveAttribute('data-attribution', 'Example public map provider');
  expect(screen.getByText('Provider settings saved in this browser and applied immediately.', { selector: 'p' })).toBeInTheDocument();
  expect(JSON.parse(window.localStorage.getItem('ecotrack.gis.publicTileProviders')).satellite.url)
    .toBe('https://tiles.example.org/{z}/{x}/{y}.png');
});

test('provider configuration rejects missing URLs and query-string API keys', async () => {
  renderGISMap();
  await screen.findByText('Stored record');
  fireEvent.click(screen.getByRole('button', { name: 'Configure providers' }));

  fireEvent.change(screen.getByLabelText('Tile URL'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save and use provider' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Enter an HTTPS tile URL');
  expect(screen.getByRole('combobox', { name: 'Base map' })).toHaveValue('osm');
  expect(window.localStorage.getItem('ecotrack.gis.publicTileProviders')).toBeNull();

  fireEvent.change(screen.getByLabelText('Tile URL'), {
    target: { value: 'https://tiles.example.org/{z}/{x}/{y}.png?key=private' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save and use provider' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Query parameters and API keys are not supported');
  expect(screen.getByRole('combobox', { name: 'Base map' })).toHaveValue('osm');
});

test('GIS feature filters filter authorized records by forest status, class, species, and incident', async () => {
  const features = [
    {
      id: 'forest-critical',
      name: 'North reserve boundary',
      type: 'Forest',
      geometry: { type: 'Polygon', coordinates: [[[82, 17], [83, 17], [83, 18], [82, 17]]] },
      properties: { status: 'Critical', forestClass: 'Reserved' },
      sourceRecord: { kind: 'ForestRecord', status: 'Critical', forestClass: 'Reserved' },
    },
    {
      id: 'wildlife-tiger',
      name: 'Tiger sighting',
      type: 'Wildlife',
      geometry: { type: 'Point', coordinates: [82.1, 17.1] },
      properties: { reportType: 'Sighting', speciesName: 'Tiger' },
    },
    {
      id: 'wildlife-conflict',
      name: 'Elephant conflict',
      type: 'Wildlife',
      geometry: { type: 'Point', coordinates: [82.2, 17.2] },
      properties: { reportType: 'Conflict', speciesName: 'Elephant' },
    },
    {
      id: 'inspection-fire',
      name: 'Fire inspection',
      type: 'Inspection',
      geometry: { type: 'Point', coordinates: [82.3, 17.3] },
      properties: { status: 'Completed', incidentType: 'Fire' },
    },
  ];
  renderMapWithFeatures(features);
  await screen.findByRole('heading', { name: 'GIS Map Integration' });

  expect(screen.getByRole('option', { name: 'Reserved' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Tiger' })).toBeInTheDocument();
  expect(within(screen.getByRole('combobox', { name: 'Wildlife report type' }))
    .getByRole('option', { name: 'Conflict' })).toBeInTheDocument();
  expect(screen.getByRole('option', { name: 'Fire' })).toBeInTheDocument();

  for (const layer of ['Wildlife Sightings', 'Wildlife Conflicts', 'Forest Inspections', 'Forest Incidents', 'Other GIS Features']) {
    fireEvent.click(screen.getByRole('checkbox', { name: layer }));
  }
  fireEvent.change(screen.getByRole('combobox', { name: 'Forest status' }), { target: { value: 'Critical' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Forest classification' }), { target: { value: 'Reserved' } });
  expect(screen.getAllByTestId('map-polygon')).toHaveLength(1);
  expect(screen.getByText('1 visible map feature')).toBeInTheDocument();

  fireEvent.change(screen.getByRole('combobox', { name: 'Forest status' }), { target: { value: 'Healthy' } });
  expect(screen.queryByTestId('map-polygon')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('checkbox', { name: 'Forest Boundaries' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Wildlife Sightings' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Wildlife report type' }), { target: { value: 'Sighting' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Species' }), { target: { value: 'Tiger' } });
  expect(screen.getAllByTestId('map-marker')).toHaveLength(1);
  expect(screen.getByTestId('map-marker')).toHaveTextContent('Tiger sighting');

  fireEvent.click(screen.getByRole('checkbox', { name: 'Wildlife Sightings' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Forest Incidents' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Incident type' }), { target: { value: 'Fire' } });
  expect(screen.getAllByTestId('map-marker')).toHaveLength(1);
  expect(screen.getByTestId('map-marker')).toHaveTextContent('Fire inspection');
  expect(api.get.mock.calls.filter(([path]) => path.startsWith('/gis/layers?'))).toHaveLength(1);
});

test('wildlife report types and recorded incidents receive distinct marker styles and layers', async () => {
  const features = [
    { id: 'sighting', name: 'Tiger sighting', type: 'Wildlife', geometry: { type: 'Point', coordinates: [82, 17] }, properties: { reportType: 'Sighting' } },
    { id: 'population', name: 'Tiger population', type: 'Wildlife', geometry: { type: 'Point', coordinates: [83, 18] }, properties: { reportType: 'Population' } },
    { id: 'conflict', name: 'Elephant conflict', type: 'Wildlife', geometry: { type: 'Point', coordinates: [84, 19] }, properties: { reportType: 'Conflict' } },
    { id: 'incident', name: 'Fire inspection', type: 'Inspection', geometry: { type: 'Point', coordinates: [85, 20] }, properties: { incidentType: 'Fire' } },
  ];
  renderMapWithFeatures(features);
  await screen.findByRole('heading', { name: 'GIS Map Integration' });

  const markerStyles = screen.getAllByTestId('map-marker').map((marker) => marker.getAttribute('data-icon-class'));
  expect(markerStyles).toEqual([
    'gis-marker-icon gis-marker-icon--wildlife-sighting',
    'gis-marker-icon gis-marker-icon--wildlife-population',
    'gis-marker-icon gis-marker-icon--wildlife-conflict',
    'gis-marker-icon gis-marker-icon--inspection-incident',
  ]);
  expect(screen.getByRole('checkbox', { name: 'Wildlife Conflicts' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: 'Forest Incidents' })).toBeChecked();
});

test('MultiPolygon forest boundaries render, use condition colors, and show calculated area', async () => {
  const boundary = {
    id: 'forest-multipolygon',
    name: 'North reserve',
    type: 'Forest',
    geometry: {
      type: 'MultiPolygon',
      coordinates: [
        [[[82, 17], [82.1, 17], [82.1, 17.1], [82, 17]]],
        [[[83, 18], [83.1, 18], [83.1, 18.1], [83, 18]]],
      ],
    },
    properties: { status: 'At Risk', forestClass: 'Reserved', areaHectares: 240 },
    sourceRecord: { kind: 'ForestRecord', name: 'North reserve', status: 'At Risk', forestClass: 'Reserved', areaHectares: 240 },
  };
  renderMapWithFeatures([boundary]);
  const polygon = await screen.findByTestId('map-polygon');

  expect(polygon).toHaveAttribute('data-color', 'var(--color-warning)');
  expect(JSON.parse(polygon.getAttribute('data-positions'))).toHaveLength(2);
  fireEvent.click(polygon);

  const details = screen.getByRole('region', { name: 'Feature details' });
  expect(details).toHaveTextContent('North reserve');
  expect(details).toHaveTextContent('Calculated boundary area');
  expect(details).toHaveTextContent('ha');
  expect(details).toHaveTextContent('Forest classification');
  expect(details).toHaveTextContent('Reserved');
});

test('forest boundaries use separate colors for Healthy, At Risk, and Critical status', async () => {
  const features = ['Healthy', 'At Risk', 'Critical'].map((status, index) => ({
    id: `forest-${status}`,
    name: `${status} forest`,
    type: 'Forest',
    geometry: {
      type: 'Polygon',
      coordinates: [[[82 + index, 17], [82.1 + index, 17], [82.1 + index, 17.1], [82 + index, 17]]],
    },
    properties: { status },
  }));
  renderMapWithFeatures(features);
  await waitFor(() => expect(screen.getAllByTestId('map-polygon')).toHaveLength(3));
  expect(screen.getAllByTestId('map-polygon').map((polygon) => polygon.getAttribute('data-color'))).toEqual([
    'var(--color-success)',
    'var(--color-warning)',
    'var(--color-danger)',
  ]);
});

test('current location permission denial is explained without tracking or API calls', async () => {
  const getCurrentPosition = jest.fn((success, failure) => failure({ code: 1 }));
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });
  renderGISMap();
  await screen.findByRole('heading', { name: 'GIS Map Integration' });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Current location' })).toBeEnabled());
  const layerRequestsBeforeLocation = api.get.mock.calls.filter(([path]) => path.startsWith('/gis/layers?')).length;

  fireEvent.click(screen.getByRole('button', { name: 'Current location' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Location permission was denied');
  expect(getCurrentPosition).toHaveBeenCalledTimes(1);
  expect(api.get.mock.calls.filter(([path]) => path.startsWith('/gis/layers?'))).toHaveLength(layerRequestsBeforeLocation);
});

test('current location success adds a marker and centers the map once', async () => {
  const getCurrentPosition = jest.fn((success) => success({ coords: { latitude: 17.87, longitude: 82.35 } }));
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });
  renderGISMap();
  await screen.findByText('Stored record');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Current location' })).toBeEnabled());

  fireEvent.click(screen.getByRole('button', { name: 'Current location' }));

  expect(await screen.findByText('Current location: 17.870000, 82.350000', { selector: 'p' })).toBeInTheDocument();
  expect(screen.getAllByTestId('map-marker').some((marker) => marker.getAttribute('data-position') === '[17.87,82.35]')).toBe(true);
  expect(global.mockLeafletMap.setView).toHaveBeenCalledWith([17.87, 82.35], 13, { animate: true });
  expect(getCurrentPosition).toHaveBeenCalledTimes(1);
});

test('manual coordinate search validates a complete pair and centers a temporary marker', async () => {
  renderGISMap();
  await screen.findByText('Stored record');
  const requestsBeforeSearch = api.get.mock.calls.filter(([path]) => path.startsWith('/gis/layers?')).length;
  fireEvent.change(screen.getByLabelText('Center latitude'), { target: { value: '17.87' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search map' }));
  expect(await screen.findByText('Enter both latitude and longitude to search around a location.')).toBeInTheDocument();
  expect(api.get.mock.calls.filter(([path]) => path.startsWith('/gis/layers?'))).toHaveLength(requestsBeforeSearch);

  fireEvent.change(screen.getByLabelText('Center longitude'), { target: { value: '82.35' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search map' }));
  await waitFor(() => expect(api.get).toHaveBeenCalledWith('/gis/layers?latitude=17.87&longitude=82.35&radiusKm=50'));
  expect(screen.getByText('Search center: 17.870000, 82.350000', { selector: 'p' })).toBeInTheDocument();
  expect(global.mockLeafletMap.setView).toHaveBeenCalledWith([17.87, 82.35], 13, { animate: true });
});

test('grouped, individual, and polygon popups remain in English', async () => {
  const wildlifeFeature = {
    id: 'wildlife-chintapalli',
    name: 'Chintapalli tiger sighting',
    type: 'Wildlife',
    geometry: chintapalliTownCenter.geometry,
    properties: {
      source: 'wildlife',
      speciesName: 'Tiger',
      reportType: 'Sighting',
      description: 'Sighting recorded',
    },
    sourceRecord: {
      kind: 'WildlifeRecord',
      id: '6b14069969a59eab5c8c27ef',
      reportId: '6b140b7229b0161372462f2d',
      name: 'Tiger',
      scientificName: 'Panthera tigris',
    },
  };
  const inspectionFeature = {
    id: 'inspection-point',
    name: 'Inspection map feature',
    type: 'Inspection',
    geometry: { type: 'Point', coordinates: [82.4, 17.9] },
    properties: { inspectionType: 'Routine' },
  };
  const forestPolygon = {
    id: 'forest-polygon',
    name: 'Forest boundary',
    type: 'Forest',
    geometry: {
      type: 'Polygon',
      coordinates: [[[82, 17], [83, 17], [83, 18], [82, 18], [82, 17]]],
    },
    properties: { description: 'Protected forest boundary' },
  };
  renderMapWithFeatures([chintapalliTownCenter, wildlifeFeature, inspectionFeature, forestPolygon]);
  await waitFor(() => {
    expect(screen.getAllByTestId('map-marker')).toHaveLength(2);
    expect(screen.getAllByTestId('map-polygon')).toHaveLength(1);
  });

  const groupedMarker = screen.getAllByTestId('map-marker').find((marker) => marker.getAttribute('data-position') === '[17.8707,82.3518]');
  const individualMarker = screen.getAllByTestId('map-marker').find((marker) => marker.getAttribute('data-position') === '[17.9,82.4]');
  const polygonPopup = within(screen.getByTestId('map-polygon'));
  expect(groupedMarker).toHaveAttribute('title', '2 features at this location');
  expect(groupedMarker).toHaveAttribute('data-icon-class', 'gis-marker-icon gis-marker-icon--cluster gis-marker-icon--cluster-mixed');
  expect(individualMarker).toHaveAttribute('title', 'Inspection map feature (Inspection)');
  expect(within(individualMarker).getByRole('button', { name: 'View details' })).toBeInTheDocument();
  expect(polygonPopup.getByRole('button', { name: 'View details' })).toBeInTheDocument();
  expect(groupedMarker).toHaveTextContent('Chintapalli Town Center');
  expect(groupedMarker).toHaveTextContent('Chintapalli tiger sighting');
  expect(groupedMarker).toHaveTextContent('Other');
  expect(groupedMarker).toHaveTextContent('Wildlife');
  expect(groupedMarker).toHaveTextContent('2 features at this location');
  fireEvent.click(within(groupedMarker).getByRole('button', { name: /Chintapalli tiger sighting/ }));

  expect(groupedMarker).toHaveTextContent('speciesName: Tiger');
  expect(groupedMarker).toHaveTextContent('reportType: Sighting');
  expect(groupedMarker).toHaveTextContent('description: Sighting recorded');
  expect(groupedMarker).toHaveTextContent('source: wildlife');
  expect(individualMarker).toHaveTextContent('Inspection map feature');
  expect(individualMarker).toHaveTextContent('Inspection');
  expect(individualMarker).toHaveTextContent('inspectionType: Routine');
  expect(screen.getByTestId('map-polygon')).toHaveTextContent('Forest boundary');
  expect(screen.getByTestId('map-polygon')).toHaveTextContent('Forest');
  expect(screen.getByTestId('map-polygon')).toHaveTextContent('description: Protected forest boundary');

  const detailsPanel = within(screen.getByRole('region', { name: 'Feature details' }));
  expect(detailsPanel.getByText('Source record')).toBeInTheDocument();
  expect(detailsPanel.getByText('Record type')).toBeInTheDocument();
  expect(detailsPanel.getByText('WildlifeRecord')).toBeInTheDocument();
  expect(detailsPanel.getByText('Scientific name')).toBeInTheDocument();
  expect(detailsPanel.getByText('Panthera tigris')).toBeInTheDocument();
});

test('each visible-layer checkbox isolates its own map features without changing stored GIS records', async () => {
  renderGISMap();

  await screen.findByText('Stored record');
  await waitFor(() => expect(screen.getAllByTestId('map-marker')).toHaveLength(4));

  const storedTable = screen.getByRole('table');
  const storedRow = within(storedTable).getByText('Stored record').closest('tr');
  expect(storedRow).toBeInTheDocument();

  for (const selectedLayer of selectableLayers) {
    for (const { label } of selectableLayers) {
      const checkbox = screen.getByRole('checkbox', { name: label });
      if (checkbox.checked) fireEvent.click(checkbox);
    }
    fireEvent.click(screen.getByRole('checkbox', { name: selectedLayer.label }));

    const markers = screen.getAllByTestId('map-marker');
    expect(markers).toHaveLength(1);
    expect(markers[0]).toHaveTextContent(selectedLayer.featureName);
    expect(screen.getByText('1 visible map feature')).toBeInTheDocument();
    expect(within(storedTable).getByText('Stored record').closest('tr')).toBe(storedRow);
  }

  expect(api.get.mock.calls.filter(([path]) => path.startsWith('/gis/layers?'))).toHaveLength(1);
  expect(api.get.mock.calls.filter(([path]) => path.startsWith('/gis/features?'))).toHaveLength(1);
});

test('Other-only and Wildlife-only filters show the matching stored GIS points', async () => {
  renderStoredMapFeatures();

  await waitFor(() => expect(screen.getAllByTestId('map-marker')).toHaveLength(3));

  for (const type of ['Forest Boundaries', 'Wildlife Sightings', 'Forest Inspections']) {
    fireEvent.click(screen.getByRole('checkbox', { name: type }));
  }
  let markers = screen.getAllByTestId('map-marker');
  expect(markers).toHaveLength(2);
  expect(screen.getByText('2 visible map features')).toBeInTheDocument();
  expect(markers.map((marker) => marker.textContent).join(' ')).toContain('Araku demo point');
  expect(markers.map((marker) => marker.textContent).join(' ')).toContain('Chintapalli Demo Point');
  expect(markers.map((marker) => marker.textContent).join(' ')).not.toContain('Demo Wildlife GIS Point');

  fireEvent.click(screen.getByRole('checkbox', { name: 'Other GIS Features' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Wildlife Sightings' }));
  markers = screen.getAllByTestId('map-marker');
  expect(markers).toHaveLength(1);
  expect(screen.getByText('1 visible map feature')).toBeInTheDocument();
  expect(markers[0]).toHaveTextContent('Demo Wildlife GIS Point');
  expect(markers[0]).not.toHaveTextContent('Araku demo point');
});

test('all enabled layers display the complete stored map collection and count', async () => {
  renderStoredMapFeatures();

  await waitFor(() => expect(screen.getAllByTestId('map-marker')).toHaveLength(3));
  expect(screen.getByText('3 visible map features')).toBeInTheDocument();
});

test('single-layer markers use distinct layer styles', async () => {
  renderGISMap();

  await waitFor(() => expect(screen.getAllByTestId('map-marker')).toHaveLength(4));
  expect(screen.getAllByTestId('map-marker').map((marker) => marker.getAttribute('data-icon-class'))).toEqual([
    'gis-marker-icon gis-marker-icon--forest',
    'gis-marker-icon gis-marker-icon--wildlife-sighting',
    'gis-marker-icon gis-marker-icon--inspection',
    'gis-marker-icon gis-marker-icon--other',
  ]);
});

test('polygon features use distinct styles for each layer', async () => {
  const polygonFeatures = featureTypes.map((type) => ({
    id: `${type.toLowerCase()}-polygon`,
    name: `${type} polygon`,
    type,
    geometry: {
      type: 'Polygon',
      coordinates: [[[82, 17], [83, 17], [83, 18], [82, 18], [82, 17]]],
    },
    properties: {},
  }));
  api.get.mockImplementation((path) => {
    if (path.startsWith('/gis/layers?')) return Promise.resolve({ items: polygonFeatures, total: polygonFeatures.length });
    if (path.startsWith('/gis/features?')) return Promise.resolve({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
    return Promise.reject(new Error(`Unexpected API request: ${path}`));
  });

  renderGISMap();

  await waitFor(() => expect(screen.getAllByTestId('map-polygon')).toHaveLength(4));
  expect(screen.getAllByTestId('map-polygon').map((polygon) => polygon.getAttribute('data-color'))).toEqual([
    'var(--color-success)',
    'var(--color-layer-wildlife)',
    'var(--color-layer-inspection)',
    'var(--color-layer-other)',
  ]);
});

test('Point GeoJSON coordinates render in Leaflet latitude-longitude order', async () => {
  renderStoredMapFeatures();

  await waitFor(() => expect(screen.getAllByTestId('map-marker')).toHaveLength(3));
  const marker = screen.getAllByTestId('map-marker').find((item) => item.textContent.includes('Chintapalli Demo Point'));
  expect(marker).toHaveAttribute('data-position', '[17.82,82.35]');
});

test('renders the Mongo-backed Chintapalli Town Center Point on the Other-only map with an empty search', async () => {
  api.get.mockImplementation((path) => {
    if (path.startsWith('/gis/layers?')) {
      return Promise.resolve({ items: [chintapalliTownCenter], total: 1 });
    }
    if (path.startsWith('/gis/features?')) {
      return Promise.resolve({
        items: [{ ...chintapalliTownCenter, _id: chintapalliTownCenter.id }],
        page: 1,
        pageSize: 20,
        total: 1,
        totalPages: 1,
      });
    }
    return Promise.reject(new Error(`Unexpected API request: ${path}`));
  });

  renderGISMap();

  await waitFor(() => expect(screen.getAllByTestId('map-marker')).toHaveLength(1));
  for (const type of ['Forest Boundaries', 'Wildlife Sightings', 'Forest Inspections']) {
    fireEvent.click(screen.getByRole('checkbox', { name: type }));
  }

  expect(screen.getByRole('textbox', { name: /search forests and locations/i })).toHaveValue('');
  expect(screen.getByRole('checkbox', { name: 'Other GIS Features' })).toBeChecked();
  expect(screen.getByText('1 visible map feature')).toBeInTheDocument();
  expect(screen.getByTestId('map-marker')).toHaveTextContent('Chintapalli Town Center');
  expect(screen.getByTestId('map-marker')).toHaveAttribute('data-position', '[17.8707,82.3518]');
  expect(api.get).toHaveBeenCalledWith('/gis/layers?radiusKm=50');
});

test('co-located features share one marker and allow selecting each feature detail', async () => {
  const coLocatedWildlife = {
    id: 'wildlife-chintapalli',
    name: 'Chintapalli tiger sighting',
    type: 'Wildlife',
    geometry: chintapalliTownCenter.geometry,
    properties: { speciesName: 'Tiger', conservationStatus: 'Endangered', source: 'wildlife' },
    sourceRecord: {
      kind: 'WildlifeRecord',
      id: '6b14069969a59eab5c8c27ef',
      reportId: '6b140b7229b0161372462f2d',
      name: 'Tiger',
      scientificName: 'Panthera tigris',
    },
  };
  api.get.mockImplementation((path) => {
    if (path.startsWith('/gis/layers?')) {
      return Promise.resolve({ items: [chintapalliTownCenter, coLocatedWildlife], total: 2 });
    }
    if (path.startsWith('/gis/features?')) {
      return Promise.resolve({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
    }
    return Promise.reject(new Error(`Unexpected API request: ${path}`));
  });

  renderGISMap();

  await waitFor(() => expect(screen.getAllByTestId('map-marker')).toHaveLength(1));
  const marker = screen.getByTestId('map-marker');
  expect(marker).toHaveAttribute('data-position', '[17.8707,82.3518]');
  expect(marker).toHaveAttribute('data-icon-class', 'gis-marker-icon gis-marker-icon--cluster gis-marker-icon--cluster-mixed');
  expect(marker).toHaveTextContent('Chintapalli Town Center');
  expect(marker).toHaveTextContent('Chintapalli tiger sighting');
  expect(marker).toHaveTextContent('Other');
  expect(marker).toHaveTextContent('Wildlife');

  fireEvent.click(within(marker).getByRole('button', { name: /Chintapalli tiger sighting/i }));
  expect(marker).toHaveTextContent('speciesName: Tiger');
  expect(marker).toHaveTextContent('conservationStatus: Endangered');
  expect(screen.getByRole('region', { name: 'Feature details' })).toHaveTextContent('Chintapalli tiger sighting');
  expect(screen.getByText('Panthera tigris')).toBeInTheDocument();
  expect(screen.getByText('6b14069969a59eab5c8c27ef')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Edit GIS feature' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close details' }));
  expect(screen.getByText(/Select a feature from a map marker popup/)).toBeInTheDocument();
});

test.each([
  ['missing sourceRecord', undefined],
  ['legacy sourceRecord without IDs', { kind: 'WildlifeRecord', name: 'tiger', scientificName: 'Panthera tigris' }],
])('derived Wildlife report details resolve the original record when API returns %s', async (sourceRecord) => {
  const wildlifeRecordId = '6b14069969a59eab5c8c27ef';
  const wildlifeReportId = '6b140b7229b0161372462f2d';
  const reportFeature = {
    id: `wildlife-${wildlifeRecordId}-${wildlifeReportId}`,
    name: 'tiger — Sighting',
    type: 'Wildlife',
    geometry: chintapalliTownCenter.geometry,
    properties: {
      source: 'wildlife',
      speciesName: 'tiger',
      reportType: 'Sighting',
      description: 'Sighting recorded',
    },
    sourceRecord,
  };
  renderMapWithFeatures([reportFeature]);

  const marker = await screen.findByTestId('map-marker');
  fireEvent.click(within(marker).getByRole('button', { name: 'View details' }));

  expect(screen.getByText('MongoDB Wildlife record ID')).toBeInTheDocument();
  expect(screen.getByText(wildlifeRecordId)).toBeInTheDocument();
  expect(screen.getByText('Wildlife report ID')).toBeInTheDocument();
  expect(screen.getByText(wildlifeReportId)).toBeInTheDocument();
  expect(screen.getByText('Report type').parentElement).toHaveTextContent('Sighting');
  expect(screen.queryByRole('button', { name: 'Edit GIS feature' })).not.toBeInTheDocument();
});

test('Wildlife source actions navigate to the correct record and report references', async () => {
  const recordId = '6b14069969a59eab5c8c27ef';
  const reportId = '6b140b7229b0161372462f2d';
  const reportFeature = {
    id: `wildlife-${recordId}-${reportId}`,
    name: 'tiger — Sighting',
    type: 'Wildlife',
    geometry: chintapalliTownCenter.geometry,
    properties: { source: 'wildlife', speciesName: 'tiger', reportType: 'Sighting' },
    sourceRecord: { kind: 'WildlifeRecord', id: recordId, reportId, name: 'tiger' },
  };
  renderMapWithFeatures([reportFeature]);

  const marker = await screen.findByTestId('map-marker');
  fireEvent.click(within(marker).getByRole('button', { name: 'View details' }));
  fireEvent.click(screen.getByRole('button', { name: 'View Wildlife Record' }));
  expect(screen.getByTestId('current-location')).toHaveTextContent(`/wildlife?recordId=${recordId}`);

  fireEvent.click(screen.getByRole('button', { name: 'View Report' }));
  expect(screen.getByTestId('current-location')).toHaveTextContent(`/wildlife?recordId=${recordId}&reportId=${reportId}`);
});

test('Wildlife source actions respect Wildlife module route permissions', async () => {
  useAuth.mockReturnValue({ user: { role: 'Forest Inspector' } });
  const reportFeature = {
    id: 'wildlife-6b14069969a59eab5c8c27ef-6b140b7229b0161372462f2d',
    name: 'tiger — Sighting',
    type: 'Wildlife',
    geometry: chintapalliTownCenter.geometry,
    properties: { source: 'wildlife', speciesName: 'tiger', reportType: 'Sighting' },
    sourceRecord: {
      kind: 'WildlifeRecord',
      id: '6b14069969a59eab5c8c27ef',
      reportId: '6b140b7229b0161372462f2d',
      name: 'tiger',
    },
  };
  renderMapWithFeatures([reportFeature]);

  const marker = await screen.findByTestId('map-marker');
  fireEvent.click(within(marker).getByRole('button', { name: 'View details' }));

  expect(screen.queryByRole('button', { name: 'View Wildlife Record' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'View Report' })).not.toBeInTheDocument();
});

test('unresolvable source references show a safe unavailable state without edit actions', () => {
  render(
    <FeatureDetailsPanel
      feature={{
        id: 'wildlife-unresolved',
        name: 'tiger — Sighting',
        type: 'Wildlife',
        geometry: chintapalliTownCenter.geometry,
        properties: { source: 'wildlife', reportType: 'Sighting' },
        sourceRecord: null,
      }}
      canEdit
      onClose={jest.fn()}
      onEdit={jest.fn()}
      onZoom={jest.fn()}
      zoomStatus=""
    />
  );

  expect(screen.getByText('Source record information is unavailable.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Edit GIS feature' })).not.toBeInTheDocument();
});

test('authorized users can edit stored GIS features from the details panel', async () => {
  renderMapWithFeatures([chintapalliTownCenter]);

  await waitFor(() => expect(screen.getByTestId('map-marker')).toBeInTheDocument());
  fireEvent.click(within(screen.getByTestId('map-marker')).getByRole('button', { name: 'View details' }));
  fireEvent.click(screen.getByRole('button', { name: 'Edit GIS feature' }));

  expect(screen.getByRole('heading', { name: 'Edit GIS feature' })).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Chintapalli Town Center');
  expect(screen.getByRole('combobox', { name: 'Geometry Type' })).toHaveValue('Point');
  expect(screen.getByRole('spinbutton', { name: 'Latitude' })).toHaveValue(17.8707);
  expect(screen.getByRole('spinbutton', { name: 'Longitude' })).toHaveValue(82.3518);
});

test('creates Point features from latitude and longitude controls without showing raw JSON', async () => {
  api.post.mockResolvedValue({});
  renderGISMap();
  await screen.findByText('Stored record');

  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'New reserve marker' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Layer type' }), { target: { value: 'Other' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Latitude' }), { target: { value: '17.82' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Longitude' }), { target: { value: '82.35' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add property' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Property name 1' }), { target: { value: 'habitat' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Property value 1' }), { target: { value: 'forest' } });
  expect(screen.queryByRole('textbox', { name: 'GeoJSON geometry' })).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Properties JSON' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Add GIS feature' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/gis/features', {
    name: 'New reserve marker',
    type: 'Other',
    geometry: { type: 'Point', coordinates: [82.35, 17.82] },
    properties: { habitat: 'forest' },
  }));
});

test('draws Polygon boundaries on the existing map and closes the GeoJSON ring', async () => {
  api.post.mockResolvedValue({});
  renderGISMap();
  await screen.findByText('Stored record');

  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Reserve boundary' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Geometry Type' }), { target: { value: 'Polygon' } });
  drawPolygonOnMap([[82, 17], [83, 17], [83, 18], [82, 18]]);
  fireEvent.click(screen.getByRole('button', { name: 'Add GIS feature' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/gis/features', {
    name: 'Reserve boundary',
    type: 'Other',
    geometry: {
      type: 'Polygon',
      coordinates: [[[82, 17], [83, 17], [83, 18], [82, 18], [82, 17]]],
    },
    properties: {},
  }));
});

test('draws multiple polygons and converts them to MultiPolygon coordinates', async () => {
  api.post.mockResolvedValue({});
  renderGISMap();
  await screen.findByText('Stored record');

  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Multi-area reserve' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Geometry Type' }), { target: { value: 'MultiPolygon' } });
  drawPolygonOnMap([[82, 17], [83, 17], [83, 18]]);
  drawPolygonOnMap([[84, 18], [85, 18], [85, 19]]);
  fireEvent.click(screen.getByRole('button', { name: 'Add GIS feature' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/gis/features', {
    name: 'Multi-area reserve',
    type: 'Other',
    geometry: {
      type: 'MultiPolygon',
      coordinates: [
        [[[82, 17], [83, 17], [83, 18], [82, 17]]],
        [[[84, 18], [85, 18], [85, 19], [84, 18]]],
      ],
    },
    properties: {},
  }));
});

test('invalid coordinates and incomplete polygons are explained and never sent', async () => {
  renderGISMap();
  await screen.findByText('Stored record');

  fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: 'Invalid point' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Latitude' }), { target: { value: '91' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Longitude' }), { target: { value: '82' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Add GIS feature' }).closest('form'));

  expect(await screen.findByRole('alert')).toHaveTextContent('Latitude must be between -90 and 90.');
  expect(api.post).not.toHaveBeenCalled();

  fireEvent.change(screen.getByRole('combobox', { name: 'Geometry Type' }), { target: { value: 'Polygon' } });
  fireEvent.submit(screen.getByRole('button', { name: 'Add GIS feature' }).closest('form'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Draw at least one polygon on the map before saving.');
  expect(api.post).not.toHaveBeenCalled();
});

test('editing an existing MultiPolygon preserves its rings and structured properties', async () => {
  const geometry = {
    type: 'MultiPolygon',
    coordinates: [
      [
        [[82, 17], [83, 17], [83, 18], [82, 18], [82, 17]],
        [[82.2, 17.2], [82.3, 17.2], [82.3, 17.3], [82.2, 17.3], [82.2, 17.2]],
      ],
      [[[84, 18], [85, 18], [85, 19], [84, 19], [84, 18]]],
    ],
  };
  const feature = {
    _id: 'stored-multipolygon',
    id: 'other-stored-multipolygon',
    name: 'Existing reserve areas',
    type: 'Other',
    geometry,
    properties: { monitoring: { source: 'survey', notes: ['north', 'south'] }, protected: true },
    sourceRecord: { kind: 'GISFeature', id: 'stored-multipolygon' },
  };
  api.get.mockImplementation((path) => {
    if (path.startsWith('/gis/layers?')) return Promise.resolve({ items: [feature], total: 1 });
    if (path.startsWith('/gis/features?')) {
      return Promise.resolve({ items: [feature], page: 1, pageSize: 20, total: 1, totalPages: 1 });
    }
    return Promise.reject(new Error(`Unexpected API request: ${path}`));
  });
  api.patch.mockResolvedValue({});
  renderGISMap();
  await screen.findByRole('cell', { name: 'Existing reserve areas' });

  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
  expect(screen.getByRole('combobox', { name: 'Geometry Type' })).toHaveValue('MultiPolygon');
  expect(screen.getByText('Polygon 1: 4 boundary points')).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Property value 1' })).toHaveValue('Structured value (preserved)');
  expect(screen.queryByText(/"source"/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Save GIS feature' }));

  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/gis/features/stored-multipolygon', {
    name: 'Existing reserve areas',
    type: 'Other',
    geometry,
    properties: { monitoring: { source: 'survey', notes: ['north', 'south'] }, protected: true },
  }));
});

test('unsupported saved geometry is not silently converted when edit is requested', async () => {
  const feature = {
    _id: 'stored-unsupported',
    id: 'other-stored-unsupported',
    name: 'Unsupported saved feature',
    type: 'Other',
    geometry: { type: 'LineString', coordinates: [[82, 17], [83, 18]] },
    properties: {},
  };
  api.get.mockImplementation((path) => {
    if (path.startsWith('/gis/layers?')) return Promise.resolve({ items: [feature], total: 1 });
    if (path.startsWith('/gis/features?')) {
      return Promise.resolve({ items: [feature], page: 1, pageSize: 20, total: 1, totalPages: 1 });
    }
    return Promise.reject(new Error(`Unexpected API request: ${path}`));
  });
  renderGISMap();
  await screen.findByRole('cell', { name: 'Unsupported saved feature' });

  fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

  expect(screen.getByRole('alert')).toHaveTextContent('This GIS feature has invalid geometry and cannot be edited.');
  expect(screen.getByRole('heading', { name: 'Add GIS feature' })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Geometry Type' })).toHaveValue('Point');
  expect(api.patch).not.toHaveBeenCalled();
});

test('unauthorized users do not see GIS edit actions', async () => {
  useAuth.mockReturnValue({ user: { role: 'Community Member' } });
  renderMapWithFeatures([chintapalliTownCenter]);

  await waitFor(() => expect(screen.getByTestId('map-marker')).toBeInTheDocument());
  fireEvent.click(within(screen.getByTestId('map-marker')).getByRole('button', { name: 'View details' }));

  expect(screen.queryByRole('button', { name: 'Edit GIS feature' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Edit', exact: true })).not.toBeInTheDocument();
});

test('zoom to location targets a valid Point', async () => {
  renderMapWithFeatures([chintapalliTownCenter]);

  await waitFor(() => expect(screen.getByTestId('map-marker')).toBeInTheDocument());
  global.mockLeafletMap.setView.mockClear();
  fireEvent.click(within(screen.getByTestId('map-marker')).getByRole('button', { name: 'View details' }));
  fireEvent.click(screen.getByRole('button', { name: 'Zoom to location' }));

  await waitFor(() => expect(global.mockLeafletMap.setView).toHaveBeenCalledWith(
    [17.8707, 82.3518],
    16,
    { animate: true }
  ));
});

test('zoom to location fits valid Polygon bounds', async () => {
  const polygon = {
    id: 'forest-polygon',
    name: 'Forest boundary',
    type: 'Forest',
    geometry: {
      type: 'Polygon',
      coordinates: [[[82, 17], [83, 17], [83, 18], [82, 18], [82, 17]]],
    },
    properties: {},
    sourceRecord: { kind: 'ForestRecord', name: 'Forest boundary' },
  };
  renderMapWithFeatures([polygon]);

  await waitFor(() => expect(screen.getByTestId('map-polygon')).toBeInTheDocument());
  fireEvent.click(within(screen.getByTestId('map-polygon')).getByRole('button', { name: 'View details' }));
  fireEvent.click(screen.getByRole('button', { name: 'Zoom to location' }));

  await waitFor(() => expect(global.mockLeafletMap.fitBounds).toHaveBeenCalledWith(
    [[17, 82], [17, 83], [18, 83], [18, 82], [17, 82]],
    { padding: [32, 32], maxZoom: 14, animate: true }
  ));
});

test('invalid GeoJSON polygons are omitted from the map', async () => {
  const feature = {
    ...chintapalliTownCenter,
    geometry: {
      type: 'Polygon',
      coordinates: [[[82, 17], [83, 17], [83, 18], [82, 18]]],
    },
  };
  renderMapWithFeatures([feature]);

  await waitFor(() => expect(screen.queryByText('Loading map data…')).not.toBeInTheDocument());
  expect(screen.queryByTestId('map-polygon')).not.toBeInTheDocument();
  expect(screen.queryByTestId('map-marker')).not.toBeInTheDocument();
});

test.each([
  ['missing', undefined],
  ['null', null],
  ['unsupported', { type: 'Feature', geometry: chintapalliTownCenter.geometry }],
  ['malformed coordinates', { type: 'Point', coordinates: [181, 95] }],
])('Feature Details handles %s geometry safely', (label, geometry) => {
  const feature = { ...chintapalliTownCenter, geometry };
  render(
    <FeatureDetailsPanel
      feature={feature}
      canEdit={false}
      onClose={jest.fn()}
      onEdit={jest.fn()}
      onZoom={jest.fn()}
      zoomStatus=""
    />
  );

  expect(screen.getByText('Geometry type').parentElement).toHaveTextContent('Invalid geometry');
  expect(screen.getByText(/Feature geometry is missing or invalid/)).toBeInTheDocument();
  expect(screen.getByText('GeoJSON geometry is invalid or unavailable.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Copy GeoJSON' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Zoom to location' })).toBeDisabled();
});

test('copies validated GeoJSON and excludes sensitive properties', async () => {
  const writeText = jest.fn().mockResolvedValue();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  const feature = {
    ...chintapalliTownCenter,
    properties: {
      habitat: 'town center',
      accessToken: 'do-not-copy',
      reporter: { email: 'private@example.test', role: 'Wildlife Officer' },
    },
  };
  renderMapWithFeatures([feature]);

  const marker = await screen.findByTestId('map-marker');
  fireEvent.click(within(marker).getByRole('button', { name: 'View details' }));
  fireEvent.click(screen.getByText('Export feature data'));
  expect(screen.queryByText(/"geometry"/)).not.toBeInTheDocument();
  expect(screen.queryByText(/"habitat"/)).not.toBeInTheDocument();
  expect(document.querySelector('.gis-feature-export pre')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Copy GeoJSON' }));

  await waitFor(() => expect(screen.getByText('GeoJSON copied.')).toBeInTheDocument());
  const copied = JSON.parse(writeText.mock.calls[0][0]);
  expect(copied.type).toBe('Feature');
  expect(copied.geometry).toEqual(chintapalliTownCenter.geometry);
  expect(copied.properties.habitat).toBe('town center');
  expect(JSON.stringify(copied)).not.toContain('do-not-copy');
  expect(JSON.stringify(copied)).not.toContain('private@example.test');
});

test('a failed map-layer request does not show the no-matches empty state', async () => {
  api.get.mockImplementation((path) => {
    if (path.startsWith('/gis/layers?')) return Promise.reject(new Error('Map data unavailable'));
    return Promise.resolve({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
  });

  renderGISMap();

  await waitFor(() => {
    expect(screen.getAllByRole('alert').some((alert) => alert.textContent.includes('Map data unavailable'))).toBe(true);
  });
  expect(screen.queryByText('No mapped records match the current search and layers.')).not.toBeInTheDocument();
});
