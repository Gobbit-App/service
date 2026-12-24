import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { SetPasswordScreen } from '../account/SetPasswordScreen';

/** D648: the page a password mail opens. Public; the address and token are in the fragment. */
export const Route = createFileRoute('/set-password')({ component: SetPassword });

function SetPassword() {
  const { forgetDevice } = Route.useRouteContext();
  // The raw fragment: the router's copy may be decoded, which would turn a "+" into a space.
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    // A second mail link opened in the same tab changes only the fragment.
    const read = () => setHash(window.location.hash);
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  return <SetPasswordScreen key={hash} hash={hash} forgetDevice={forgetDevice} />;
}
