import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ImageCard } from './ImageCard';
import { Zoomable } from './Zoomable';

const button = (name: string) => screen.getByRole('button', { name });

describe('Zoomable', () => {
  it('keeps the picture when the sharper file cannot load', () => {
    render(
      <ImageCard
        payload={{ publicId: 'a/b', width: 10, height: 10 }}
        alt="Cat"
        cloudName="demo"
        zoomable
      />,
    );
    const img = () => screen.getByRole('img', { name: 'Cat' });
    fireEvent.load(img());
    fireEvent.click(button('Zoom in'));
    expect(img().getAttribute('srcset')).toContain('w_2160');
    fireEvent.error(img());
    expect(img().getAttribute('srcset')).not.toContain('w_2160');
  });

  it('zooms in by steps up to the closest, out again, and resets', () => {
    render(<Zoomable>{(zoom) => <span>zoom {zoom}</span>}</Zoomable>);
    expect(button('Zoom out').getAttribute('aria-disabled')).toBe('true');
    expect(button('Reset zoom').getAttribute('aria-disabled')).toBe('true');

    for (let i = 0; i < 5; i++) fireEvent.click(button('Zoom in'));
    expect(screen.getByText('zoom 3')).toBeTruthy();
    expect(button('Zoom in').getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('group', { name: 'Zoomed picture' }).tabIndex).toBe(0);

    fireEvent.click(button('Zoom out'));
    expect(screen.getByText('zoom 2')).toBeTruthy();
    fireEvent.click(button('Reset zoom'));
    expect(screen.getByText('zoom 1')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Zoomed picture' })).toBeNull();
  });
});
