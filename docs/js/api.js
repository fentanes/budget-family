import { API_URL } from './config.js';

const SESSION_KEY = 'bf.session';
const DEMO_KEY = 'bf.demo';

export const isDemo = () =>
  new URLSearchParams(location.search).has('demo') || localStorage.getItem(DEMO_KEY) === '1';

export const isConfigured = () => Boolean(API_URL);

export function getSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (s && s.token && s.exp > Date.now()) return s;
  } catch { /* ignora */ }
  return null;
}

function saveSession(data) {
  const { session, exp, ...boot } = data;
  const s = { token: session, exp, boot };
  localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  return s;
}

export function updateBoot(boot) {
  const s = getSession();
  if (!s) return;
  s.boot = boot;
  localStorage.setItem(SESSION_KEY, JSON.stringify(s));
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(DEMO_KEY);
  Object.keys(localStorage).filter((k) => k.startsWith('bf.view.')).forEach((k) => localStorage.removeItem(k));
}

export class ApiError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

async function post(body) {
  // Para testar o modo sem internet: localStorage 'bf.debug.offline' = '1'.
  if (localStorage.getItem('bf.debug.offline') === '1' && body.action !== 'login') {
    throw new ApiError('Sem conexão com o servidor.', 'OFFLINE');
  }
  if (isDemo()) {
    const { handle } = await import('./mock.js');
    return handle(body);
  }
  if (!API_URL) throw new ApiError('API_URL não configurada em js/config.js.', 'CONFIG');
  let res;
  try {
    // text/plain evita o preflight de CORS, que o Apps Script não suporta.
    res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow'
    });
  } catch {
    throw new ApiError('Sem conexão com o servidor.', 'OFFLINE');
  }
  let json;
  try {
    json = await res.json();
  } catch {
    throw new ApiError(`Resposta inesperada do servidor (HTTP ${res.status}).`, 'ERROR');
  }
  if (!json.ok) throw new ApiError(json.error || 'Erro desconhecido.', json.code || 'ERROR');
  return json.data;
}

export async function login(idToken) {
  const data = await post({ action: 'login', idToken });
  if (isDemo()) localStorage.setItem(DEMO_KEY, '1');
  return saveSession(data);
}

export function call(action, payload = {}) {
  const s = getSession();
  return post({ action, session: s && s.token, payload });
}
