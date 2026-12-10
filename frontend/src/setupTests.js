// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';

jest.mock("react-leaflet", () => {
  const React = jest.requireActual("react");
  const Container = ({ children }) => React.createElement("div", null, children);

  return {
    MapContainer: Container,
    TileLayer: () => null,
    Marker: Container,
    Popup: Container,
    GeoJSON: () => null,
    useMap: () => ({ fitBounds: () => {}, setView: () => {} })
  };
});
