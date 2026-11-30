import { useOnline, usePending } from './queue';

/** Says so when the phone is offline or has changes it has not sent yet. */
export function Banner() {
  const online = useOnline();
  const pending = usePending();
  if (online && pending.length === 0) return null;
  const n = pending.length;
  const saved = n === 1 ? '1 change' : `${n} changes`;
  return (
    <div className="banner" role="status" data-testid="banner" data-online={online}>
      {online
        ? `Sending ${saved}…`
        : n > 0
          ? `Offline: ${saved} saved on this phone and sent when you are back online`
          : 'Offline: showing what was saved on this phone'}
    </div>
  );
}
