import { describe, it, expect } from 'vitest';
import { toDeckDto, toCategoryDto, toItemDto } from './mappers';
import { deckSchema, categorySchema, itemSchema } from '@gobbit/shared';
import type { DeckRow, DeckDomainRow, CategoryRow, ItemRow } from '@gobbit/db';

describe('mappers', () => {
  describe('toDeckDto', () => {
    it('should map DeckRow to Deck DTO and parse with schema', () => {
      const date = new Date('2026-01-01T00:00:00.000Z');
      const row: DeckRow = {
        id: '123e4567-e89b-12d3-a456-426614174000',
        kind: 'personal',
        slug: 'test-deck',
        name: 'Test Deck',
        ownerAccountId: '223e4567-e89b-12d3-a456-426614174000',
        ownerWaitingSince: null,
        isPublic: false,
        surveysPublic: false,
        isDefault: false,
        autoPublishShares: false,
        language: 'en',
        createdAt: date,
        updatedAt: date,
        deletedAt: null,
      };

      const dto = toDeckDto(row, 'owner');

      expect(dto.createdAt).toBe('2026-01-01T00:00:00.000Z');
      expect(dto.updatedAt).toBe('2026-01-01T00:00:00.000Z');
      expect(Object.keys(dto)).not.toContain('deletedAt');

      const parsed = deckSchema.parse(dto);
      expect(parsed).toBeDefined();
    });

    it('addresses the personal deck as "me" and flags it', () => {
      const row: DeckRow = {
        id: '123e4567-e89b-12d3-a456-426614174000',
        kind: 'personal',
        slug: 'personal-223e4567-e89b-12d3-a456-426614174000',
        name: 'My deck',
        ownerAccountId: '223e4567-e89b-12d3-a456-426614174000',
        ownerWaitingSince: null,
        isPublic: false,
        surveysPublic: false,
        isDefault: true,
        autoPublishShares: true,
        language: 'en',
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      };

      const dto = toDeckDto(row, 'owner');

      expect(dto.slug).toBe('me');
      expect(dto.isDefault).toBe(true);
      expect(dto.autoPublishShares).toBe(true);
      expect(deckSchema.parse(dto).slug).toBe('me');
    });

    it('builds the domain url only while active, from APP_URL scheme and port', () => {
      const d = new Date();
      const row = {
        id: '123e4567-e89b-12d3-a456-426614174000',
        kind: 'communal',
        slug: 'x',
        name: 'X',
        ownerAccountId: null,
        ownerWaitingSince: null,
        isPublic: true,
        surveysPublic: false,
        isDefault: false,
        autoPublishShares: false,
        language: 'en',
        createdAt: d,
        updatedAt: d,
        deletedAt: null,
      } as DeckRow;
      const domain = { hostname: 'cards.example.org', status: 'active' } as DeckDomainRow;
      expect(toDeckDto({ ...row, domain }, 'owner', 'http://localhost:8080').domain).toEqual({
        hostname: 'cards.example.org',
        status: 'active',
        url: 'http://cards.example.org:8080',
      });
      expect(
        toDeckDto({ ...row, domain: { ...domain, status: 'pending' } }, 'owner', 'https://a.b')
          .domain,
      ).toEqual({ hostname: 'cards.example.org', status: 'pending' });
      expect(toDeckDto({ ...row, domain: null }, 'owner').domain).toBeNull();
    });

    it('keeps the stored slug for non-default decks', () => {
      const row: DeckRow = {
        id: '123e4567-e89b-12d3-a456-426614174000',
        kind: 'shared',
        slug: 'family',
        name: 'Family',
        ownerAccountId: '223e4567-e89b-12d3-a456-426614174000',
        ownerWaitingSince: null,
        isPublic: false,
        surveysPublic: false,
        isDefault: false,
        autoPublishShares: false,
        language: 'en',
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      };

      expect(toDeckDto(row, 'owner')).toMatchObject({ slug: 'family', isDefault: false });
    });
  });

  describe('toCategoryDto', () => {
    it('should map CategoryRow to Category DTO and parse with schema', () => {
      const date = new Date('2026-01-01T00:00:00.000Z');
      const row: CategoryRow = {
        id: '323e4567-e89b-12d3-a456-426614174000',
        deckId: '123e4567-e89b-12d3-a456-426614174000',
        slug: 'test-category',
        name: 'Test Category',
        visibility: 'shared',
        isDefault: false,
        position: 1,
        createdAt: date,
        updatedAt: date,
        deletedAt: null,
      };

      const dto = toCategoryDto(row);

      expect(dto.createdAt).toBe('2026-01-01T00:00:00.000Z');
      expect(dto.updatedAt).toBe('2026-01-01T00:00:00.000Z');
      expect(Object.keys(dto)).not.toContain('deletedAt');

      const parsed = categorySchema.parse(dto);
      expect(parsed).toBeDefined();
    });
  });

  describe('toItemDto', () => {
    it('should map ItemRow to Item DTO with categoryIds and isFavorite and parse with schema', () => {
      const date = new Date('2026-01-01T00:00:00.000Z');
      const row: ItemRow = {
        id: '423e4567-e89b-12d3-a456-426614174000',
        deckId: '123e4567-e89b-12d3-a456-426614174000',
        type: 'text',
        status: 'published',
        title: 'Test Item',
        body: 'Test body',
        payload: {},
        entities: { phones: ['+972-3-555-0100'] },
        sourceUrl: null,
        cover: null,
        sourceKind: 'manual',
        verifiedAt: null,
        createdBy: '523e4567-e89b-12d3-a456-426614174000',
        createdAt: date,
        updatedAt: date,
        deletedAt: null,
        searchText: 'test item test body',
        embeddingModel: null,
        embeddedHash: null,
        embeddedAt: null,
        revealAt: null,
        lastCheckedAt: null,
      };

      const dto = toItemDto(row, ['c1'], true);

      expect(dto.createdAt).toBe('2026-01-01T00:00:00.000Z');
      expect(dto.updatedAt).toBe('2026-01-01T00:00:00.000Z');
      expect(dto.verifiedAt).toBeNull();
      expect(dto.categoryIds).toEqual(['c1']);
      expect(dto.isFavorite).toBe(true);
      expect(dto.entities).toEqual({ phones: ['+972-3-555-0100'] });
      expect(Object.keys(dto)).not.toContain('deletedAt');

      const parsed = itemSchema.parse(dto);
      expect(parsed).toBeDefined();
    });
  });
});
