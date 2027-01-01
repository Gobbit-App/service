import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPasskey, getPasskey, passkeysSupported } from './passkey';

const OPTIONS = { challenge: 'abc' };

function stubBrowser(statics: Record<string, unknown> = {}) {
  class Credential {
    static parseCreationOptionsFromJSON = vi.fn(() => 'creation');
    static parseRequestOptionsFromJSON = vi.fn(() => 'request');
    toJSON() {
      return { id: 'Y3JlZA' };
    }
  }
  Object.assign(Credential, statics);
  const credentials = {
    create: vi.fn().mockResolvedValue(new Credential()),
    get: vi.fn().mockResolvedValue(new Credential()),
  };
  vi.stubGlobal('PublicKeyCredential', Credential);
  vi.stubGlobal('navigator', { credentials });
  return { Credential, credentials };
}

afterEach(() => vi.unstubAllGlobals());

describe('passkeysSupported', () => {
  it('needs PublicKeyCredential', () => {
    vi.stubGlobal('PublicKeyCredential', undefined);
    expect(passkeysSupported()).toBe(false);
  });

  it('is true with the JSON helpers', () => {
    stubBrowser();
    expect(passkeysSupported()).toBe(true);
  });

  it.each(['parseCreationOptionsFromJSON', 'parseRequestOptionsFromJSON'])(
    'is false without %s',
    (helper) => {
      stubBrowser({ [helper]: undefined });
      expect(passkeysSupported()).toBe(false);
    },
  );

  it('is false without toJSON', () => {
    const { Credential } = stubBrowser();
    Reflect.deleteProperty(Credential.prototype, 'toJSON');
    expect(passkeysSupported()).toBe(false);
  });
});

describe('createPasskey and getPasskey', () => {
  it('parses the options and answers the credential as JSON', async () => {
    const { Credential, credentials } = stubBrowser();

    await expect(createPasskey(OPTIONS)).resolves.toEqual({ id: 'Y3JlZA' });
    expect(Credential.parseCreationOptionsFromJSON).toHaveBeenCalledWith(OPTIONS);
    expect(credentials.create).toHaveBeenCalledWith({ publicKey: 'creation' });

    await expect(getPasskey(OPTIONS)).resolves.toEqual({ id: 'Y3JlZA' });
    expect(Credential.parseRequestOptionsFromJSON).toHaveBeenCalledWith(OPTIONS);
    expect(credentials.get).toHaveBeenCalledWith({ publicKey: 'request' });
  });

  it('rejects when the person cancels', async () => {
    const { credentials } = stubBrowser();
    const cancelled = new DOMException('cancelled', 'NotAllowedError');
    credentials.create.mockRejectedValue(cancelled);
    credentials.get.mockRejectedValue(cancelled);

    await expect(createPasskey(OPTIONS)).rejects.toBe(cancelled);
    await expect(getPasskey(OPTIONS)).rejects.toBe(cancelled);
  });
});
