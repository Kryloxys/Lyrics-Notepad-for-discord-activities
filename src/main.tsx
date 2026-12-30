import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {TestVersionLabel} from './components/TestVersionLabel';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import '@fontsource-variable/plus-jakarta-sans/wght.css';
import './index.css';
import {startDiscordActivity} from './discord/activity';
import {registerServiceWorker} from './offline/registerServiceWorker';

createRoot(document.getElementById('root')!).render(
  __PREVIEW_BUILD__ || __VERCEL_BUILD__ ? (
    <>
      <App />
      <TestVersionLabel />
    </>
  ) : (
    <App />
  )
);
registerServiceWorker();
void startDiscordActivity();
