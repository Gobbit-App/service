import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';

export interface StoredPasskey {
  credentialId: string;
  publicKey: Buffer;
  signCount: number;
  transports: string[];
}

type PasskeyRef = Pick<StoredPasskey, 'credentialId' | 'transports'>;

const descriptors = (keys: PasskeyRef[]) =>
  keys.map((k) => ({ id: k.credentialId, transports: k.transports }));

/** D724. The relying party is the main address; user verification is never required. */
export function createPasskeys({ appUrl }: { appUrl: string }) {
  const { origin: expectedOrigin, hostname: rpID } = new URL(appUrl);
  const expected = { expectedOrigin, expectedRPID: rpID, requireUserVerification: false };

  return {
    /** `label` is the username, else the address: what the device shows. */
    registrationOptions: (input: { userId: string; label: string; exclude: PasskeyRef[] }) =>
      generateRegistrationOptions({
        rpName: 'Gobbit',
        rpID,
        userID: new TextEncoder().encode(input.userId),
        userName: input.label,
        userDisplayName: input.label,
        attestationType: 'none',
        authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
        excludeCredentials: descriptors(input.exclude),
      }),

    async verifyRegistration(input: {
      credential: unknown;
      challenge: string;
    }): Promise<StoredPasskey | null> {
      try {
        const { registrationInfo } = await verifyRegistrationResponse({
          ...expected,
          response: input.credential as RegistrationResponseJSON,
          expectedChallenge: input.challenge,
        });
        // The id comes from the authenticator data, which the request schema does not see.
        if (!registrationInfo || registrationInfo.credential.id.length > 1400) return null;
        const { id, publicKey, counter, transports } = registrationInfo.credential;
        return {
          credentialId: id,
          publicKey: Buffer.from(publicKey),
          signCount: counter,
          transports: transports ?? [],
        };
      } catch {
        return null;
      }
    },

    authenticationOptions: (input: { allow: PasskeyRef[] }) =>
      generateAuthenticationOptions({
        rpID,
        userVerification: 'preferred',
        allowCredentials: descriptors(input.allow),
      }),

    /** `passkey` is the caller's own stored row for `credential.id`. Answers the new counter. */
    async verifyAuthentication(input: {
      credential: unknown;
      challenge: string;
      passkey: StoredPasskey;
    }): Promise<{ signCount: number } | null> {
      const { passkey } = input;
      const response = input.credential as AuthenticationResponseJSON;
      try {
        if (response.id !== passkey.credentialId) return null;
        // The library throws on a counter that does not move forward, except 0 after 0.
        const { verified, authenticationInfo } = await verifyAuthenticationResponse({
          ...expected,
          response,
          expectedChallenge: input.challenge,
          credential: {
            id: passkey.credentialId,
            publicKey: new Uint8Array(passkey.publicKey),
            counter: passkey.signCount,
          },
        });
        return verified ? { signCount: authenticationInfo.newCounter } : null;
      } catch {
        return null;
      }
    },
  };
}
