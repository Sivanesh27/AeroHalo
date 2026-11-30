/** Resolves where the AeroHalo server lives (relay + assistant API). */
import { storage, store } from './ui/dom.js';

export function serverUrl() {
  const saved = storage('server', '');
  if (saved) return saved.replace(/\/+$/, '');
  const cfg = (window.AEROHALO_CONFIG?.serverUrl || '').replace(/\/+$/, '');
  if (cfg) return cfg;
  if (location.protocol.startsWith('http')) return location.origin;
  return 'http://localhost:8080';
}

export function setServerUrl(url) { store('server', (url || '').trim().replace(/\/+$/, '')); }
