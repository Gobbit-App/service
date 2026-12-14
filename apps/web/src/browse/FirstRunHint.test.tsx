import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Language } from '@gobbit/shared/i18n';
import { FirstRunHint } from './FirstRunHint';

let language: Language = 'en';
vi.mock('../i18n/reader-frame', () => ({ useFrameLanguage: () => language }));

describe('FirstRunHint frame (061)', () => {
  it('reads left to right in English', () => {
    language = 'en';
    const { container } = render(<FirstRunHint onDismiss={() => {}} />);
    expect(container.querySelector('.browse-hint')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByRole('dialog', { name: 'How to browse' })).toBeInTheDocument();
  });

  it('reads right to left in Hebrew, so the numbered tips start on the right', () => {
    language = 'he';
    const { container } = render(<FirstRunHint onDismiss={() => {}} />);
    const hint = container.querySelector('.browse-hint');
    expect(hint).toHaveAttribute('dir', 'rtl');
    expect(hint).toHaveAttribute('lang', 'he');
  });
});
