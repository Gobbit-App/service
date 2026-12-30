import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MEDIA_IMAGE_MAX_BYTES } from '@gobbit/shared/media-constants';
import { ApiError } from '../api/api-error';
import { mockConfig, respond } from '../test/api-mock';
import { renderInRouter } from '../test/render-in-router';
import { PROFILE_COPY } from './profile-copy';

vi.mock('../api/client', () => import('../test/api-mock').then((m) => m.clientModule));
vi.mock('../editor/drafts-store', async (importOriginal) => {
  const { memoryDraftsKv } = await import('../test/memory-drafts-kv');
  const kv = memoryDraftsKv();
  return {
    ...(await importOriginal<typeof import('../editor/drafts-store')>()),
    idbDraftsKv: () => kv,
  };
});
vi.mock('../i18n/reader-language', () => ({ useReaderLanguage: () => 'he' }));
const { ProfileForm } = await import('./ProfileForm');

const he = PROFILE_COPY.he;
const profile = { username: null, firstName: null, lastName: null, location: null, avatar: null };

describe('profile in Hebrew (D592)', () => {
  it('words server refusals and refused files itself', async () => {
    mockConfig.cloudinaryCloudName = 'demo';
    respond.mockRejectedValue(
      new ApiError(422, {
        errors: [
          { path: 'firstName', message: 'Use at most 60 characters.' },
          { path: 'username', message: 'unavailable' },
        ],
      }),
    );
    await renderInRouter(<ProfileForm userId="u1" email="a@example.test" profile={profile} />);
    fireEvent.change(screen.getByLabelText(he.firstName), { target: { value: 'דנה' } });
    fireEvent.click(screen.getByRole('button', { name: he.save }));
    expect(await screen.findByText(he.usernameTaken)).toBeInTheDocument();
    expect(screen.getByText(he.limit(60))).toBeInTheDocument();

    const pick = (file: File) =>
      fireEvent.change(screen.getByLabelText(he.addPhoto), { target: { files: [file] } });
    const big = new File(['x'], 'me.jpg', { type: 'image/jpeg' });
    Object.defineProperty(big, 'size', { value: MEDIA_IMAGE_MAX_BYTES + 1 });
    pick(big);
    expect(screen.getByRole('alert')).toHaveTextContent(he.photoTooBig(8));
    pick(new File(['x'], 'x.pdf', { type: 'application/pdf' }));
    expect(screen.getByRole('alert')).toHaveTextContent(he.badPhotoType);
    mockConfig.cloudinaryCloudName = null;
  });
});
