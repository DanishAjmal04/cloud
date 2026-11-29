// Configure Amplify before anything else touches it.
import './amplify';
// Completes the Google (OAuth) redirect sign-in when the app loads.
import 'aws-amplify/auth/enable-oauth-listener';
import '@aws-amplify/ui-react/styles.css';
import './styles.css';

import { Authenticator } from '@aws-amplify/ui-react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <Authenticator.Provider>
      <App />
    </Authenticator.Provider>
  </StrictMode>,
);
