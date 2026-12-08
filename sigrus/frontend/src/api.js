// Cliente da API. O token fica só em sessionStorage (some ao fechar a aba).
const KEY = 'sigrus.token';
let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };
export const getToken = () => sessionStorage.getItem(KEY);
export const setToken = (t) => (t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY));

async function request(path, { method = 'GET', body, raw } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const t = getToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  const res = await fetch(`/api${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  if (res.status === 401 && !path.startsWith('/auth/login')) { onUnauthorized(); throw new Error('Sessão expirada. Entre novamente.'); }
  if (raw) {
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.error || 'Falha ao gerar o arquivo.'); }
    return res;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  return data;
}

export const api = {
  get: (p) => request(p),
  post: (p, body = {}) => request(p, { method: 'POST', body }),
  put: (p, body) => request(p, { method: 'PUT', body }),
  patch: (p, body) => request(p, { method: 'PATCH', body }),
  async download(path, filename) {
    const res = await request(path, { raw: true });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },
};

export const STATUS = {
  disponivel: { label: 'Disponível', short: 'D', color: 'var(--st-disp)' },
  ocupado: { label: 'Ocupado', short: 'O', color: 'var(--st-ocup)' },
  bloqueado: { label: 'Bloqueado', short: 'B', color: 'var(--st-bloq)' },
  manutencao: { label: 'Manutenção', short: 'M', color: 'var(--st-manu)' },
};
const TZ = 'America/Cuiaba';
export const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' }) : '—');
export const fmtDate = (iso) => (iso ? new Date(iso.length === 10 ? iso + 'T12:00:00' : iso).toLocaleDateString('pt-BR', { timeZone: TZ }) : '—');
export const fmtPct = (n) => `${Number(n).toFixed(1).replace('.', ',')}%`;
export const ROLE_LABEL = { administrador: 'Administrador', gestor: 'Gestor', fiscal: 'Fiscal', consulta: 'Consulta' };
export function ago(iso) {
  if (!iso) return 'nunca';
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return 'agora'; if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60); if (h < 48) return `há ${h} h`;
  return `há ${Math.round(h / 24)} dias`;
}
