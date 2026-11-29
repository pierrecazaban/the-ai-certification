import 'server-only';
import { sql } from './db';

// Serveurs inconnus qui appellent le site (29/11). Le code public de Smart Mail appelle par défaut
// the-ai-certification.com/api/admin/whoami et /api/relances : une copie installée ailleurs (Aether) le fait depuis son
// propre serveur. On note l'adresse IP, la signature logicielle et l'heure de tout appelant qui n'est ni un navigateur
// ni nos deux serveurs Smart Mail. Jamais de cookie ni de clé : seulement un marqueur de test « verif-… » s'il y en a un.
const OUR_SERVERS = new Set(['158.69.232.131', '2.25.7.244']);

export function callerIp(req: Request) {
  return req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? '';
}

export async function noteServerCall(route: string, req: Request, note = '') {
  try {
    const ip = callerIp(req);
    const ua = req.headers.get('user-agent') ?? '';
    if (!ip || OUR_SERVERS.has(ip)) return;
    // Un navigateur ordinaire n'est pas un serveur : on ne garde que les autres appelants.
    if (/Mozilla\//.test(ua) && !/SmartMail|python|urllib|curl|node|undici|axios|Go-http/i.test(ua)) return;
    await sql(
      `insert into server_calls (route, ip, ua, note, country) values ($1, $2, $3, $4, $5)`,
      [route.slice(0, 80), ip.slice(0, 60), ua.slice(0, 160), note.slice(0, 80), (req.headers.get('x-vercel-ip-country') ?? '').slice(0, 4)],
    );
    if (Math.random() < 0.02) await sql(`delete from server_calls where at < now() - interval '90 days'`);
  } catch (err) {
    console.error('[server-calls]', err);
  }
}

/** Le marqueur de test d'un cookie, jamais un vrai cookie de session. */
export function testMarker(req: Request) {
  const m = (req.headers.get('cookie') ?? '').match(/(?:^|;\s*)cfx_session=(verif-[A-Za-z0-9-]{4,60})/);
  return m ? m[1] : (req.headers.get('cookie') ?? '').includes('cfx_session=') ? 'cookie de session (non gardé)' : 'sans cookie';
}

export type ServerCall = { at: string; route: string; ip: string; ua: string; note: string; country: string };

export async function latestServerCalls(limit = 50): Promise<ServerCall[]> {
  return (await sql(`select at, route, ip, ua, note, country from server_calls order by at desc limit $1`, [limit])) as unknown as ServerCall[];
}
