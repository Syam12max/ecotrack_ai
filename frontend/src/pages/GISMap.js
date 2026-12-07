import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { divIcon } from 'leaflet';
import { MapContainer, Marker, Polygon, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { useNavigate } from 'react-router-dom';
import 'leaflet/dist/leaflet.css';
import Pagination from '../components/shared/Pagination';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

const featureTypes = ['Forest', 'Wildlife', 'Inspection', 'Other'];
const mapLayers = [
  { id: 'forestBoundaries', label: 'Forest Boundaries', color: 'var(--color-layer-forest)' },
  { id: 'wildlifeSightings', label: 'Wildlife Sightings', color: 'var(--color-layer-wildlife)' },
  { id: 'wildlifePopulation', label: 'Wildlife Population', color: 'var(--color-info)' },
  { id: 'wildlifeConflicts', label: 'Wildlife Conflicts', color: 'var(--color-danger)' },
  { id: 'forestInspections', label: 'Forest Inspections', color: 'var(--color-layer-inspection)' },
  { id: 'forestIncidents', label: 'Forest Incidents', color: 'var(--color-danger)' },
  { id: 'otherGISFeatures', label: 'Other GIS Features', color: 'var(--color-layer-other)' },
];
const gisEditRoles = ['Admin', 'Forest Officer', 'Wildlife Officer', 'Forest Inspector'];
const wildlifeReadRoles = ['Admin', 'Wildlife Officer', 'Forest Officer'];
const mongoIdPattern = /^[a-f\d]{24}$/i;
const sensitivePropertyKey = /(password|token|secret|credential|authorization|cookie|email|phone|mobile|reportedBy|createdBy)/i;
const initialMapCenter = [20.5937, 78.9629];
const providerConfigStorageKey = 'ecotrack.gis.publicTileProviders';
const satelliteAttribution = 'Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community';
const hybridOverlayAttribution = 'Sources: Esri, Garmin, USGS, NPS';
const environmentProviderConfig = {
  satellite: {
    url: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: satelliteAttribution,
  },
  terrain: {
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: 'Map data: © OpenStreetMap contributors, SRTM | Map style: © OpenTopoMap (CC-BY-SA)',
  },
  hybrid: {
    imagery: {
      url: 'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attribution: satelliteAttribution,
    },
    overlay: {
      url: 'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Reference_Overlay/MapServer/tile/{z}/{y}/{x}',
      attribution: hybridOverlayAttribution,
    },
  },
};
const layerStyleClasses = {
  Forest: 'forest',
  Wildlife: 'wildlife',
  Inspection: 'inspection',
  Other: 'other',
};
const layerColors = {
  Forest: 'var(--color-layer-forest)',
  Wildlife: 'var(--color-layer-wildlife)',
  Inspection: 'var(--color-layer-inspection)',
  Other: 'var(--color-layer-other)',
};
const emptyFeatureForm = {
  name: '',
  type: 'Other',
  geometryType: 'Point',
  latitude: '',
  longitude: '',
  polygons: [],
  properties: [],
};

function isValidTileUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  const tokens = value.match(/\{[^}]+\}/g) || [];
  if (!['{z}', '{x}', '{y}'].every((token) => tokens.includes(token))) return false;
  const normalized = value.replace(/\{[zxys]\}/g, '0');
  if (/[{}]/.test(normalized)) return false;
  try {
    const url = new URL(normalized);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}

function isValidAttribution(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 500 && !/[<>]/.test(value);
}

function resolveEnvironmentLayer(url, attribution, fallback, label, warnings) {
  const hasEnvironmentConfig = Boolean(url?.trim() || attribution?.trim());
  if (!hasEnvironmentConfig) return fallback;
  if (!isValidTileUrl(url) || !isValidAttribution(attribution)) {
    warnings.push(`${label} environment configuration is incomplete or invalid; the built-in provider settings are active.`);
    return fallback;
  }
  return { url: url.trim(), attribution: attribution.trim() };
}

function getEnvironmentProviderConfig() {
  const warnings = [];
  return {
    config: {
      satellite: resolveEnvironmentLayer(
        process.env.REACT_APP_GIS_SATELLITE_TILE_URL,
        process.env.REACT_APP_GIS_SATELLITE_ATTRIBUTION,
        environmentProviderConfig.satellite,
        'Satellite',
        warnings
      ),
      terrain: resolveEnvironmentLayer(
        process.env.REACT_APP_GIS_TERRAIN_TILE_URL,
        process.env.REACT_APP_GIS_TERRAIN_ATTRIBUTION,
        environmentProviderConfig.terrain,
        'Terrain',
        warnings
      ),
      hybrid: {
        imagery: resolveEnvironmentLayer(
          process.env.REACT_APP_GIS_HYBRID_TILE_URL,
          process.env.REACT_APP_GIS_HYBRID_ATTRIBUTION,
          environmentProviderConfig.hybrid.imagery,
          'Hybrid imagery',
          warnings
        ),
        overlay: resolveEnvironmentLayer(
          process.env.REACT_APP_GIS_HYBRID_OVERLAY_TILE_URL,
          process.env.REACT_APP_GIS_HYBRID_OVERLAY_ATTRIBUTION,
          environmentProviderConfig.hybrid.overlay,
          'Hybrid reference overlay',
          warnings
        ),
      },
    },
    warnings,
  };
}

function isValidProviderConfig(config) {
  return Boolean(
    isValidTileUrl(config?.satellite?.url)
    && isValidAttribution(config?.satellite?.attribution)
    && isValidTileUrl(config?.terrain?.url)
    && isValidAttribution(config?.terrain?.attribution)
    && isValidTileUrl(config?.hybrid?.imagery?.url)
    && isValidAttribution(config?.hybrid?.imagery?.attribution)
    && isValidTileUrl(config?.hybrid?.overlay?.url)
    && isValidAttribution(config?.hybrid?.overlay?.attribution)
  );
}

function loadProviderConfig() {
  const environment = getEnvironmentProviderConfig();
  const result = { config: environment.config, warnings: [...environment.warnings] };
  try {
    const stored = window.localStorage.getItem(providerConfigStorageKey);
    if (!stored) return result;
    const parsed = JSON.parse(stored);
    if (!isValidProviderConfig(parsed)) {
      result.warnings.push('Saved provider settings are invalid; built-in settings are active.');
      return result;
    }
    return { ...result, config: parsed };
  } catch {
    result.warnings.push('Saved provider settings could not be read; built-in settings are active.');
    return result;
  }
}

function getBaseMapConfigDraft(providerId, providerConfig) {
  if (providerId === 'hybrid') {
    return {
      url: providerConfig.hybrid.imagery.url,
      attribution: providerConfig.hybrid.imagery.attribution,
      overlayUrl: providerConfig.hybrid.overlay.url,
      overlayAttribution: providerConfig.hybrid.overlay.attribution,
    };
  }
  return { url: providerConfig[providerId].url, attribution: providerConfig[providerId].attribution };
}

function getBaseMaps(providerConfig) {
  return [
    {
      id: 'osm',
      label: 'OpenStreetMap',
      layers: [{
        id: 'osm',
        url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        attribution: '&copy; OpenStreetMap contributors',
        provider: 'OpenStreetMap',
      }],
    },
    {
      id: 'satellite',
      label: 'Satellite',
      layers: [{ id: 'imagery', ...providerConfig.satellite, provider: 'Esri World Imagery' }],
    },
    {
      id: 'terrain',
      label: 'Terrain',
      layers: [{ id: 'terrain', ...providerConfig.terrain, provider: 'OpenTopoMap' }],
    },
    {
      id: 'hybrid',
      label: 'Hybrid',
      layers: [
        { id: 'imagery', ...providerConfig.hybrid.imagery, provider: 'Esri World Imagery' },
        { id: 'reference', ...providerConfig.hybrid.overlay, provider: 'Esri World Reference Overlay', opacity: 1 },
      ],
    },
  ];
}

function getPointPosition(feature) {
  if (feature.geometry?.type !== 'Point') return null;
  const coordinates = feature.geometry.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length !== 2) return null;
  const [longitude, latitude] = coordinates.map((coordinate) => (
    (typeof coordinate === 'number' || (typeof coordinate === 'string' && coordinate.trim() !== ''))
      ? Number(coordinate)
      : Number.NaN
  ));
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)
    || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return null;
  return [latitude, longitude];
}

function getLayerStyleClass(type) {
  return layerStyleClasses[type] || 'other';
}

function getLayerColor(type) {
  return layerColors[type] || layerColors.Other;
}

function getFeatureLayerId(feature) {
  if (feature.type === 'Forest') return 'forestBoundaries';
  if (feature.type === 'Wildlife') {
    const reportType = feature.properties?.reportType || feature.sourceRecord?.reportType;
    if (reportType === 'Population' || (!reportType && feature.properties?.populationEstimate != null)) {
      return 'wildlifePopulation';
    }
    if (reportType === 'Conflict' || reportType === 'Incident') return 'wildlifeConflicts';
    return 'wildlifeSightings';
  }
  if (feature.type === 'Inspection') {
    return feature.properties?.incidentType && feature.properties.incidentType !== 'None'
      ? 'forestIncidents'
      : 'forestInspections';
  }
  return 'otherGISFeatures';
}

function getFeatureValue(feature, key) {
  return feature.properties?.[key] ?? feature.sourceRecord?.[key] ?? '';
}

