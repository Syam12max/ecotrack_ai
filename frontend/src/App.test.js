import { render, screen } from '@testing-library/react';
import App from './App';

jest.mock('./pages/GISMap', () => function GISMapMock() {
  return null;
});

test('renders the login page', async () => {
  global.fetch = jest.fn().mockRejectedValue(new Error('Unavailable'));
  render(<App />);
  expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
});
