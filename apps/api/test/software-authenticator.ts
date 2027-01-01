import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/server';

/** 072: a passkey in software (ES256, "none" attestation), answering like the browser's `toJSON`. */
export interface AnswerOverrides {
  /** What the authenticator reports; 0 (the default) is what synced passkeys send. */
  counter?: number;
  origin?: string;
  rpId?: string;
}

const UP_UV = 0x05;
const ATTESTED = 0x40;

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest();
const b64 = (data: Buffer) => data.toString('base64url');

/** CBOR, only what an attestation object and a COSE key need. */
type Cbor = number | string | Buffer | Map<number | string, Cbor>;

function head(major: number, n: number): Buffer {
  if (n < 24) return Buffer.from([(major << 5) | n]);
  if (n < 256) return Buffer.from([(major << 5) | 24, n]);
  return Buffer.from([(major << 5) | 25, n >> 8, n & 0xff]);
}

function cbor(v: Cbor): Buffer {
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (typeof v === 'string') return Buffer.concat([head(3, Buffer.byteLength(v)), Buffer.from(v)]);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
}

export class SoftwareAuthenticator {
  readonly credentialId = b64(randomBytes(32));
  private readonly publicKey: KeyObject;
  private readonly privateKey: KeyObject;
  private userHandle: string | undefined;

  constructor(private readonly defaultOrigin = 'http://api.test') {
    ({ publicKey: this.publicKey, privateKey: this.privateKey } = generateKeyPairSync('ec', {
      namedCurve: 'P-256',
    }));
  }

  private authData(rpId: string, flags: number, counter: number, attested?: Buffer): Buffer {
    const count = Buffer.alloc(4);
    count.writeUInt32BE(counter);
    return Buffer.concat([sha256(rpId), Buffer.from([flags]), count, attested ?? Buffer.alloc(0)]);
  }

  private clientData(type: string, challenge: string, origin = this.defaultOrigin): Buffer {
    return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  }

  private credential<R>(response: R) {
    return {
      id: this.credentialId,
      rawId: this.credentialId,
      type: 'public-key' as const,
      authenticatorAttachment: 'platform' as const,
      clientExtensionResults: {},
      response,
    };
  }

  register(
    options: PublicKeyCredentialCreationOptionsJSON,
    { counter = 0, origin, rpId = options.rp.id! }: AnswerOverrides = {},
  ): RegistrationResponseJSON {
    this.userHandle = options.user.id;
    const jwk = this.publicKey.export({ format: 'jwk' });
    const coseKey = cbor(
      new Map<number, Cbor>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, Buffer.from(jwk.x!, 'base64url')],
        [-3, Buffer.from(jwk.y!, 'base64url')],
      ]),
    );
    const id = Buffer.from(this.credentialId, 'base64url');
    const attested = Buffer.concat([Buffer.alloc(16), Buffer.from([0, id.length]), id, coseKey]);
    const attestationObject = cbor(
      new Map<string, Cbor>([
        ['fmt', 'none'],
        ['attStmt', new Map()],
        ['authData', this.authData(rpId, UP_UV | ATTESTED, counter, attested)],
      ]),
    );
    return this.credential({
      clientDataJSON: b64(this.clientData('webauthn.create', options.challenge, origin)),
      attestationObject: b64(attestationObject),
      transports: ['internal' as const],
    });
  }

  authenticate(
    options: PublicKeyCredentialRequestOptionsJSON,
    { counter = 0, origin, rpId = options.rpId! }: AnswerOverrides = {},
  ): AuthenticationResponseJSON {
    const authData = this.authData(rpId, UP_UV, counter);
    const clientData = this.clientData('webauthn.get', options.challenge, origin);
    return this.credential({
      clientDataJSON: b64(clientData),
      authenticatorData: b64(authData),
      signature: b64(
        sign('sha256', Buffer.concat([authData, sha256(clientData)]), this.privateKey),
      ),
      userHandle: this.userHandle,
    });
  }
}
