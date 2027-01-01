import { describe, expect, it } from 'vitest';
import { SoftwareAuthenticator } from '../../test/software-authenticator';
import { createPasskeys } from './passkeys';

const ORIGIN = 'https://app.example.test:8443';
const passkeys = createPasskeys({ appUrl: `${ORIGIN}/ignored` });
const input = { userId: 'u1', label: 'person', exclude: [] };

async function register() {
  const device = new SoftwareAuthenticator(ORIGIN);
  const options = await passkeys.registrationOptions(input);
  const stored = await passkeys.verifyRegistration({
    credential: device.register(options),
    challenge: options.challenge,
  });
  return { device, options, stored: stored! };
}

describe('passkeys', () => {
  it('asks for the main host, the user id and no required verification', async () => {
    const { device, options, stored } = await register();

    expect(options).toMatchObject({
      rp: { id: 'app.example.test' },
      user: { id: Buffer.from('u1').toString('base64url'), name: 'person' },
      attestation: 'none',
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
    });
    expect(stored).toMatchObject({ credentialId: device.credentialId, signCount: 0 });
    const again = await passkeys.registrationOptions({ ...input, exclude: [stored] });
    expect(again.excludeCredentials?.map((c) => c.id)).toEqual([device.credentialId]);
  });

  it('answers null for a bad registration', async () => {
    const device = new SoftwareAuthenticator(ORIGIN);
    const options = await passkeys.registrationOptions(input);
    const { challenge } = options;
    for (const credential of [
      null,
      { id: 'x' },
      device.register(options, { origin: 'https://evil.test' }),
      device.register(options, { rpId: 'evil.test' }),
      device.register({ ...options, challenge: 'b3RoZXI' }),
    ])
      expect(await passkeys.verifyRegistration({ credential, challenge })).toBeNull();
  });

  it('signs in, and refuses a counter that does not move forward, but not 0 after 0', async () => {
    const { device, stored } = await register();
    const options = await passkeys.authenticationOptions({ allow: [stored] });
    const verify = (signCount: number, counter: number, origin?: string) =>
      passkeys.verifyAuthentication({
        credential: device.authenticate(options, { counter, origin }),
        challenge: options.challenge,
        passkey: { ...stored, signCount },
      });

    expect(options.userVerification).toBe('preferred');
    expect(await verify(0, 0)).toEqual({ signCount: 0 });
    expect(await verify(4, 5)).toEqual({ signCount: 5 });
    expect(await verify(5, 5)).toBeNull();
    expect(await verify(5, 0)).toBeNull();
    expect(await verify(0, 0, 'https://evil.test')).toBeNull();
  });
});