function getMarkerStyleClass(feature) {
  if (feature.type === 'Wildlife') {
    const reportType = feature.properties?.reportType || feature.sourceRecord?.reportType;
    if (reportType === 'Population') return 'wildlife-population';
    if (reportType === 'Conflict' || reportType === 'Incident') return 'wildlife-conflict';
    if (reportType === 'Sighting') return 'wildlife-sighting';
  }
  if (feature.type === 'Inspection' && feature.properties?.incidentType && feature.properties.incidentType !== 'None') {
    return 'inspection-incident';
  }
  return getLayerStyleClass(feature.type);
}

function sanitizeValue(value) {
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !sensitivePropertyKey.test(key))
    .map(([key, item]) => [key, sanitizeValue(item)]));
}

function sanitizeProperties(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return sanitizeValue(value);
}

function formatFeatureValue(value) {
  if (value === null) return 'None';
  if (Array.isArray(value)) return `List (${value.length} items)`;
  if (typeof value === 'object') return `Structured value (${Object.keys(value).length} fields)`;
  return String(value);
}

function getSourceRecord(feature) {
  const reportIdMatch = /^wildlife-([a-f\d]{24})-([a-f\d]{24})$/i.exec(feature?.id || '');
  const explicitSource = feature?.sourceRecord;
  if (explicitSource && typeof explicitSource === 'object' && !Array.isArray(explicitSource)) {
    if (explicitSource.kind === 'WildlifeRecord' && reportIdMatch && feature.properties?.source === 'wildlife') {
      return {
        ...explicitSource,
        id: explicitSource.id || reportIdMatch[1],
        reportId: explicitSource.reportId || reportIdMatch[2],
      };
    }
    return explicitSource;
  }
  if (!reportIdMatch || feature.properties?.source !== 'wildlife' || !feature.properties.reportType) return null;
  return {
    kind: 'WildlifeRecord',
    id: reportIdMatch[1],
    reportId: reportIdMatch[2],
    name: feature.properties.speciesName || feature.name,
    scientificName: feature.properties.scientificName,
    conservationStatus: feature.properties.conservationStatus,
    populationEstimate: feature.properties.populationEstimate,
    reportType: feature.properties.reportType,
  };
}

function getSourceFieldLabel(kind, key) {
  const labels = {
    id: kind === 'WildlifeRecord' ? 'MongoDB Wildlife record ID' : 'MongoDB record ID',
    reportId: 'Wildlife report ID',
    scientificName: 'Scientific name',
    conservationStatus: 'Conservation status',
    populationEstimate: 'Population estimate',
    reportType: 'Report type',
    reportReportedAt: 'Report date',
    forestType: 'Forest type',
    forestClass: 'Forest classification',
    areaHectares: 'Area (hectares)',
    incidentType: 'Incident type',
  };
  return labels[key] || key;
}

function isMongoId(value) {
  return typeof value === 'string' && mongoIdPattern.test(value);
}

function normalizePosition(coordinates) {
  if (!Array.isArray(coordinates) || coordinates.length !== 2) return null;
  const [longitude, latitude] = coordinates.map((coordinate) => (
    (typeof coordinate === 'number' || (typeof coordinate === 'string' && coordinate.trim() !== ''))
      ? Number(coordinate)
      : Number.NaN
  ));
  if (!Number.isFinite(longitude) || !Number.isFinite(latitude)
    || longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90) return null;
  return [longitude, latitude];
}

function normalizeGeometry(geometry) {
  if (geometry?.type === 'Point') {
    const coordinates = normalizePosition(geometry.coordinates);
    return coordinates ? { type: 'Point', coordinates } : null;
  }
  const normalizeRings = (coordinates) => {
    if (!Array.isArray(coordinates) || !coordinates.length) return null;
    const rings = [];
    for (const ring of coordinates) {
      if (!Array.isArray(ring) || ring.length < 4) return null;
      const positions = ring.map(normalizePosition);
      if (positions.some((position) => !position)) return null;
      const first = positions[0];
      const last = positions[positions.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) return null;
      rings.push(positions);
    }
    return rings;
  };
  if (geometry?.type === 'Polygon') {
    const coordinates = normalizeRings(geometry.coordinates);
    return coordinates ? { type: 'Polygon', coordinates } : null;
  }
  if (geometry?.type !== 'MultiPolygon' || !Array.isArray(geometry.coordinates) || !geometry.coordinates.length) return null;
  const polygons = geometry.coordinates.map(normalizeRings);
  if (polygons.some((polygon) => !polygon)) return null;
  return { type: 'MultiPolygon', coordinates: polygons };
}

function getGeometryFormFields(geometry) {
  const normalized = normalizeGeometry(geometry);
  if (!normalized) return null;
  if (normalized.type === 'Point') {
    return {
      geometryType: 'Point',
      latitude: String(normalized.coordinates[1]),
      longitude: String(normalized.coordinates[0]),
      polygons: [],
    };
  }
  return {
    geometryType: normalized.type,
    latitude: '',
    longitude: '',
    polygons: normalized.type === 'Polygon' ? [normalized.coordinates] : normalized.coordinates,
  };
}

function getPropertyFormRows(properties) {
  if (properties === undefined || properties === null) return [];
  if (typeof properties !== 'object' || Array.isArray(properties)) {
    throw new Error('Feature properties must be an object to edit.');
  }
  return Object.entries(properties).map(([key, value]) => {
    if (value === null || typeof value === 'object') {
      const description = Array.isArray(value)
        ? `Structured value (${value.length} items; preserved)`
        : 'Structured value (preserved)';
      return { key, value: description, valueType: 'preserved', originalValue: value };
    }
    return {
      key,
      value: String(value),
      valueType: typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'text',
    };
  });
}

function parseGeometryCoordinate(value, label, minimum, maximum) {
  if ((typeof value !== 'number' && typeof value !== 'string')
    || (typeof value === 'string' && !value.trim())) {
    throw new Error(`${label} is required.`);
  }
  const coordinate = Number(value);
  if (!Number.isFinite(coordinate)) throw new Error(`${label} must be a finite number.`);
  if (coordinate < minimum || coordinate > maximum) {
    throw new Error(`${label} must be between ${minimum} and ${maximum}.`);
  }
  return coordinate;
}

function closeGeometryRing(ring, label) {
  if (!Array.isArray(ring)) throw new Error(`${label} must contain at least three map points.`);
  const positions = ring.map((position, index) => {
    if (!Array.isArray(position) || position.length !== 2) {
      throw new Error(`${label} point ${index + 1} is invalid.`);
    }
    return [
      parseGeometryCoordinate(position[0], `${label} point ${index + 1} longitude`, -180, 180),
      parseGeometryCoordinate(position[1], `${label} point ${index + 1} latitude`, -90, 90),
    ];
  });
  const first = positions[0];
  const last = positions[positions.length - 1];
  const closed = first && last && first[0] === last[0] && first[1] === last[1]
    ? positions
    : [...positions, first];
  if (closed.length < 4) throw new Error(`${label} must contain at least three map points.`);
  return closed;
}

function createFeatureGeometry(form) {
  if (form.geometryType === 'Point') {
    const longitude = parseGeometryCoordinate(form.longitude, 'Longitude', -180, 180);
    const latitude = parseGeometryCoordinate(form.latitude, 'Latitude', -90, 90);
    return { type: 'Point', coordinates: [longitude, latitude] };
  }
  if (!['Polygon', 'MultiPolygon'].includes(form.geometryType)) {
    throw new Error('Choose Point, Polygon, or MultiPolygon geometry.');
  }
  if (!Array.isArray(form.polygons) || !form.polygons.length) {
    throw new Error('Draw at least one polygon on the map before saving.');
  }
  if (form.geometryType === 'Polygon' && form.polygons.length !== 1) {
    throw new Error('A Polygon must contain exactly one boundary.');
  }
  const polygons = form.polygons.map((rings, polygonIndex) => {
    if (!Array.isArray(rings) || !rings.length) {
      throw new Error(`Polygon ${polygonIndex + 1} must contain a boundary.`);
    }
    return rings.map((ring, ringIndex) => closeGeometryRing(
      ring,
      ringIndex ? `Polygon ${polygonIndex + 1} interior ring ${ringIndex}` : `Polygon ${polygonIndex + 1}`
    ));
  });
  const geometry = form.geometryType === 'Polygon'
    ? { type: 'Polygon', coordinates: polygons[0] }
    : { type: 'MultiPolygon', coordinates: polygons };
  const normalized = normalizeGeometry(geometry);
  if (!normalized) throw new Error('Draw valid polygon boundaries with at least three points each.');
  return normalized;
}

