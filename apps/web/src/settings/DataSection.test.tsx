import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithClient } from '../test/render';
import { DataSection } from './DataSection';

describe('DataSection', () => {
  it('Your data downloads the export and shows "Try again later" on 429', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{"type":"about:blank","status":429}', { status: 429 }));
    renderWithClient(<DataSection />);
    fireEvent.click(await screen.findByRole('button', { name: 'Download my data' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again later');
    expect(fetchMock).toHaveBeenCalledWith('/api/me/export', { credentials: 'include' });
    fetchMock.mockRestore();
  });

  it('Your data is disabled offline', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderWithClient(<DataSection />);
    expect(await screen.findByRole('button', { name: 'Download my data' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    online.mockRestore();
  });
});
