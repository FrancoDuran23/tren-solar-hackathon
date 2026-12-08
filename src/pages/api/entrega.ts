import type { APIRoute } from 'astro';
import { ENTREGA_WEBHOOK_URL } from 'astro:env/server';
import { copy } from '../../content/copy';
import { MAX_PAYLOAD, coerceEntrega, validateEntrega } from '../../lib/entrega';
import { entregaEditsOpen } from '../../lib/entrega-window';
import { finishEntrega, postEntregaWebhook } from '../../lib/entrega-submit';
import { profileCompleteness } from '../../lib/profile';
import { readEntrega, saveEntrega } from '../../server/entrega-store';
import { readProfile } from '../../server/profile-store';
import { currentUser } from '../../server/session';

export const prerender = false;

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
/** Rate-limit simple por IP, en memoria de la instancia serverless (best effort, spec §4.6). */
const hits = new Map<string, number[]>();

function limited(ip: string, now: number): boolean {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000)
    for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
  return recent.length > MAX_PER_WINDOW;
}

const json = (
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    },
  });

async function hackerId(email: string, at: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email + at));
  const n = new DataView(buf).getUint32(0) % 10000;
  return `JDV-2026-${String(n).padStart(4, '0')}`;
}

export const POST: APIRoute = async ({ request, clientAddress }) => {
  // Gate de login antes que el resto: sin Google no hay entrega anónima.
  let userId: string;
  let email: string;
  try {
    const who = await currentUser(request);
    if (!who.configured || !who.user) {
      return json(401, { ok: false, error: 'Entrá con Google para despachar tu proyecto.' });
    }
    const stored = await readProfile(who.user.id);
    if (!stored || profileCompleteness(stored) !== 100) {
      return json(403, { ok: false, error: 'Completá tu perfil al 100% para poder entregar.' });
    }
    email = who.user.email;
    userId = who.user.id;
  } catch (err) {
    console.error('[entrega] sesión', err instanceof Error ? err.message : 'error');
    return json(503, {
      ok: false,
      error: 'No pudimos verificar tu sesión. Probá de nuevo en un minuto.',
    });
  }

  if (!entregaEditsOpen(Date.now())) {
    return json(403, { ok: false, error: copy.entrega.locked });
  }

  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_PAYLOAD) return json(413, { ok: false, error: 'Payload demasiado grande.' });
  const text = await request.text();
  if (text.length > MAX_PAYLOAD)
    return json(413, { ok: false, error: 'Payload demasiado grande.' });

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json(400, { ok: false, error: 'JSON inválido.' });
  }

  const at = new Date().toISOString();
  const input = coerceEntrega(raw);
  input.email = email;

  // Honeypot: un bot completa `website`. Respondemos como éxito sin reenviar nada.
  const trap = (raw as Record<string, unknown> | null)?.website;
  if (typeof trap === 'string' && trap.trim() !== '') {
    return json(200, { ok: true, hackerId: await hackerId(input.email || 'x', at), at });
  }

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || clientAddress || 'unknown';
  if (limited(ip, Date.now())) {
    return json(
      429,
      { ok: false, error: 'Demasiados envíos. Probá de nuevo en unos minutos.' },
      { 'retry-after': '600' },
    );
  }

  const errors = validateEntrega(input);
  if (Object.keys(errors).length > 0)
    return json(422, { ok: false, error: 'Revisá los campos.', errors });

  const id = await hackerId(input.email, at);
  const result = await finishEntrega(
    { userId, hackerId: id, at, input },
    { save: saveEntrega, webhookUrl: ENTREGA_WEBHOOK_URL, post: postEntregaWebhook },
  );
  return json(result.status, result.body);
};

/** Devuelve la entrega guardada del usuario logueado, para precargar el form y poder editarla. */
export const GET: APIRoute = async ({ request }) => {
  try {
    const who = await currentUser(request);
    if (!who.configured || !who.user) return json(401, { ok: false, entrega: null });
    const saved = await readEntrega(who.user.id);
    if (!saved) return json(200, { ok: true, entrega: null });
    return json(200, {
      ok: true,
      entrega: {
        hackerId: saved.hackerId,
        submittedAt: saved.submittedAt,
        updatedAt: saved.updatedAt,
        input: saved.input,
      },
    });
  } catch (err) {
    console.error('[entrega] lectura', err instanceof Error ? err.message : 'error');
    return json(503, { ok: false, entrega: null });
  }
};

export const ALL: APIRoute = () =>
  json(405, { ok: false, error: 'Método no permitido.' }, { allow: 'GET, POST' });
