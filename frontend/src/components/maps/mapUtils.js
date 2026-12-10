export function getRecordCoordinates(record) {
  const rawLatitude = record?.latitude ?? record?.lat;
  const rawLongitude = record?.longitude ?? record?.lng;
  const latitude = rawLatitude === null || rawLatitude === undefined || rawLatitude === ""
    ? NaN
    : Number(rawLatitude);
  const longitude = rawLongitude === null || rawLongitude === undefined || rawLongitude === ""
    ? NaN
    : Number(rawLongitude);

  if (Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
    Number.isFinite(longitude) && Math.abs(longitude) <= 180) {
    return [latitude, longitude];
  }

  const coordinates = record?.location?.coordinates ??
    record?.coordinates?.coordinates ??
    (Array.isArray(record?.coordinates) ? record.coordinates : null);
  if (Array.isArray(coordinates) && coordinates.length >= 2) {
    const [longitudeValue, latitudeValue] = coordinates;
    const geoLatitude = latitudeValue === null || latitudeValue === undefined || latitudeValue === ""
      ? NaN
      : Number(latitudeValue);
    const geoLongitude = longitudeValue === null || longitudeValue === undefined || longitudeValue === ""
      ? NaN
      : Number(longitudeValue);

    if (Number.isFinite(geoLatitude) && Math.abs(geoLatitude) <= 90 &&
      Number.isFinite(geoLongitude) && Math.abs(geoLongitude) <= 180) {
      return [geoLatitude, geoLongitude];
    }
  }

  const boundaryPoints = getGeometryCoordinates(
    record?.boundary || record?.geometry
  );
  if (boundaryPoints.length) {
    const bounds = boundaryPoints.reduce((current, point) => ({
      minLatitude: Math.min(current.minLatitude, point[0]),
      maxLatitude: Math.max(current.maxLatitude, point[0]),
      minLongitude: Math.min(current.minLongitude, point[1]),
      maxLongitude: Math.max(current.maxLongitude, point[1])
    }), {
      minLatitude: Infinity,
      maxLatitude: -Infinity,
      minLongitude: Infinity,
      maxLongitude: -Infinity
    });
    return [
      (bounds.minLatitude + bounds.maxLatitude) / 2,
      (bounds.minLongitude + bounds.maxLongitude) / 2
    ];
  }

  return null;
}

export function getGeometryCoordinates(geometry) {
  if (geometry?.type === "FeatureCollection") {
    return Array.isArray(geometry.features)
      ? geometry.features.flatMap(feature => getGeometryCoordinates(feature))
      : [];
  }

  const points = [];
  const source = geometry?.type === "Feature" ? geometry.geometry : geometry;

  function collect(value) {
    if (!Array.isArray(value)) return;

    if (value.length >= 2 && !Array.isArray(value[0]) && !Array.isArray(value[1])) {
      const longitude = value[0] === null || value[0] === undefined || value[0] === ""
        ? NaN
        : Number(value[0]);
      const latitude = value[1] === null || value[1] === undefined || value[1] === ""
        ? NaN
        : Number(value[1]);
      if (Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
        Number.isFinite(longitude) && Math.abs(longitude) <= 180) {
        points.push([latitude, longitude]);
      }
      return;
    }

    value.forEach(collect);
  }

  collect(source?.coordinates);
  return points;
}
