import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { Inngang } from './Velkomst.jsx';
import '@fontsource/sora/300.css';
import '@fontsource/sora/400.css';
import '@fontsource/sora/500.css';
import '@fontsource/sora/600.css';
import '@fontsource/sora/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './styles.css';

if (new URLSearchParams(location.search).get('demo') === '1') {
  // Blokker også nettverkskall fra verktøy i redigeringsflaten når demoen er åpen.
  const vern = document.createElement('meta');
  vern.httpEquiv = 'Content-Security-Policy';
  vern.content = "connect-src 'none'; form-action 'none'; img-src 'self' data: blob:; frame-src 'none'";
  document.head.appendChild(vern);
}

// Velkomsten og paringen er appens egen kode (Velkomst.jsx og paring.mjs). Appen starter når veien inn er valgt.
createRoot(document.getElementById('root')).render(<Inngang><App /></Inngang>);
