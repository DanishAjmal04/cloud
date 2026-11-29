import { Logo } from './Logo';

export function Splash({ message = 'Loading…' }: { message?: string }) {
  return (
    <div className="splash" role="status" aria-live="polite">
      <Logo size={44} />
      <p>{message}</p>
    </div>
  );
}