function createFeatureProperties(rows) {
  const properties = {};
  const seenKeys = new Set();
  rows.forEach((row) => {
    const key = row.key.trim();
    const value = row.value.trim();
    if (!key) {
      if (value || row.valueType === 'preserved') {
        throw new Error('Enter a property name or remove the empty property row.');
      }
      return;
    }
    if (seenKeys.has(key)) throw new Error(`Property "${key}" is listed more than once.`);
    seenKeys.add(key);

    let propertyValue;
    if (row.valueType === 'preserved') {
      propertyValue = row.originalValue;
    } else if (row.valueType === 'number') {
      if (!value || !Number.isFinite(Number(value))) {
        throw new Error(`Property "${key}" must be a finite number.`);
      }
      propertyValue = Number(value);
    } else if (row.valueType === 'boolean') {
      if (value !== 'true' && value !== 'false') {
        throw new Error(`Property "${key}" must be true or false.`);
      }
      propertyValue = value === 'true';
    } else {
      propertyValue = row.value;
    }
    Object.defineProperty(properties, key, {
      value: propertyValue,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  });
  return properties;
}

function getPolygonCoordinates(geometry) {
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

function getRingAreaHectares(ring) {
  const radius = 6378137;
  let total = 0;
  for (let index = 0; index < ring.length - 1; index += 1) {
    const [longitude1, latitude1] = ring[index].map((value) => (value * Math.PI) / 180);
    const [longitude2, latitude2] = ring[index + 1].map((value) => (value * Math.PI) / 180);
    total += (longitude2 - longitude1) * (2 + Math.sin(latitude1) + Math.sin(latitude2));
  }
  return Math.abs((total * radius * radius) / 2) / 10000;
}

function getGeometryAreaHectares(geometry) {
  const normalized = normalizeGeometry(geometry);
  if (!normalized || normalized.type === 'Point') return null;
  const polygons = getPolygonCoordinates(normalized);
  return polygons.reduce((area, rings) => {
    const [outerRing, ...holes] = rings;
    const polygonArea = getRingAreaHectares(outerRing)
      - holes.reduce((holeArea, ring) => holeArea + getRingAreaHectares(ring), 0);
    return area + Math.max(0, polygonArea);
  }, 0);
}

function getForestBoundaryColor(feature) {
  const status = getFeatureValue(feature, 'status');
  if (status === 'Critical') return 'var(--color-danger)';
  if (status === 'At Risk') return 'var(--color-warning)';
  return 'var(--color-success)';
}

function getGeoJsonText(feature) {
  const geometry = normalizeGeometry(feature.geometry);
  if (!geometry) return null;
  try {
    const text = JSON.stringify({
      type: 'Feature',
      geometry,
      properties: {
        ...sanitizeProperties(feature.properties),
        name: feature.name,
        layerType: feature.type,
      },
    }, null, 2);
    const parsed = JSON.parse(text);
    if (parsed.type !== 'Feature' || !normalizeGeometry(parsed.geometry)) return null;
    return text;
  } catch {
    return null;
  }
}

function getFeatureCoordinates(geometry) {
  const normalized = normalizeGeometry(geometry);
  if (!normalized) return null;
  if (normalized.type === 'Point') {
    const [longitude, latitude] = normalized.coordinates;
    return { label: 'Coordinates', latitude, longitude };
  }
  const outerRing = getPolygonCoordinates(normalized)
    .map((rings) => rings[0].slice(0, -1))
    .flat();
  if (!outerRing.length) return null;
  const center = outerRing.reduce((result, [longitude, latitude]) => ({
    latitude: result.latitude + latitude / outerRing.length,
    longitude: result.longitude + longitude / outerRing.length,
  }), { latitude: 0, longitude: 0 });
  return { label: 'Approx. center', ...center };
}

function createPointIcon(features) {
  const layerClasses = [...new Set(features.map((feature) => getLayerStyleClass(feature.type)))];
  const isCluster = features.length > 1;
  const clusterClass = layerClasses.length === 1 ? `gis-marker-icon--cluster-${layerClasses[0]}` : 'gis-marker-icon--cluster-mixed';
  return divIcon({
    className: `gis-marker-icon ${isCluster ? `gis-marker-icon--cluster ${clusterClass}` : `gis-marker-icon--${getMarkerStyleClass(features[0])}`}`,
    html: isCluster ? `<span class="gis-marker-cluster">${features.length}</span>` : '<span class="gis-marker-pin"></span>',
    iconSize: isCluster ? [36, 36] : [28, 36],
    iconAnchor: isCluster ? [18, 18] : [14, 34],
  });
}

function createLocationIcon() {
  return divIcon({
    className: 'gis-current-location-icon',
    html: '<span></span>',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

function groupPointFeatures(features) {
  const groups = new Map();
  for (const feature of features) {
    const position = getPointPosition(feature);
    if (!position) continue;
    const key = position.join(',');
    if (!groups.has(key)) groups.set(key, { key, position, features: [] });
    groups.get(key).features.push(feature);
  }
  return [...groups.values()];
}

function FitFeatures({ features }) {
  const map = useMap();
  useEffect(() => {
    const points = [];
    for (const feature of features) {
      const geometry = normalizeGeometry(feature.geometry);
      if (geometry?.type === 'Point') {
        const position = getPointPosition({ geometry });
        if (position) points.push(position);
      } else if (geometry) {
        for (const polygon of getPolygonCoordinates(geometry)) {
          for (const ring of polygon) {
          for (const point of ring) {
              points.push([point[1], point[0]]);
            }
          }
        }
      }
    }
    const uniquePoints = [...new Map(points.map((point) => [point.join(','), point])).values()];
    if (uniquePoints.length === 1) map.setView(uniquePoints[0], Math.max(map.getZoom(), 12));
    else if (uniquePoints.length > 1) map.fitBounds(uniquePoints, { padding: [24, 24], maxZoom: 12 });
  }, [features, map]);
  return null;
}

function FeatureDetails({ feature }) {
  const properties = sanitizeProperties(feature.properties);
  return (
    <div className="gis-feature-details">
      <div className="gis-feature-details-heading">
        <strong>{feature.name}</strong>
        <span className={`gis-layer-badge gis-layer-badge--${getLayerStyleClass(feature.type)}`}>{feature.type}</span>
      </div>
      {Object.entries(properties).filter(([, value]) => value !== undefined && value !== null && value !== '').map(([key, value]) => (
        <div key={key}>{key}: {String(value)}</div>
      ))}
    </div>
  );
}

function PointFeatureGroup({ group, onSelect }) {
  const [selectedFeatureId, setSelectedFeatureId] = useState(group.features.length === 1 ? group.features[0].id : null);
  const selectedFeature = group.features.find((feature) => feature.id === selectedFeatureId);
  const icon = useMemo(() => createPointIcon(group.features), [group.features]);
  const markerTitle = group.features.length === 1
    ? `${group.features[0].name} (${group.features[0].type})`
    : `${group.features.length} features at this location`;

  return (
    <Marker position={group.position} icon={icon} title={markerTitle} alt={markerTitle}>
      <Popup minWidth={240}>
        <div className="gis-feature-popup">
          {group.features.length > 1 && (
            <>
              <strong>{group.features.length} features at this location</strong>
              <ul className="gis-feature-list">
                {group.features.map((feature, index) => (
                  <li key={feature.id || `${feature.name}-${index}`}>
                    <button
                      type="button"
                      aria-pressed={selectedFeatureId === feature.id}
                      onClick={() => {
                        setSelectedFeatureId(feature.id);
                        onSelect(feature);
                      }}
                    >
                      <span>{feature.name}</span>
                      <span className={`gis-layer-badge gis-layer-badge--${getLayerStyleClass(feature.type)}`}>{feature.type}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {selectedFeature && <FeatureDetails feature={selectedFeature} />}
          {group.features.length === 1 && (
            <button className="button-link" type="button" onClick={() => onSelect(group.features[0])}>View details</button>
          )}
        </div>
      </Popup>
    </Marker>
  );
}

function FeatureLayer({ feature, onSelect }) {
  const geometry = normalizeGeometry(feature.geometry);
  if (geometry?.type === 'Polygon' || geometry?.type === 'MultiPolygon') {
    const positions = getPolygonCoordinates(geometry).map((rings) => rings.map((ring) => ring
      .map(([longitude, latitude]) => [latitude, longitude])));
    const color = feature.type === 'Forest' ? getForestBoundaryColor(feature) : getLayerColor(feature.type);
    return (
      <Polygon
        positions={geometry.type === 'Polygon' ? positions[0] : positions}
        pathOptions={{ color, fillColor: color, fillOpacity: 0.22, weight: 2 }}
        eventHandlers={{ click: () => onSelect(feature) }}
      >
        <Popup>
          <FeatureDetails feature={feature} />
          <button className="button-link" type="button" onClick={() => onSelect(feature)}>View details</button>
        </Popup>
      </Polygon>
    );
  }
  return null;
}

function FeatureZoomController({ request, onResult }) {
  const map = useMap();
  useEffect(() => {
    if (!request) return;
    const geometry = normalizeGeometry(request.geometry);
    if (!geometry) {
      onResult('This feature has no valid geometry to zoom to.');
      return;
    }
    try {
      if (geometry.type === 'Point') {
        const [longitude, latitude] = geometry.coordinates;
        map.setView([latitude, longitude], 16, { animate: true });
      } else {
        const positions = getPolygonCoordinates(geometry).flat(2).map(([longitude, latitude]) => [latitude, longitude]);
        map.fitBounds(positions, { padding: [32, 32], maxZoom: 14, animate: true });
      }
      onResult('');
    } catch {
      onResult('The map could not zoom to this feature.');
    }
  }, [map, onResult, request]);
  return null;
}

function MapController({ controlsRef, layoutKey, onReady, onFullscreenChange }) {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    const fullscreenContainer = container.closest?.('.gis-map-panel') || container;
    const handleFullscreenChange = () => {
      onFullscreenChange(document.fullscreenElement === fullscreenContainer);
      map.invalidateSize?.();
    };
    controlsRef.current = {
      zoomIn: () => map.zoomIn(),
      zoomOut: () => map.zoomOut(),
      reset: () => map.setView(initialMapCenter, 5),
      center: (position) => map.setView(position, Math.max(map.getZoom(), 13), { animate: true }),
      async toggleFullscreen() {
        if (document.fullscreenElement === fullscreenContainer) await document.exitFullscreen();
        else if (fullscreenContainer.requestFullscreen) await fullscreenContainer.requestFullscreen();
        else throw new Error('Fullscreen mode is not available in this browser.');
        map.invalidateSize?.();
      },
    };
    onReady(true);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    const resizeTimer = window.setTimeout(() => map.invalidateSize?.(), 0);
    return () => {
      window.clearTimeout(resizeTimer);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      controlsRef.current = null;
      onReady(false);
    };
  }, [controlsRef, map, onFullscreenChange, onReady]);

  useEffect(() => {
    const resizeTimer = window.setTimeout(() => map.invalidateSize?.(), 0);
    return () => window.clearTimeout(resizeTimer);
  }, [layoutKey, map]);

  return null;
}

function FeatureDetailsPanel({
  feature,
  canEdit,
  canViewWildlife,
  onClose,
  onEdit,
  onZoom,
  onViewWildlifeRecord,
  onViewReport,
  zoomStatus,
  loading,
  error,
}) {
  const [copyStatus, setCopyStatus] = useState('');
  const geometry = useMemo(() => (feature ? normalizeGeometry(feature.geometry) : null), [feature]);
  const geoJsonText = useMemo(() => (feature ? getGeoJsonText(feature) : null), [feature]);
  const coordinates = useMemo(() => (geometry ? getFeatureCoordinates(geometry) : null), [geometry]);
  const properties = useMemo(() => (feature ? sanitizeProperties(feature.properties) : {}), [feature]);
  const boundaryAreaHectares = useMemo(
    () => (feature?.type === 'Forest' && geometry ? getGeometryAreaHectares(geometry) : null),
    [feature, geometry]
  );
  const sourceRecord = feature ? getSourceRecord(feature) : null;
  const sourceDetails = sourceRecord
    ? Object.entries(sanitizeProperties(sourceRecord)).filter(([key, value]) => key !== 'kind' && value !== undefined && value !== null && value !== '')
    : [];
  const visibleProperties = Object.entries(properties).filter(([, value]) => value !== undefined && value !== null && value !== '');
  const canEditFeature = Boolean(canEdit && sourceRecord?.kind === 'GISFeature' && sourceRecord.id);
  const canOpenWildlifeRecord = Boolean(
    canViewWildlife && sourceRecord?.kind === 'WildlifeRecord' && isMongoId(sourceRecord.id)
  );
  const canOpenWildlifeReport = Boolean(canOpenWildlifeRecord && isMongoId(sourceRecord.reportId));

  useEffect(() => {
    setCopyStatus('');
  }, [feature?.id]);

  const copyGeoJson = async () => {
    if (!geoJsonText) {
      setCopyStatus('GeoJSON is invalid or unavailable; nothing was copied.');
      return;
    }
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable');
      await navigator.clipboard.writeText(geoJsonText);
      setCopyStatus('GeoJSON copied.');
    } catch {
      setCopyStatus('Could not copy GeoJSON. Check browser clipboard permissions and try again.');
    }
  };

  const zoomToFeature = () => {
    onZoom(feature);
  };

  return (
    <section className="panel gis-feature-details-panel" aria-label="Feature details">
      <div className="gis-feature-details-panel-heading">
        <div><p className="eyebrow">Selected map feature</p><h2>{feature?.name || 'Feature details'}</h2></div>
        {feature && <button className="button button-secondary" type="button" onClick={onClose}>Close details</button>}
      </div>
      {!feature && loading ? (
        <p className="loading-inline" role="status">Loading map features…</p>
      ) : !feature && error ? (
        <p className="alert alert-error" role="alert">Map features unavailable: {error}</p>
      ) : !feature ? (
        <p className="empty-state">Select a feature from a map marker popup to view its details and quick actions.</p>
      ) : (
        <>
          <div className="gis-feature-actions">
            <button className="button button-primary" type="button" onClick={zoomToFeature} disabled={!geometry}>Zoom to location</button>
            {canEditFeature && <button className="button button-secondary" type="button" onClick={() => onEdit(feature)}>Edit GIS feature</button>}
            {canOpenWildlifeRecord && <button className="button button-secondary" type="button" onClick={() => onViewWildlifeRecord(sourceRecord)}>View Wildlife Record</button>}
            {canOpenWildlifeReport && <button className="button button-secondary" type="button" onClick={() => onViewReport(sourceRecord)}>View Report</button>}
          </div>
          {zoomStatus && <p className={zoomStatus.startsWith('This') || zoomStatus.startsWith('The map') ? 'alert alert-error' : 'loading-inline'} role="status">{zoomStatus}</p>}
          {!geometry && <p className="alert alert-error" role="alert">Feature geometry is missing or invalid. Expected a GeoJSON Point, Polygon, or MultiPolygon with valid coordinates.</p>}
          <dl className="gis-feature-metadata">
            <div><dt>Layer type</dt><dd>{feature.type || 'Unavailable'}</dd></div>
            <div><dt>Geometry type</dt><dd>{geometry?.type || 'Invalid geometry'}</dd></div>
            {coordinates && (
              <>
                <div><dt>{coordinates.label} latitude</dt><dd>{coordinates.latitude.toFixed(6)}</dd></div>
                <div><dt>{coordinates.label} longitude</dt><dd>{coordinates.longitude.toFixed(6)}</dd></div>
              </>
            )}
            {boundaryAreaHectares !== null && (
              <div><dt>Calculated boundary area</dt><dd>{boundaryAreaHectares.toLocaleString(undefined, { maximumFractionDigits: 2 })} ha</dd></div>
            )}
          </dl>
          <div className="gis-feature-detail-columns">
            <section>
              <h3>Properties</h3>
              {visibleProperties.length
                ? <dl className="gis-feature-properties">{visibleProperties.map(([key, value]) => (
                  <div key={key}><dt>{key}</dt><dd>{formatFeatureValue(value)}</dd></div>
                ))}</dl>
                : <p className="empty-state">No additional properties.</p>}
            </section>
            <section>
              <h3>Source record</h3>
              {sourceRecord
                ? <dl className="gis-feature-properties">
                  <div><dt>Record type</dt><dd>{sourceRecord.kind || 'Unavailable'}</dd></div>
                  {sourceDetails.map(([key, value]) => (
                    <div key={key}><dt>{getSourceFieldLabel(sourceRecord.kind, key)}</dt><dd>{formatFeatureValue(value)}</dd></div>
                  ))}
                </dl>
                : <p className="empty-state">Source record information is unavailable.</p>}
            </section>
          </div>
          <details className="gis-feature-export">
            <summary>Export feature data</summary>
            {geoJsonText ? (
              <>
                <p>Copy a validated GeoJSON feature for use in external tools.</p>
                <button className="button button-secondary" type="button" onClick={copyGeoJson}>Copy GeoJSON</button>
              </>
            ) : <p className="alert alert-error" role="alert">GeoJSON geometry is invalid or unavailable.</p>}
            {copyStatus && <p role="status">{copyStatus}</p>}
          </details>
        </>
      )}
    </section>
  );
}

function PolygonDrawingController({ active, onPoint }) {
  useMapEvents({
    click(event) {
      if (active) onPoint([event.latlng.lng, event.latlng.lat]);
    },
  });
  return null;
}

function GISMap() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [features, setFeatures] = useState([]);
  const [selectedFeature, setSelectedFeature] = useState(null);
  const [zoomRequest, setZoomRequest] = useState(null);
  const [zoomStatus, setZoomStatus] = useState('');
  const [storedFeatures, setStoredFeatures] = useState({ items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 });
  const [storedFeaturesError, setStoredFeaturesError] = useState('');
  const [featureFormError, setFeatureFormError] = useState('');
  const [featurePage, setFeaturePage] = useState(1);
  const [featurePageSize, setFeaturePageSize] = useState(20);
  const [featureForm, setFeatureForm] = useState(emptyFeatureForm);
  const [editingFeatureId, setEditingFeatureId] = useState(null);
  const [drawingPolygon, setDrawingPolygon] = useState(false);
  const [drawingVertices, setDrawingVertices] = useState([]);
  const [storedLoading, setStoredLoading] = useState(true);
  const [savingFeature, setSavingFeature] = useState(false);
  const [query, setQuery] = useState({ q: '', latitude: '', longitude: '', radiusKm: '50' });
  const [filters, setFilters] = useState(query);
  const [visibleLayerIds, setVisibleLayerIds] = useState(mapLayers.map((layer) => layer.id));
  const [featureFilters, setFeatureFilters] = useState({
    forestStatus: '',
    forestClass: '',
    reportType: '',
    species: '',
    inspectionStatus: '',
    incidentType: '',
  });
  const [layerPanelCollapsed, setLayerPanelCollapsed] = useState(false);
  const [baseMapId, setBaseMapId] = useState('osm');
  const [providerState, setProviderState] = useState(loadProviderConfig);
  const [tileErrors, setTileErrors] = useState([]);
  const [providerConfigOpen, setProviderConfigOpen] = useState(false);
  const [providerConfigTarget, setProviderConfigTarget] = useState('satellite');
  const [providerConfigDraft, setProviderConfigDraft] = useState(null);
  const [providerConfigError, setProviderConfigError] = useState('');
  const [providerConfigNotice, setProviderConfigNotice] = useState('');
  const [mapActionError, setMapActionError] = useState('');
  const [mapReady, setMapReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [currentLocation, setCurrentLocation] = useState(null);
  const [manualLocation, setManualLocation] = useState(null);
  const [locationError, setLocationError] = useState('');
  const mapControlsRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const featureEditorRef = useRef(null);
  const activeBaseMapIdRef = useRef('osm');
  const failedTileProvidersRef = useRef(new Set());
  const canEditGISFeatures = gisEditRoles.includes(user?.role);
  const canViewWildlife = wildlifeReadRoles.includes(user?.role);
  const canConfigureProviders = user?.role === 'Admin';
  const baseMaps = useMemo(() => getBaseMaps(providerState.config), [providerState.config]);
  const activeBaseMap = baseMaps.find((baseMap) => baseMap.id === baseMapId) || baseMaps[0];
  const queryString = useMemo(() => new URLSearchParams(
    Object.entries(filters).filter(([, value]) => value !== '')
  ).toString(), [filters]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get(`/gis/layers?${queryString}`);
      setFeatures(response.items);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [queryString]);

  const loadStoredFeatures = useCallback(async () => {
    setStoredLoading(true);
    setStoredFeaturesError('');
    try {
      setStoredFeatures(await api.get(`/gis/features?page=${featurePage}&pageSize=${featurePageSize}&sortBy=name&order=asc`));
    } catch (requestError) {
      setStoredFeaturesError(requestError.message);
    } finally {
      setStoredLoading(false);
    }
  }, [featurePage, featurePageSize]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    loadStoredFeatures();
  }, [loadStoredFeatures]);

  useEffect(() => {
    if (editingFeatureId) featureEditorRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [editingFeatureId]);

  const visibleFeatures = useMemo(
    () => features.filter((feature) => {
      if (!visibleLayerIds.includes(getFeatureLayerId(feature))) return false;
      if (feature.type === 'Forest') {
        if (featureFilters.forestStatus && getFeatureValue(feature, 'status') !== featureFilters.forestStatus) return false;
        const forestClass = getFeatureValue(feature, 'forestClass') || getFeatureValue(feature, 'forestType');
        if (featureFilters.forestClass && forestClass !== featureFilters.forestClass) return false;
      }
      if (feature.type === 'Wildlife') {
        if (featureFilters.reportType && getFeatureValue(feature, 'reportType') !== featureFilters.reportType) return false;
        const species = getFeatureValue(feature, 'speciesName') || feature.name;
        if (featureFilters.species && species !== featureFilters.species) return false;
        if (featureFilters.incidentType && getFeatureValue(feature, 'reportType') !== featureFilters.incidentType) return false;
      }
      if (feature.type === 'Inspection') {
        if (featureFilters.inspectionStatus && getFeatureValue(feature, 'status') !== featureFilters.inspectionStatus) return false;
        if (featureFilters.incidentType && getFeatureValue(feature, 'incidentType') !== featureFilters.incidentType) return false;
      }
      return true;
    }),
    [featureFilters, features, visibleLayerIds]
  );
  useEffect(() => {
    if (selectedFeature && !visibleFeatures.some((feature) => feature.id === selectedFeature.id)) {
      setSelectedFeature(null);
      setZoomStatus('');
    }
  }, [selectedFeature, visibleFeatures]);
  const pointGroups = useMemo(() => groupPointFeatures(visibleFeatures), [visibleFeatures]);
  const polygonFeatures = useMemo(
    () => visibleFeatures.filter((feature) => ['Polygon', 'MultiPolygon'].includes(feature.geometry?.type)),
    [visibleFeatures]
  );
  const layerCounts = useMemo(() => mapLayers.reduce((counts, layer) => {
    counts[layer.id] = features.filter((feature) => getFeatureLayerId(feature) === layer.id).length;
    return counts;
  }, {}), [features]);
  const filterOptions = useMemo(() => ({
    forestClasses: [...new Set(features.filter((feature) => feature.type === 'Forest')
      .map((feature) => getFeatureValue(feature, 'forestClass') || getFeatureValue(feature, 'forestType'))
      .filter(Boolean))].sort(),
    reportTypes: [...new Set(features.filter((feature) => feature.type === 'Wildlife')
      .map((feature) => getFeatureValue(feature, 'reportType')).filter(Boolean))].sort(),
    species: [...new Set(features.filter((feature) => feature.type === 'Wildlife')
      .map((feature) => getFeatureValue(feature, 'speciesName') || feature.name).filter(Boolean))].sort(),
    inspectionStatuses: [...new Set(features.filter((feature) => feature.type === 'Inspection')
      .map((feature) => getFeatureValue(feature, 'status')).filter(Boolean))].sort(),
    incidentTypes: [...new Set(features.flatMap((feature) => {
      if (feature.type === 'Inspection' && getFeatureValue(feature, 'incidentType') && getFeatureValue(feature, 'incidentType') !== 'None') {
        return [getFeatureValue(feature, 'incidentType')];
      }
      if (feature.type === 'Wildlife' && ['Conflict', 'Incident'].includes(getFeatureValue(feature, 'reportType'))) {
        return [getFeatureValue(feature, 'reportType')];
      }
      return [];
    }))].sort(),
  }), [features]);
  const currentLocationIcon = useMemo(createLocationIcon, []);
  const handleMapReady = useCallback((ready) => setMapReady(ready), []);
  const handleFullscreenChange = useCallback((isFullscreen) => setFullscreen(isFullscreen), []);

  const submitSearch = (event) => {
    event.preventDefault();
    const hasLatitude = query.latitude.trim() !== '';
    const hasLongitude = query.longitude.trim() !== '';
    if (hasLatitude !== hasLongitude) {
      setError('Enter both latitude and longitude to search around a location.');
      return;
    }
    if (hasLatitude && hasLongitude) {
      const latitude = Number(query.latitude);
      const longitude = Number(query.longitude);
      if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
        || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        setError('Enter a valid latitude and longitude within geographic ranges.');
        return;
      }
      setManualLocation([latitude, longitude]);
      mapControlsRef.current?.center([latitude, longitude]);
    } else {
      setManualLocation(null);
    }
    setError('');
    setFilters(query);
  };
  const toggleLayer = (layerId) => {
    setVisibleLayerIds((current) => current.includes(layerId)
      ? current.filter((value) => value !== layerId)
      : [...current, layerId]);
  };
  const selectFeature = (feature) => {
    setSelectedFeature(feature);
    setZoomStatus('');
    setZoomRequest({ id: feature.id, geometry: feature.geometry });
  };
  const requestFeatureZoom = (feature) => {
    setZoomStatus('');
    setZoomRequest({ id: feature.id, geometry: feature.geometry });
  };
  const resetSearch = () => {
    const reset = { q: '', latitude: '', longitude: '', radiusKm: '50' };
    setQuery(reset);
    setFilters(reset);
    setManualLocation(null);
    setFeatureFilters({
      forestStatus: '',
      forestClass: '',
      reportType: '',
      species: '',
      inspectionStatus: '',
      incidentType: '',
    });
  };
  const locateCurrentPosition = () => {
    setLocationError('');
    if (!navigator.geolocation) {
      setLocationError('Location is not available in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const position = [coords.latitude, coords.longitude];
        setCurrentLocation(position);
        mapControlsRef.current?.center(position);
      },
      (geolocationError) => {
        if (geolocationError.code === 1) {
          setLocationError('Location permission was denied. Allow location access in your browser to use this feature.');
        } else if (geolocationError.code === 2) {
          setLocationError('Your current location could not be determined.');
        } else {
          setLocationError('Location request timed out. Try again when location services are available.');
        }
      },
      { enableHighAccuracy: false, maximumAge: 60000, timeout: 10000 }
    );
  };
  const selectBaseMap = (nextBaseMapId) => {
    activeBaseMapIdRef.current = nextBaseMapId;
    failedTileProvidersRef.current.clear();
    setTileErrors([]);
    setBaseMapId(nextBaseMapId);
  };
  const handleTileError = useCallback((mapId, provider) => {
    if (activeBaseMapIdRef.current !== mapId || failedTileProvidersRef.current.has(provider)) return;
    failedTileProvidersRef.current.add(provider);
    setTileErrors((current) => [...current, provider]);
  }, []);
  const openProviderConfiguration = () => {
    const target = baseMapId === 'osm' ? 'satellite' : baseMapId;
    setProviderConfigTarget(target);
    setProviderConfigDraft(getBaseMapConfigDraft(target, providerState.config));
    setProviderConfigError('');
    setProviderConfigNotice('');
    setProviderConfigOpen(true);
  };
  const changeProviderConfigTarget = (event) => {
    const target = event.target.value;
    setProviderConfigTarget(target);
    setProviderConfigDraft(getBaseMapConfigDraft(target, providerState.config));
    setProviderConfigError('');
  };
  const saveProviderConfiguration = (event) => {
    event.preventDefault();
    const trimmedDraft = {
      url: providerConfigDraft.url.trim(),
      attribution: providerConfigDraft.attribution.trim(),
      overlayUrl: providerConfigDraft.overlayUrl?.trim() || '',
      overlayAttribution: providerConfigDraft.overlayAttribution?.trim() || '',
    };
    const validationErrors = [];
    if (!isValidTileUrl(trimmedDraft.url)) {
      validationErrors.push('Enter an HTTPS tile URL containing {z}, {x}, and {y}. Query parameters and API keys are not supported.');
    }
    if (!isValidAttribution(trimmedDraft.attribution)) {
      validationErrors.push('Enter plain-text attribution (maximum 500 characters).');
    }
    if (providerConfigTarget === 'hybrid') {
      if (!isValidTileUrl(trimmedDraft.overlayUrl)) {
        validationErrors.push('Enter a valid HTTPS reference-overlay tile URL containing {z}, {x}, and {y}.');
      }
      if (!isValidAttribution(trimmedDraft.overlayAttribution)) {
        validationErrors.push('Enter plain-text reference-overlay attribution (maximum 500 characters).');
      }
    }
    if (validationErrors.length) {
      setProviderConfigError(validationErrors.join(' '));
      setProviderConfigNotice('');
      return;
    }
    const nextConfig = {
      ...providerState.config,
      [providerConfigTarget]: providerConfigTarget === 'hybrid'
        ? {
          imagery: { url: trimmedDraft.url, attribution: trimmedDraft.attribution },
          overlay: { url: trimmedDraft.overlayUrl, attribution: trimmedDraft.overlayAttribution },
        }
        : { url: trimmedDraft.url, attribution: trimmedDraft.attribution },
    };
    try {
      window.localStorage.setItem(providerConfigStorageKey, JSON.stringify(nextConfig));
    } catch {
      setProviderConfigError('Provider settings could not be saved in this browser. Check local storage permissions and try again.');
      setProviderConfigNotice('');
      return;
    }
    setProviderState((current) => ({ ...current, config: nextConfig }));
    setProviderConfigError('');
    setProviderConfigNotice('Provider settings saved in this browser and applied immediately.');
    selectBaseMap(providerConfigTarget);
  };
  const resetProviderConfiguration = () => {
    try {
      window.localStorage.removeItem(providerConfigStorageKey);
    } catch {
      setProviderConfigError('Saved provider settings could not be cleared from this browser.');
      setProviderConfigNotice('');
      return;
    }
    const environment = getEnvironmentProviderConfig();
    setProviderState(environment);
    setProviderConfigDraft(getBaseMapConfigDraft(providerConfigTarget, environment.config));
    setProviderConfigError('');
    setProviderConfigNotice('Built-in and valid environment provider settings were restored.');
    selectBaseMap(providerConfigTarget);
  };
  const toggleFullscreen = async () => {
    setMapActionError('');
    try {
      await mapControlsRef.current?.toggleFullscreen();
    } catch (fullscreenError) {
      setMapActionError(fullscreenError.message);
    }
  };

  const addPolygonVertex = useCallback((coordinates) => {
    setDrawingVertices((current) => [...current, coordinates]);
  }, []);
  const startPolygonDrawing = () => {
    setFeatureFormError('');
    setDrawingVertices([]);
    setDrawingPolygon(true);
    document.querySelector('.gis-map-panel')?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  };
  const cancelPolygonDrawing = () => {
    setDrawingPolygon(false);
    setDrawingVertices([]);
  };
  const finishPolygonDrawing = () => {
    let ring;
    try {
      ring = closeGeometryRing(drawingVertices, 'Polygon');
    } catch (drawingError) {
      setFeatureFormError(drawingError.message);
      return;
    }
    setFeatureForm((current) => {
      const polygons = current.geometryType === 'Polygon'
        ? [[ring, ...(current.polygons[0]?.slice(1) || [])]]
        : [...current.polygons, [ring]];
      return { ...current, polygons };
    });
    setDrawingPolygon(false);
    setDrawingVertices([]);
    setFeatureFormError('');
  };
  const changeFeatureGeometryType = (geometryType) => {
    setFeatureForm((current) => ({
      ...current,
      geometryType,
      latitude: '',
      longitude: '',
      polygons: [],
    }));
    setDrawingPolygon(false);
    setDrawingVertices([]);
    setFeatureFormError('');
  };
  const resetFeatureForm = () => {
    setFeatureForm(emptyFeatureForm);
    setEditingFeatureId(null);
    setDrawingPolygon(false);
    setDrawingVertices([]);
    setFeatureFormError('');
  };
  const updatePropertyRow = (index, updates) => {
    setFeatureForm((current) => ({
      ...current,
      properties: current.properties.map((property, propertyIndex) => (
        propertyIndex === index ? { ...property, ...updates } : property
      )),
    }));
  };

  const submitFeature = async (event) => {
    event.preventDefault();
    setFeatureFormError('');
    let geometry;
    let properties;
    try {
      geometry = createFeatureGeometry(featureForm);
      properties = createFeatureProperties(featureForm.properties);
    } catch (validationError) {
      setFeatureFormError(validationError.message);
      return;
    }
    const payload = { name: featureForm.name, type: featureForm.type, geometry, properties };
    setSavingFeature(true);
    try {
      if (editingFeatureId) await api.patch(`/gis/features/${editingFeatureId}`, payload);
      else await api.post('/gis/features', payload);
      resetFeatureForm();
      if (!editingFeatureId && featurePage !== 1) {
        setFeaturePage(1);
        await load();
      } else {
        await Promise.all([load(), loadStoredFeatures()]);
      }
    } catch (requestError) {
      setFeatureFormError(requestError.message);
    } finally {
      setSavingFeature(false);
    }
  };

  const editFeature = (feature) => {
    const geometryFields = getGeometryFormFields(feature.geometry);
    if (!geometryFields) {
      resetFeatureForm();
      setFeatureFormError('This GIS feature has invalid geometry and cannot be edited.');
      return;
    }
    let properties;
    try {
      properties = getPropertyFormRows(feature.properties || {});
    } catch (validationError) {
      resetFeatureForm();
      setFeatureFormError(validationError.message);
      return;
    }
    setFeatureForm({
      name: feature.name || '',
      type: feature.type || 'Other',
      ...geometryFields,
      properties,
    });
    setEditingFeatureId(feature._id);
    setDrawingPolygon(false);
    setDrawingVertices([]);
    setFeatureFormError('');
  };

  const editSelectedFeature = (feature) => {
    if (!canEditGISFeatures || feature.sourceRecord?.kind !== 'GISFeature' || !feature.sourceRecord.id) return;
    editFeature({ ...feature, _id: feature.sourceRecord.id });
    setSelectedFeature(null);
  };

  const viewWildlifeRecord = (sourceRecord) => {
    if (!canViewWildlife || sourceRecord?.kind !== 'WildlifeRecord' || !isMongoId(sourceRecord.id)) return;
    navigate(`/wildlife?recordId=${encodeURIComponent(sourceRecord.id)}`);
  };
  const viewWildlifeReport = (sourceRecord) => {
    if (!canViewWildlife || sourceRecord?.kind !== 'WildlifeRecord'
      || !isMongoId(sourceRecord.id) || !isMongoId(sourceRecord.reportId)) return;
    const params = new URLSearchParams({
      recordId: sourceRecord.id,
      reportId: sourceRecord.reportId,
    });
    navigate(`/wildlife?${params.toString()}`);
  };

  const deleteFeature = async (feature) => {
    if (!window.confirm(`Delete GIS feature "${feature.name}"?`)) return;
    setFeatureFormError('');
    try {
      await api.delete(`/gis/features/${feature._id}`);
      await Promise.all([load(), loadStoredFeatures()]);
    } catch (requestError) {
      setFeatureFormError(requestError.message);
    }
  };

  const draftPolygonPositions = featureForm.polygons.map((polygon) => polygon.map((ring) => (
    ring.map(([longitude, latitude]) => [latitude, longitude])
  )));
  const drawingRing = drawingVertices.map(([longitude, latitude]) => [latitude, longitude]);
  const drawingPolygonPositions = drawingRing.length >= 3
    ? [[...drawingRing, drawingRing[0]]]
    : null;

  return (
    <div>
      <div className="page-heading"><div><p className="eyebrow">Geospatial</p><h1>GIS Map Integration</h1></div></div>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <form className="panel map-search" onSubmit={submitSearch}>
        <label>Search forests and locations<input value={query.q} onChange={(event) => setQuery({ ...query, q: event.target.value })} placeholder="Forest, species, inspection, or place" /></label>
        <label>Center latitude<input type="number" min="-90" max="90" step="any" value={query.latitude} onChange={(event) => setQuery({ ...query, latitude: event.target.value })} /></label>
        <label>Center longitude<input type="number" min="-180" max="180" step="any" value={query.longitude} onChange={(event) => setQuery({ ...query, longitude: event.target.value })} /></label>
        <label>Radius (km)<input type="number" min="1" max="5000" value={query.radiusKm} onChange={(event) => setQuery({ ...query, radiusKm: event.target.value })} /></label>
        <div className="form-actions"><button className="button button-primary" type="submit">Search map</button><button className="button button-secondary" type="button" onClick={resetSearch}>Reset</button></div>
      </form>
      <section className="panel gis-filter-panel" aria-label="GIS feature filters">
        <div className="gis-filter-heading"><strong>Filter mapped records</strong><span>Filters apply to records available to your role.</span></div>
        <label>Forest status<select value={featureFilters.forestStatus} onChange={(event) => setFeatureFilters({ ...featureFilters, forestStatus: event.target.value })}><option value="">All statuses</option><option>Healthy</option><option>At Risk</option><option>Critical</option></select></label>
        <label>Forest classification<select value={featureFilters.forestClass} onChange={(event) => setFeatureFilters({ ...featureFilters, forestClass: event.target.value })}><option value="">All classifications</option>{filterOptions.forestClasses.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label>Wildlife report type<select value={featureFilters.reportType} onChange={(event) => setFeatureFilters({ ...featureFilters, reportType: event.target.value })}><option value="">All report types</option>{filterOptions.reportTypes.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label>Species<select value={featureFilters.species} onChange={(event) => setFeatureFilters({ ...featureFilters, species: event.target.value })}><option value="">All species</option>{filterOptions.species.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label>Inspection status<select value={featureFilters.inspectionStatus} onChange={(event) => setFeatureFilters({ ...featureFilters, inspectionStatus: event.target.value })}><option value="">All statuses</option>{filterOptions.inspectionStatuses.map((value) => <option key={value}>{value}</option>)}</select></label>
        <label>Incident type<select value={featureFilters.incidentType} onChange={(event) => setFeatureFilters({ ...featureFilters, incidentType: event.target.value })}><option value="">All incident types</option>{filterOptions.incidentTypes.map((value) => <option key={value}>{value}</option>)}</select></label>
      </section>
      {loading && <p className="loading-inline" role="status">Loading map data…</p>}
      {!loading && !error && !visibleFeatures.length && <p className="empty-state">No mapped records match the current search and layers.</p>}
      <section className={`gis-map-workspace${layerPanelCollapsed ? ' gis-layers-collapsed' : ''}`} aria-label="GIS map workspace">
        {!layerPanelCollapsed && (
          <aside className="panel gis-layer-panel" aria-label="Map layers and legend">
            <div className="gis-layer-panel-heading">
              <div><p className="eyebrow">Map contents</p><h2>Layers</h2></div>
              <button className="button button-secondary gis-collapse-layers" type="button" onClick={() => setLayerPanelCollapsed(true)}>Hide layers</button>
            </div>
            <div className="gis-layer-list">
              {mapLayers.map((layer) => (
                <label key={layer.id} className="gis-layer-option">
                  <input type="checkbox" checked={visibleLayerIds.includes(layer.id)} onChange={() => toggleLayer(layer.id)} />
                  <span className="gis-legend-swatch" style={{ backgroundColor: layer.color }} aria-hidden="true" />
                  <span className="gis-layer-label">{layer.label}</span>
                  <span className="gis-layer-count" aria-hidden="true">{layerCounts[layer.id] || 0}</span>
                </label>
              ))}
            </div>
            <div className="gis-legend-section">
              <h3>Forest condition</h3>
              <div><span className="gis-legend-swatch gis-status-healthy" />Healthy</div>
              <div><span className="gis-legend-swatch gis-status-risk" />At Risk</div>
              <div><span className="gis-legend-swatch gis-status-critical" />Critical</div>
            </div>
            <div className="gis-layer-panel-footer">
              {visibleFeatures.length} visible map feature{visibleFeatures.length === 1 ? '' : 's'}
            </div>
          </aside>
        )}
        <div className="gis-map-column">
          <div className="panel gis-map-toolbar" aria-label="Map controls">
            <button
              className="button button-secondary gis-show-layers"
              type="button"
              onClick={() => setLayerPanelCollapsed(false)}
              aria-expanded={!layerPanelCollapsed}
            >
              {layerPanelCollapsed ? 'Show layers' : 'Layers'}
            </button>
            <label className="gis-basemap-control">Base map
              <select value={baseMapId} onChange={(event) => selectBaseMap(event.target.value)}>
                {baseMaps.map((baseMap) => (
                  <option key={baseMap.id} value={baseMap.id}>{baseMap.label}</option>
                ))}
              </select>
            </label>
            {canConfigureProviders && (
              <button className="button button-secondary" type="button" onClick={openProviderConfiguration}>
                Configure providers
              </button>
            )}
            <div className="gis-map-actions">
              <button className="button button-secondary" type="button" onClick={() => mapControlsRef.current?.zoomIn()} disabled={!mapReady} aria-label="Zoom in">+</button>
              <button className="button button-secondary" type="button" onClick={() => mapControlsRef.current?.zoomOut()} disabled={!mapReady} aria-label="Zoom out">−</button>
              <button className="button button-secondary" type="button" onClick={() => mapControlsRef.current?.reset()} disabled={!mapReady}>Reset view</button>
              <button className="button button-secondary" type="button" onClick={locateCurrentPosition} disabled={!mapReady}>Current location</button>
              <button className="button button-secondary" type="button" onClick={toggleFullscreen} disabled={!mapReady}>{fullscreen ? 'Exit fullscreen' : 'Fullscreen'}</button>
            </div>
          </div>
          <p className="gis-provider-note">OpenStreetMap is the default fallback. Satellite, Terrain, and Hybrid use public tile services; attribution is shown on the map.</p>
          {providerState.warnings.map((warning) => <p key={warning} className="alert alert-error" role="alert">{warning}</p>)}
          {tileErrors.length > 0 && (
            <div className="alert alert-error gis-tile-error" role="alert">
              <span>
                Some tiles from {tileErrors.join(' and ')} failed to load. This may be temporary; the selected provider remains active and GIS features are unaffected.
              </span>
              {baseMapId !== 'osm' && (
                <button className="button button-secondary" type="button" onClick={() => selectBaseMap('osm')}>
                  Switch to OpenStreetMap
                </button>
              )}
            </div>
          )}
          {mapActionError && <p className="alert alert-error" role="alert">{mapActionError}</p>}
          {locationError && <p className="alert alert-error" role="alert">{locationError}</p>}
          {canConfigureProviders && providerConfigOpen && providerConfigDraft && (
            <form className="panel gis-provider-config" onSubmit={saveProviderConfiguration}>
              <div className="gis-provider-config-heading">
                <div>
                  <h3>Configure public tile providers</h3>
                  <p>Settings are saved only in this browser. For deployment-wide defaults, use the frontend environment variables and restart the frontend development server after changes.</p>
                </div>
                <button className="button button-secondary" type="button" onClick={() => setProviderConfigOpen(false)}>Close</button>
              </div>
              <label>Provider
                <select value={providerConfigTarget} onChange={changeProviderConfigTarget}>
                  <option value="satellite">Satellite imagery</option>
                  <option value="terrain">Terrain</option>
                  <option value="hybrid">Hybrid imagery and reference overlay</option>
                </select>
              </label>
              {providerConfigTarget === 'hybrid' ? (
                <div className="gis-provider-config-fields">
                  <label>Imagery tile URL
                    <input value={providerConfigDraft.url} onChange={(event) => setProviderConfigDraft({ ...providerConfigDraft, url: event.target.value })} />
                  </label>
                  <label>Imagery attribution
                    <input value={providerConfigDraft.attribution} onChange={(event) => setProviderConfigDraft({ ...providerConfigDraft, attribution: event.target.value })} />
                  </label>
                  <label>Reference overlay tile URL
                    <input value={providerConfigDraft.overlayUrl} onChange={(event) => setProviderConfigDraft({ ...providerConfigDraft, overlayUrl: event.target.value })} />
                  </label>
                  <label>Reference overlay attribution
                    <input value={providerConfigDraft.overlayAttribution} onChange={(event) => setProviderConfigDraft({ ...providerConfigDraft, overlayAttribution: event.target.value })} />
                  </label>
                </div>
              ) : (
                <div className="gis-provider-config-fields">
                  <label>Tile URL
                    <input value={providerConfigDraft.url} onChange={(event) => setProviderConfigDraft({ ...providerConfigDraft, url: event.target.value })} />
                  </label>
                  <label>Attribution
                    <input value={providerConfigDraft.attribution} onChange={(event) => setProviderConfigDraft({ ...providerConfigDraft, attribution: event.target.value })} />
                  </label>
                </div>
              )}
              <p className="gis-provider-config-hint">Use HTTPS with {'{z}'}, {'{x}'}, and {'{y}'} tile placeholders. Query parameters/API keys and HTML attribution are rejected; never enter a secret here.</p>
              {providerConfigError && <p className="alert alert-error" role="alert">{providerConfigError}</p>}
              {providerConfigNotice && <p className="gis-provider-config-notice" role="status">{providerConfigNotice}</p>}
              <div className="form-actions">
                <button className="button button-primary" type="submit">Save and use provider</button>
                <button className="button button-secondary" type="button" onClick={resetProviderConfiguration}>Restore defaults</button>
              </div>
            </form>
          )}
          {currentLocation && (
            <p className="gis-location-readout" role="status">
              Current location: {currentLocation[0].toFixed(6)}, {currentLocation[1].toFixed(6)}
            </p>
          )}
          {manualLocation && (
            <p className="gis-location-readout" role="status">
              Search center: {manualLocation[0].toFixed(6)}, {manualLocation[1].toFixed(6)}
            </p>
          )}
          <div className="map-panel gis-map-panel">
            {fullscreen && (
              <button
                className="button button-secondary gis-fullscreen-exit"
                type="button"
                onClick={toggleFullscreen}
              >
                Exit fullscreen
              </button>
            )}
            {drawingPolygon && (
              <div className="gis-map-drawing-controls" role="group" aria-label="Polygon drawing controls">
                <span>{drawingVertices.length} boundary point{drawingVertices.length === 1 ? '' : 's'} added</span>
                <button className="button button-primary" type="button" onClick={finishPolygonDrawing} disabled={drawingVertices.length < 3}>Finish polygon</button>
                <button className="button button-secondary" type="button" onClick={cancelPolygonDrawing}>Cancel drawing</button>
              </div>
            )}
            <MapContainer
              center={initialMapCenter}
              zoom={5}
              scrollWheelZoom
              lang="en"
              className={drawingPolygon ? 'gis-map-drawing-active' : undefined}
            >
              {activeBaseMap.layers.map((baseLayer, index) => (
                <TileLayer
                  key={`${activeBaseMap.id}-${baseLayer.id}-${baseLayer.url}`}
                  attribution={baseLayer.attribution}
                  url={baseLayer.url}
                  pane="tilePane"
                  zIndex={200 + index}
                  opacity={baseLayer.opacity ?? 1}
                  eventHandlers={{ tileerror: () => handleTileError(baseMapId, baseLayer.provider) }}
                />
              ))}
              <MapController
                controlsRef={mapControlsRef}
                layoutKey={layerPanelCollapsed}
                onReady={handleMapReady}
                onFullscreenChange={handleFullscreenChange}
              />
              <PolygonDrawingController active={drawingPolygon} onPoint={addPolygonVertex} />
              <FitFeatures features={visibleFeatures} />
              <FeatureZoomController request={zoomRequest} onResult={setZoomStatus} />
              {pointGroups.map((group) => <PointFeatureGroup key={group.key} group={group} onSelect={selectFeature} />)}
              {polygonFeatures.map((feature) => <FeatureLayer key={feature.id} feature={feature} onSelect={selectFeature} />)}
              {draftPolygonPositions.map((positions, index) => (
                <Polygon
                  key={`gis-draft-polygon-${index}`}
                  positions={positions}
                  pathOptions={{ color: 'var(--color-primary)', fillOpacity: 0.12, dashArray: '6 6' }}
                  interactive={false}
                />
              ))}
              {drawingPolygonPositions && (
                <Polygon
                  positions={drawingPolygonPositions}
                  pathOptions={{ color: 'var(--color-primary)', fillOpacity: 0.12, dashArray: '6 6' }}
                  interactive={false}
                />
              )}
              {currentLocation && (
                <Marker position={currentLocation} icon={currentLocationIcon} title="Current location" alt="Current location">
                  <Popup>Current location: {currentLocation[0].toFixed(6)}, {currentLocation[1].toFixed(6)}</Popup>
                </Marker>
              )}
              {manualLocation && (
                <Marker position={manualLocation} icon={currentLocationIcon} title="Search center" alt="Search center">
                  <Popup>Search center: {manualLocation[0].toFixed(6)}, {manualLocation[1].toFixed(6)}</Popup>
                </Marker>
              )}
            </MapContainer>
          </div>
        </div>
      </section>
      <FeatureDetailsPanel
        feature={selectedFeature}
        canEdit={canEditGISFeatures}
        canViewWildlife={canViewWildlife}
        onClose={() => {
          setSelectedFeature(null);
          setZoomStatus('');
        }}
        onEdit={editSelectedFeature}
        onZoom={requestFeatureZoom}
        onViewWildlifeRecord={viewWildlifeRecord}
        onViewReport={viewWildlifeReport}
        zoomStatus={zoomStatus}
        loading={loading}
        error={error}
      />
      <section className="panel" ref={featureEditorRef} id="gis-feature-editor">
        <h2>{editingFeatureId ? 'Edit GIS feature' : 'Add GIS feature'}</h2>
        {featureFormError && <p className="alert alert-error" role="alert">{featureFormError}</p>}
        <form className="form-grid" onSubmit={submitFeature}>
          <label>Name<input required value={featureForm.name} onChange={(event) => setFeatureForm({ ...featureForm, name: event.target.value })} /></label>
          <label>Layer type<select value={featureForm.type} onChange={(event) => setFeatureForm({ ...featureForm, type: event.target.value })}>{featureTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
          <label>Geometry Type<select value={featureForm.geometryType} onChange={(event) => changeFeatureGeometryType(event.target.value)}>
            <option>Point</option><option>Polygon</option><option>MultiPolygon</option>
          </select></label>
          {featureForm.geometryType === 'Point' ? (
            <>
              <label>Latitude<input required type="number" min="-90" max="90" step="any" value={featureForm.latitude} onChange={(event) => setFeatureForm({ ...featureForm, latitude: event.target.value })} /></label>
              <label>Longitude<input required type="number" min="-180" max="180" step="any" value={featureForm.longitude} onChange={(event) => setFeatureForm({ ...featureForm, longitude: event.target.value })} /></label>
            </>
          ) : (
            <div className="wide-field gis-geometry-editor">
              <div>
                <h3>Draw {featureForm.geometryType === 'Polygon' ? 'a polygon' : 'polygon areas'} on the map</h3>
                <p>Click the map to add boundary points. At least three points are required for each polygon.</p>
              </div>
              <div className="gis-geometry-actions">
                {!drawingPolygon ? (
                  <button className="button button-secondary" type="button" onClick={startPolygonDrawing}>
                    {featureForm.geometryType === 'MultiPolygon' && featureForm.polygons.length
                      ? 'Draw another polygon on map'
                      : featureForm.geometryType === 'Polygon' && featureForm.polygons.length
                        ? 'Redraw polygon on map'
                        : 'Draw polygon on map'}
                  </button>
                ) : (
                  <span className="loading-inline" role="status">
                    {drawingVertices.length} boundary point{drawingVertices.length === 1 ? '' : 's'} added. Use the controls above the map to finish or cancel.
                  </span>
                )}
              </div>
              {featureForm.polygons.length > 0 && (
                <ul className="gis-polygon-list">
                  {featureForm.polygons.map((polygon, index) => {
                    const outerRing = polygon[0] || [];
                    const isClosed = outerRing.length > 1
                      && outerRing[0][0] === outerRing[outerRing.length - 1][0]
                      && outerRing[0][1] === outerRing[outerRing.length - 1][1];
                    const vertexCount = outerRing.length - (isClosed ? 1 : 0);
                    return (
                      <li key={`polygon-${index}`}>
                        <span>Polygon {index + 1}: {vertexCount} boundary point{vertexCount === 1 ? '' : 's'}</span>
                        <button
                          className="button-link danger"
                          type="button"
                          onClick={() => setFeatureForm((current) => ({
                            ...current,
                            polygons: current.polygons.filter((_, polygonIndex) => polygonIndex !== index),
                          }))}
                        >
                          Remove polygon {index + 1}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
          <div className="wide-field gis-property-editor">
            <div>
              <h3>Additional properties</h3>
              <p>Optional details saved with this feature.</p>
            </div>
            {featureForm.properties.map((property, index) => (
              <div className="gis-property-row" key={`property-${index}`}>
                <label>Property name
                  <input
                    aria-label={`Property name ${index + 1}`}
                    value={property.key}
                    onChange={(event) => updatePropertyRow(index, { key: event.target.value })}
                  />
                </label>
                <label>Value type
                  <select
                    aria-label={`Property value type ${index + 1}`}
                    value={property.valueType}
                    disabled={property.valueType === 'preserved'}
                    onChange={(event) => updatePropertyRow(index, { valueType: event.target.value, value: '' })}
                  >
                    <option value="text">Text</option><option value="number">Number</option><option value="boolean">Yes / No</option>
                    {property.valueType === 'preserved' && <option value="preserved">Kept unchanged</option>}
                  </select>
                </label>
                <label>Value
                  {property.valueType === 'boolean' ? (
                    <select
                      aria-label={`Property value ${index + 1}`}
                      value={property.value}
                      onChange={(event) => updatePropertyRow(index, { value: event.target.value })}
                    >
                      <option value="true">Yes</option><option value="false">No</option>
                    </select>
                  ) : (
                    <input
                      aria-label={`Property value ${index + 1}`}
                      type={property.valueType === 'number' ? 'number' : 'text'}
                      step={property.valueType === 'number' ? 'any' : undefined}
                      value={property.value}
                      disabled={property.valueType === 'preserved'}
                      onChange={(event) => updatePropertyRow(index, { value: event.target.value })}
                    />
                  )}
                </label>
                <button
                  className="button-link danger"
                  type="button"
                  aria-label={`Remove property ${index + 1}`}
                  onClick={() => setFeatureForm((current) => ({
                    ...current,
                    properties: current.properties.filter((_, propertyIndex) => propertyIndex !== index),
                  }))}
                >
                  Remove
                </button>
              </div>
            ))}
            <button
              className="button button-secondary"
              type="button"
              onClick={() => setFeatureForm((current) => ({
                ...current,
                properties: [...current.properties, { key: '', value: '', valueType: 'text' }],
              }))}
            >
              Add property
            </button>
          </div>
          <div className="form-actions">
            {(!editingFeatureId || canEditGISFeatures) && <button className="button button-primary" type="submit" disabled={savingFeature}>{savingFeature ? 'Saving…' : editingFeatureId ? 'Save GIS feature' : 'Add GIS feature'}</button>}
            {editingFeatureId && <button className="button button-secondary" type="button" onClick={resetFeatureForm}>Cancel</button>}
          </div>
        </form>
        <h2>Stored GIS features</h2>
        {storedLoading ? <p className="loading-inline" role="status">Loading stored features…</p> : (
          <>
            <div className="table-panel">
              <table>
                <thead><tr><th>Name</th><th>Type</th><th>Geometry</th><th>Actions</th></tr></thead>
                <tbody>
                  {storedFeatures.items.map((feature) => (
                    <tr key={feature._id}>
                      <td>{feature.name}</td><td>{feature.type}</td><td>{normalizeGeometry(feature.geometry)?.type || 'Invalid geometry'}</td>
                      <td className="table-actions">
                        {canEditGISFeatures && <button className="button-link" type="button" onClick={() => editFeature(feature)}>Edit</button>}
                        {user?.role === 'Admin' && <button className="button-link danger" type="button" onClick={() => deleteFeature(feature)}>Delete</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!storedFeatures.items.length && <p className="empty-state">No stored GIS features.</p>}
            </div>
            {storedFeaturesError && <p className="alert alert-error" role="alert">{storedFeaturesError}</p>}
            <Pagination
              page={storedFeatures.page}
              pageSize={storedFeatures.pageSize}
              total={storedFeatures.total}
              totalPages={storedFeatures.totalPages}
              onPageChange={setFeaturePage}
              onPageSizeChange={(pageSize) => { setFeaturePage(1); setFeaturePageSize(pageSize); }}
            />
          </>
        )}
      </section>
    </div>
  );
}

export default GISMap;
export { FeatureDetailsPanel };
