const { badRequest } = require('./listQuery');

function parseCoordinate(value, fieldName) {
  if ((typeof value !== 'number' && typeof value !== 'string')
    || (typeof value === 'string' && !value.trim())
    || !Number.isFinite(Number(value))) {
    throw badRequest(`${fieldName} must be a finite number`);
  }
  return Number(value);
}

function validateCoordinates(coordinates, fieldName = 'coordinates') {
  if (coordinates === undefined || coordinates === null || coordinates === '') return;
  if (typeof coordinates !== 'object' || Array.isArray(coordinates)) {
    throw badRequest(`${fieldName} must contain latitude and longitude`);
  }

  const { latitude, longitude } = coordinates;
  const hasLatitude = latitude !== undefined && latitude !== '';
  const hasLongitude = longitude !== undefined && longitude !== '';
  if (!hasLatitude && !hasLongitude) return;
  if (!hasLatitude || !hasLongitude) {
    throw badRequest(`${fieldName} must include both latitude and longitude`);
  }

  const lat = parseCoordinate(latitude, `${fieldName}.latitude`);
  const lng = parseCoordinate(longitude, `${fieldName}.longitude`);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw badRequest(`${fieldName}.latitude must be between -90 and 90`);
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw badRequest(`${fieldName}.longitude must be between -180 and 180`);
  }
}

function validatePoint(point, fieldName = 'geometry.coordinates') {
  if (!Array.isArray(point) || point.length !== 2) {
    throw badRequest(`${fieldName} must be [longitude, latitude]`);
  }
  const longitude = parseCoordinate(point[0], `${fieldName} longitude`);
  const latitude = parseCoordinate(point[1], `${fieldName} latitude`);
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw badRequest(`${fieldName} longitude must be between -180 and 180`);
  }
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw badRequest(`${fieldName} latitude must be between -90 and 90`);
  }
}

function validatePolygon(coordinates, fieldName = 'geometry.coordinates') {
  if (!Array.isArray(coordinates) || !coordinates.length) {
    throw badRequest(`${fieldName} must contain a closed polygon ring`);
  }
  for (const ring of coordinates) {
    if (!Array.isArray(ring) || ring.length < 4) {
      throw badRequest(`${fieldName} rings must contain at least four points`);
    }
    ring.forEach((point) => validatePoint(point, fieldName));
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (Number(first[0]) !== Number(last[0]) || Number(first[1]) !== Number(last[1])) {
      throw badRequest(`${fieldName} rings must be closed`);
    }
  }
}

function validateMultiPolygon(coordinates, fieldName = 'geometry.coordinates') {
  if (!Array.isArray(coordinates) || !coordinates.length) {
    throw badRequest(`${fieldName} must contain at least one polygon`);
  }
  coordinates.forEach((polygon, index) => {
    validatePolygon(polygon, `${fieldName}[${index}]`);
  });
}

function validateGeometry(geometry, fieldName = 'geometry') {
  if (!geometry || typeof geometry !== 'object') throw badRequest(`${fieldName} is required`);
  if (geometry.type === 'Point') validatePoint(geometry.coordinates, `${fieldName}.coordinates`);
  else if (geometry.type === 'Polygon') validatePolygon(geometry.coordinates, `${fieldName}.coordinates`);
  else if (geometry.type === 'MultiPolygon') validateMultiPolygon(geometry.coordinates, `${fieldName}.coordinates`);
  else throw badRequest(`${fieldName}.type must be Point, Polygon, or MultiPolygon`);
}

module.exports = { validateCoordinates, validateGeometry, validatePolygon, validateMultiPolygon };
