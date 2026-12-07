import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '../../context/ThemeContext';
import AppLayout from './AppLayout';
import { useAuth } from '../../context/AuthContext';

jest.mock('../../context/AuthContext', () => ({
  useAuth: jest.fn(),
}));

function renderLayout(role = 'Forest Officer', path = '/dashboard') {
  useAuth.mockReturnValue({
    user: { name: 'Avery Officer', email: 'avery@example.test', role },
    logout: jest.fn(),
  });

  return render(
    <MemoryRouter
      initialEntries={[path]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <ThemeProvider>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<p>Dashboard page</p>} />
            <Route path="/forests" element={<p>Forest page</p>} />
            <Route path="/wildlife" element={<p>Wildlife page</p>} />
          </Route>
        </Routes>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

test('shows actual user details and only links permitted for the signed-in role', () => {
  const { container } = renderLayout('Forest Inspector');
  expect(container.querySelector('.workspace')).not.toHaveClass('wildlife-workspace');

  const profileSummary = document.querySelector('.profile-menu summary');
  expect(within(profileSummary).getByText('Avery Officer')).toBeInTheDocument();
  expect(within(profileSummary).getByText('Forest Inspector')).toBeInTheDocument();
  const navigation = screen.getByRole('navigation', { name: 'Main navigation' });
  expect(within(navigation).getByRole('link', { name: 'GIS Mapping' })).toBeInTheDocument();
  expect(within(navigation).queryByRole('link', { name: 'Wildlife Management' })).not.toBeInTheDocument();
  expect(within(navigation).queryByRole('link', { name: 'User Management' })).not.toBeInTheDocument();
});

test('marks only the Wildlife Management route for its page background', () => {
  const { container } = renderLayout('Wildlife Officer', '/wildlife');

  expect(container.querySelector('.workspace')).toHaveClass('wildlife-workspace');
});

test('opens an accessible profile menu with signed-in account details', () => {
  renderLayout();

  const profileMenu = document.querySelector('.profile-menu');
  fireEvent.click(profileMenu.querySelector('summary'));

  expect(profileMenu).toHaveAttribute('open');
  expect(within(profileMenu).getByText('avery@example.test')).toBeVisible();
});

test('collapses the sidebar and closes the mobile menu after navigation', () => {
  const { container } = renderLayout();
  const sidebar = container.querySelector('.sidebar');

  fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
  expect(sidebar).toHaveClass('is-collapsed');
  fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
  expect(sidebar).not.toHaveClass('is-collapsed');

  const menuButton = screen.getByRole('button', { name: 'Open navigation menu' });
  fireEvent.click(menuButton);
  expect(menuButton).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(screen.getByRole('link', { name: 'Forest Management' }));
  expect(screen.getByText('Forest page')).toBeInTheDocument();
  expect(menuButton).toHaveAttribute('aria-expanded', 'false');
});
