// Only the browser's own JSON helpers (D724): without them passkeys count as unsupported.
export function passkeysSupported(): boolean {
  const credential = globalThis.PublicKeyCredential;
  return (
    typeof credential?.parseCreationOptionsFromJSON === 'function' &&
    typeof credential.parseRequestOptionsFromJSON === 'function' &&
    typeof credential.prototype.toJSON === 'function'
  );
}

/** Rejects when the person cancels. */
export async function createPasskey(options: unknown) {
  const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON(
    options as PublicKeyCredentialCreationOptionsJSON,
  );
  const credential = await navigator.credentials.create({ publicKey });
  return (credential as PublicKeyCredential).toJSON();
}

/** Rejects when the person cancels. */
export async function getPasskey(options: unknown) {
  const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON(
    options as PublicKeyCredentialRequestOptionsJSON,
  );
  const credential = await navigator.credentials.get({ publicKey });
  return (credential as PublicKeyCredential).toJSON();
}
