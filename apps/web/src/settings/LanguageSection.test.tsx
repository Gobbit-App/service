import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me } from '@gobbit/shared';
import type { Language } from '@gobbit/shared/i18n';
import { queryKeys } from '../api/query-keys';
import { useFrameLanguage } from '../i18n/reader-frame';
import { renderWithClient, testQueryClient } from '../test/render';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
const { respond, requests } = await import('../test/api-mock');
const { LanguageSection } = await import('./LanguageSection');

function FrameProbe() {
  return <output data-testid="frame">{useFrameLanguage()}</output>;
}

function setup(readerLanguage: Language) {
  const queryClient = testQueryClient();
  queryClient.setQueryData<Me>(queryKeys.me, {
    user: { id: 'u1', email: 'a@b.c', displayName: 'A' },
    profile: {
      username: null,
      firstName: null,
      lastName: null,
      location: null,
      avatar: null,
      initials: 'A',
    },
    decks: [],
    isPlatformAdmin: false,
    smartShare: false,
    analyticsConsent: { value: 'unanswered', at: null, source: null },
    readerLanguage,
  });
  renderWithClient(
    <>
      <LanguageSection />
      <FrameProbe />
    </>,
    { queryClient },
  );
}

const option = (name: string) => screen.getByRole('radio', { name });
const frame = () => screen.getByTestId('frame').textContent;

beforeEach(() => {
  localStorage.clear();
  respond.mockReset();
  // Nothing ever answers, so whatever changes on screen changed without the server.
  respond.mockImplementation(() => new Promise(() => {}));
  requests.mockClear();
});
afterEach(() => localStorage.clear());

describe('LanguageSection (D594)', () => {
  it('is one named radio group with each language written in its own lang', () => {
    setup('en');
    expect(screen.getByRole('group')).toHaveAccessibleName();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(option('English')).toBeInTheDocument();
    expect(option('עברית')).toBeInTheDocument();
    expect(screen.getByText('English').closest('[lang]')).toHaveAttribute('lang', 'en');
    expect(screen.getByText('עברית').closest('[lang]')).toHaveAttribute('lang', 'he');
  });

  it.each([
    ['en', 'English', 'עברית'],
    ['he', 'עברית', 'English'],
  ] as const)('checks the reader language (%s)', (language, checked, unchecked) => {
    setup(language);
    expect(option(checked)).toBeChecked();
    expect(option(unchecked)).not.toBeChecked();
  });

  it('changes the frame language and saves, before the save answers (US2-1, SC-005)', async () => {
    setup('en');
    expect(frame()).toBe('en');

    fireEvent.click(option('עברית'));

    await waitFor(() => expect(frame()).toBe('he'));
    expect(option('עברית')).toBeChecked();
    await waitFor(() =>
      expect(requests).toHaveBeenCalledWith('PUT /me/reader-language', {
        body: { language: 'he' },
      }),
    );
  });
});
