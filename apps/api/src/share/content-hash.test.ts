import { describe, it, expect } from 'vitest';
import { OG_TEMPLATE_VERSION, ogContentHash, ogPublicId, type OgContent } from './content-hash';

describe('ogContentHash', () => {
  const baseContent: OgContent = {
    title: 'Test Title',
    excerpt: 'Test excerpt',
    categoryName: 'Tech',
    deckName: 'My Deck',
    imagePublicId: 'image-123',
    visualPublicId: null,
  };

  it('returns 64 hex chars for valid input', () => {
    const hash = ogContentHash(baseContent);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('is stable for equal input', () => {
    const hash1 = ogContentHash(baseContent);
    const hash2 = ogContentHash(baseContent);
    expect(hash1).toBe(hash2);
  });

  it('changes with the visual publicId only', () => {
    const a = { ...baseContent, visualPublicId: 'cover/a' };
    expect(ogContentHash(a)).toBe(ogContentHash({ ...a }));
    expect(ogContentHash(a)).not.toBe(ogContentHash({ ...a, visualPublicId: 'cover/b' }));
    expect(ogContentHash(a)).not.toBe(ogContentHash({ ...a, visualPublicId: null }));
  });

  it('changes when title changes', () => {
    const hash1 = ogContentHash(baseContent);
    const hash2 = ogContentHash({
      ...baseContent,
      title: 'Different Title',
    });
    expect(hash1).not.toBe(hash2);
  });

  it('changes when excerpt changes', () => {
    const hash1 = ogContentHash(baseContent);
    const hash2 = ogContentHash({
      ...baseContent,
      excerpt: 'Different excerpt',
    });
    expect(hash1).not.toBe(hash2);
  });

  it('changes when categoryName changes', () => {
    const hash1 = ogContentHash(baseContent);
    const hash2 = ogContentHash({
      ...baseContent,
      categoryName: 'Different',
    });
    expect(hash1).not.toBe(hash2);
  });

  it('changes when categoryName is null vs string', () => {
    const hash1 = ogContentHash({
      ...baseContent,
      categoryName: 'Tech',
    });
    const hash2 = ogContentHash({
      ...baseContent,
      categoryName: null,
    });
    expect(hash1).not.toBe(hash2);
  });

  it('changes when deckName changes', () => {
    const hash1 = ogContentHash(baseContent);
    const hash2 = ogContentHash({
      ...baseContent,
      deckName: 'Different Deck',
    });
    expect(hash1).not.toBe(hash2);
  });

  it('changes when imagePublicId changes', () => {
    const hash1 = ogContentHash(baseContent);
    const hash2 = ogContentHash({
      ...baseContent,
      imagePublicId: 'different-image',
    });
    expect(hash1).not.toBe(hash2);
  });

  it('changes when imagePublicId is null vs string', () => {
    const hash1 = ogContentHash({
      ...baseContent,
      imagePublicId: 'image-123',
    });
    const hash2 = ogContentHash({
      ...baseContent,
      imagePublicId: null,
    });
    expect(hash1).not.toBe(hash2);
  });

  it('changes when templateVersion changes', () => {
    const hash1 = ogContentHash(baseContent, 1);
    const hash2 = ogContentHash(baseContent, 2);
    expect(hash1).not.toBe(hash2);
  });

  it('detects field-boundary issues', () => {
    const hash1 = ogContentHash({
      ...baseContent,
      title: 'ab',
      excerpt: 'c',
    });
    const hash2 = ogContentHash({
      ...baseContent,
      title: 'a',
      excerpt: 'bc',
    });
    expect(hash1).not.toBe(hash2);
  });

  it('uses OG_TEMPLATE_VERSION by default', () => {
    const hash1 = ogContentHash(baseContent);
    const hash2 = ogContentHash(baseContent, OG_TEMPLATE_VERSION);
    expect(hash1).toBe(hash2);
  });
});

describe('ogPublicId', () => {
  it('returns correct format', () => {
    const itemId = 'item-123';
    const hash = 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890';
    const publicId = ogPublicId('gobbit', itemId, hash);
    expect(publicId).toBe('gobbit/og/item-123-abcdef123456');
  });

  it('takes first 12 chars of hash', () => {
    const itemId = 'test-item';
    const hash = '0123456789abcdef' + 'x'.repeat(48);
    const publicId = ogPublicId('gobbit', itemId, hash);
    expect(publicId).toBe('gobbit/og/test-item-0123456789ab');
  });

  it('handles different item IDs', () => {
    const hash = 'a'.repeat(64);
    const publicId1 = ogPublicId('gobbit', 'item-1', hash);
    const publicId2 = ogPublicId('gobbit', 'item-2', hash);
    expect(publicId1).not.toBe(publicId2);
  });
});

describe('ogContentHash media kind (D397)', () => {
  const content: OgContent = {
    title: 'Memo',
    excerpt: '',
    categoryName: null,
    deckName: 'Family',
    imagePublicId: null,
  };

  it('changes with the media kind', () => {
    expect(ogContentHash({ ...content, mediaKind: 'audio' })).not.toBe(ogContentHash(content));
  });

  it('keeps the pre-045 hash of every other card', () => {
    // The data array is unchanged when no kind is given, so stored images stay valid.
    expect(ogContentHash({ ...content, mediaKind: undefined })).toBe(ogContentHash(content));
  });
});
