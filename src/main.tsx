import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

function mountRemukVidraw(customContainer?: HTMLElement | null): void {
  let rootEl =
    customContainer ||
    document.getElementById('remukvidraw-root') ||
    document.getElementById('root');

  if (!rootEl) {
    rootEl = document.createElement('div');
    rootEl.id = 'remukvidraw-root';
    document.body.appendChild(rootEl);
  }

  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

if (typeof window !== 'undefined') {
  window.RemukVidrawMount = mountRemukVidraw;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => mountRemukVidraw());
  } else {
    mountRemukVidraw();
  }
}
