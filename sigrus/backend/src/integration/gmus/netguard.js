// Proteção contra SSRF: a URL do GMUS é configurada por um administrador, mas não pode virar um “scanner interno”
// nem alcançar serviços sensíveis da própria máquina (localhost, metadados de nuvem).
// Faixas privadas (10.x, 172.16-31.x, 192.168.x, 100.64/10 do Tailscale) são PERMITIDAS: o GMUS pode estar na rede interna.
import net from 'node:net';
import dns from 'node:dns/promises';

const BLOCKED_V4 = [
  [[0, 0, 0, 0], 8],        // "esta rede" / 0.0.0.0
  [[127, 0, 0, 0], 8],      // loopback
  [[169, 254, 0, 0], 16],   // link-local e metadados de nuvem (169.254.169.254)
  [[224, 0, 0, 0], 4],      // multicast
  [[240, 0, 0, 0], 4],      // reservado/broadcast
];
const ip4n = (a) => a.split('.').reduce((n, x) => (n << 8) + Number(x), 0) >>> 0;
function blockedV4(ip) {
  const n = ip4n(ip);
  return BLOCKED_V4.some(([b, bits]) => { const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0; return (n & mask) === (ip4n(b.join('.')) & mask); });
}
export function isBlockedIp(ip) {
  if (net.isIPv4(ip)) return blockedV4(ip);
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l === '::' || l === '::1') return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(l); if (mapped) return blockedV4(mapped[1]);
    const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(l);
    if (hex) { const a = parseInt(hex[1], 16), b = parseInt(hex[2], 16); return blockedV4(`${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`); }
    return /^fe[89ab]/.test(l) || /^ff/.test(l); // link-local e multicast
  }
  return true;
}

/** Validação síncrona (ao salvar a configuração). Retorna mensagem de erro ou null. */
export function validateBaseUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return 'URL inválida.'; }
  if (u.protocol !== 'https:') return 'A URL da API deve usar HTTPS.';
  if (u.username || u.password) return 'Não coloque usuário/senha na URL; use o campo de credencial.';
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') && host.startsWith('metadata')) return 'Endereço local não é permitido.';
  if (net.isIP(host) && isBlockedIp(host)) return 'Endereço de rede reservado/local não é permitido.';
  if (u.port && !['443', '8443'].includes(u.port) && Number(u.port) < 1024) return 'Porta não permitida.';
  return null;
}

/** Validação no momento da chamada (cobre DNS que aponta para loopback/metadados). */
export async function assertPublicOrPrivateHost(url) {
  const err = validateBaseUrl(url.toString());
  if (err) throw new Error(err);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return;
  const addrs = await dns.lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isBlockedIp(a.address))) throw new Error('O endereço resolve para uma rede bloqueada.');
}
