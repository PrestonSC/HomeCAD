import { Shell } from './shell/Shell';

/** The application. The shell owns the window layout; each panel's real contents arrive in its own task. */
export function App() {
  return <Shell />;
}
