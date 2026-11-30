import Anthropic from '@anthropic-ai/sdk';
import { NextRequest, NextResponse, after } from 'next/server';
import { chatInstructions, chatToday } from '@/lib/chat';
import { countKaiQuestion, kaiPlaceOfPage } from '@/lib/kaiCounts';
import { setting } from '@/lib/settings';
import { STAFF_COOKIE } from '@/lib/staffDevice';

export const dynamic = 'force-dynamic';

// The site assistant (the chat bubble). Streams the answer as plain text.

const MAX_TURNS = 20;
const MAX_CHARS = 1500;

const hits = new Map<string, number[]>();
function rateLimited(ip: string, limit = 30, windowMs = 60 * 60 * 1000) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > limit;
}

/** The request comes from a page of this site, in a browser: its Origin header names our own host. */
function fromOurPages(req: NextRequest) {
  try {
    return new URL(req.headers.get('origin') ?? '').host === (req.headers.get('host') ?? req.nextUrl.host);
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  const apiKey = await setting('ANTHROPIC_API_KEY');
  if (!apiKey) return NextResponse.json({ error: 'disabled' }, { status: 503 });
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  if (rateLimited(ip)) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

  const body = await req.json().catch(() => ({}));
  const page = typeof body?.page === 'string' ? body.page.slice(0, 200) : '/';
  const raw: unknown[] = Array.isArray(body?.messages) ? body.messages.slice(-MAX_TURNS) : [];
  const messages: Anthropic.Beta.BetaMessageParam[] = raw
    .filter((m): m is { role: 'user' | 'assistant'; content: string } =>
      !!m && typeof m === 'object' && ((m as { role?: unknown }).role === 'user' || (m as { role?: unknown }).role === 'assistant') && typeof (m as { content?: unknown }).content === 'string')
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
  // The conversation must start with the visitor and end with their new message.
  while (messages.length && messages[0].role !== 'user') messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== 'user') return NextResponse.json({ error: 'empty' }, { status: 400 });

  // Comptée, jamais enregistrée (30/11) : une question de plus pour cette page, sans son texte. Seules comptent les
  // questions posées depuis la bulle du site (le navigateur y joint l'en-tête Origin) : ni les robots, ni les essais
  // de surveillance, ni les appareils de l'équipe.
  if (fromOurPages(req) && !req.cookies.get(STAFF_COOKIE)) after(() => countKaiQuestion('site', '', kaiPlaceOfPage(page)));

  const client = new Anthropic({ apiKey });
  const stream = client.beta.messages.stream({
    model: 'claude-opus-5-5',
    // Short chat answers; also caps the cost of a public endpoint.
    max_tokens: 4096,
    output_config: { effort: 'medium' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: [
      { type: 'text', text: chatInstructions(), cache_control: { type: 'ephemeral' } },
      { type: 'text', text: await chatToday() },
      { type: 'text', text: `The visitor is on this page of the site: ${page}` },
    ],
    messages,
  });

  const encoder = new TextEncoder();
  const readable = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of stream) {
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') controller.enqueue(encoder.encode(event.delta.text));
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === 'refusal') controller.enqueue(encoder.encode('\n\n[Je ne peux pas répondre à cette question.]'));
      } catch (error) {
        console.error('[chat]', error instanceof Anthropic.APIError ? `${error.status} ${error.message}` : error);
        controller.enqueue(encoder.encode('\n\n[…]'));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(readable, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}
