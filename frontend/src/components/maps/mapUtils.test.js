import { getGeometryCoordinates, getRecordCoordinates } from "./mapUtils";

test("does not turn missing forest coordinates into a fabricated origin", () => {
  expect(getRecordCoordinates({ latitude: null, longitude: null })).toBeNull();
  expect(getRecordCoordinates({ latitude: "", longitude: "" })).toBeNull();
  expect(getRecordCoordinates({})).toBeNull();
});

test("uses valid stored coordinates and converts GeoJSON longitude-latitude order", () => {
  expect(getRecordCoordinates({ latitude: "12.5", longitude: "78.25" }))
    .toEqual([12.5, 78.25]);
  expect(getRecordCoordinates({ location: { coordinates: [78.25, 12.5] } }))
    .toEqual([12.5, 78.25]);
});

test("derives a map point from a stored forest boundary", () => {
  const boundary = {
    type: "Feature",
    geometry: {
      type: "Polygon",
      coordinates: [[[70, 10], [80, 10], [80, 20], [70, 20], [70, 10]]]
    }
  };

  expect(getGeometryCoordinates(boundary)).toHaveLength(5);
  expect(getRecordCoordinates({ boundary })).toEqual([15, 75]);
});
