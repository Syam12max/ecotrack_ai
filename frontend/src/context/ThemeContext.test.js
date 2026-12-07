import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, useTheme } from './ThemeContext';

function ThemeTestControl() {
  const { theme, toggleTheme } = useTheme();
  return <button type="button" onClick={toggleTheme}>Current theme: {theme}</button>;
}

function renderThemeControl() {
  return render(
    <ThemeProvider>
      <ThemeTestControl />
    </ThemeProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
});

test('switches themes immediately and persists the selection across provider mounts', () => {
  const firstRender = renderThemeControl();
  expect(screen.getByRole('button')).toHaveTextContent('Current theme: light');
  expect(document.documentElement).toHaveAttribute('data-theme', 'light');

  fireEvent.click(screen.getByRole('button'));
  expect(screen.getByRole('button')).toHaveTextContent('Current theme: dark');
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  expect(window.localStorage.getItem('ecotrack-theme')).toBe('dark');

  firstRender.unmount();
  renderThemeControl();
  expect(screen.getByRole('button')).toHaveTextContent('Current theme: dark');
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
});

test('ignores invalid saved themes and uses light mode', () => {
  window.localStorage.setItem('ecotrack-theme', 'blue');
  renderThemeControl();
  expect(screen.getByRole('button')).toHaveTextContent('Current theme: light');
});
