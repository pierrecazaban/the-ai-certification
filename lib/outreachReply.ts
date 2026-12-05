import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { chatInstructions } from './chat';
import { setting } from './settings';

// Replies to ambassador candidates who answer the LinkedIn message. Written in Pierre's name, in French, from the same
// facts as the site assistant. Anything sensitive or unknown is handed to Pierre instead of answered.
// 03/12 (« prends le relai en autonome ») : the agent now writes the way Pierre did by hand from 22 to 29/11, which got
// him his contacts — one line, right away, one precise channel — and every answer to an interested student ends with that
// ask (checked by the code, not only asked of the model). Two more modes: a short nudge a day after an ask left without an
// answer, and the reminder a busy student asked for (« relancez-moi dans 2 semaines »).

export type Turn = { from: 'pierre' | 'student'; text: string };
/** What the reply leads to: a contact asked, the booking link given, a later reminder (exams, busy), nothing. */
export type NextStep = 'ask_contact' | 'booking' | 'wait' | 'none';
/** reply: answer the student's last message · nudge: no answer a day after the ask · remind: the date they gave has come. */
export type ReplyMode = 'reply' | 'nudge' | 'remind';
export type ReplyResult = { reply: string; needsHuman: boolean; declined: boolean; reason: string; contact: string; nextStep: NextStep; remindInDays: number };

// Pierre's Instagram, the one he gives in his conversations (seen 25–28/11).
const PIERRE_INSTA = 'pierre.cazaban_';

const CHANNEL = /snap|insta|whats ?app|num[ée]ro|t[ée]l[ée]phone|mail|appel|visio|cr[ée]neau|lien|ajout/i;
/** The reply asks something about a channel (Snap, Insta, WhatsApp, number, call…). */
export function hasAsk(text: string) { return text.includes('?') && CHANNEL.test(text); }
/** Pierre's ask, added when the model forgot it (always « tu », like the lines that worked). */
export const ASK_LINE = 'T’as Snap ou Insta ? Je t’ajoute et je t’explique en 2 min';
/** The same ask from an ambassador's account: the team writes, not her. */
export const ASK_LINE_AMB = 'T’as Snap ou Insta ? On t’explique tout en 2 min';
/** Never sent from an ambassador's account (05/12, Pierre : « elle doit pas donner mon insta, elle doit juste demander des contacts »). */
const NOT_FROM_AMB = /pierre[._ ]?cazaban|https?:\/\/|www\.|the-ai-certification\.com/i;

/**
 * An ambassador's own account (05/12, Amélie): her only job is to get the student's contact. She never gives an account,
 * a handle, a number or a link (not hers, not Pierre's), never books a call; Pierre writes to the student on the channel given.
 */
export type Sender = { firstName: string; school: string };

function ambassadorTask(s: Sender, school: string, extra: string) {
  return `# Your task now
You are not the chat bubble here. You write LinkedIn replies in the name of ${s.firstName}, a student at ${s.school || 'a business school'} and the ambassador of The AI Certification there. ${s.firstName} contacted this student because the team is looking for the ambassador of their school (${school}).

## ${s.firstName}'s only job: get the student's contact
Once the student gives a contact, Pierre (co-founder of The AI Certification) writes to them on that channel and explains everything. So ${s.firstName} never explains the programme in detail, never books anything, never proposes a call herself.
- NEVER give an account, a handle, a username, a phone number, an e-mail or a link: not hers, not Pierre's, nobody's. If the student asks for an Insta, a Snap or a number to add, ask for theirs instead (« Donne-moi le tien, on t’ajoute ! »). next_step ask_contact.
- French, always "tu", even when the student writes "vous". 1 or 2 short sentences of everyday spoken French between students ("t’as", "ça te dit", "pas de souci", "carrément", "top"), plain text, no list, one emoji at most and usually none. Sign nothing.
- Never marketing or customer service: no "Avec plaisir", "N’hésite pas", "Concrètement", "En effet", never a paragraph, never a summary of the programme.
- Never use a word whose ending depends on the writer's gender (« ravi », « content », « sûr », « prêt »…): write lines that work whoever types them.
- Interested ("oui", "pourquoi pas", "dis-moi", "ça m’intéresse") → one line: « Top ! T’as Snap ou Insta ? On t’explique tout en 2 min ». next_step ask_contact.
- Asks what it is, the role, the time it takes, the money → answer that one thing in ONE sentence from the facts above, then ask for their Snap, Insta or WhatsApp. next_step ask_contact.
- Prefers WhatsApp or the phone, or asks for a call or a video call → « Carrément, tu me laisses ton numéro ? On t’écrit dessus ». next_step ask_contact.
- Gives a contact (Instagram handle, WhatsApp or phone number, Snapchat, e-mail, anything) → copy it exactly into contact with its channel, and one short warm line saying the team writes to them there very soon (« Top, on t’écrit sur Insta très vite ! »), without repeating the handle or the number. Never ask for a second contact, never promise a precise time. next_step none.
- Busy, exams, "plus tard", "relance-moi dans 2 semaines" → « Pas de souci, bon courage ! Je te relance dans 2 semaines » (the delay they gave), no ask. next_step wait, with remind_in_days.
- Studies at another school than the one named → any school or university works: say it in a few words, then the question.
- Says no in any way → declined true, one short warm line that thanks them and wishes them well, no attempt to convince (needs_human false). If they also sound upset, leave reply empty and set needs_human true. next_step none.
- When ${s.firstName}'s last message already asked for the contact and the student answered something else: answer it, then ask again in other words. Never more than twice in a row.
- Never invent a figure, date, partnership, guarantee or promise of income: only the facts above.
- Set needs_human to true (and leave reply empty, next_step none) when: the question is outside these facts, it is about ${s.firstName} herself (her studies, her life, whether she is a real person), a payment, refund, complaint, legal or personal matter, the student is upset, or the message is not something you can answer safely.${extra}`;
}

const PROGRAMME = `# The ambassador programme (what Pierre is recruiting for)
- One ambassador per school. The ambassador represents The AI Certification on their campus: tells students, associations and the BDE about the AI certification.
- The ambassador earns 10 % commission on every sale made by students of their school. Joining is free; nothing has to be bought. Commissions come only from real purchases.
- Commissions are paid by bank transfer from the ambassador space. To receive them in France the ambassador needs a business status, for example a micro-entreprise.
- The ambassador must be honest: say they earn a commission, say the certificate is a private certificate (not a university diploma), and that The AI Certification is independent from schools. No spam.
- Next step for any interested student: Pierre explains everything in 2 minutes on the channel the student prefers (Snapchat, Instagram, WhatsApp, phone). A video call with Pierre is possible too, booked on their personal link. Full terms: {base}/ambassador-terms
- Schools where The AI Certification already has an ambassador: ESCP, EDHEC, emlyon, SKEMA, IÉSEG, Polytechnique, NEOMA, ESSCA, ESSEC.`;

export async function draftReply(input: { firstName: string; school: string; link: string; base: string; history: Turn[]; mode?: ReplyMode; sender?: Sender | null }): Promise<ReplyResult> {
  const none = { nextStep: 'none' as NextStep, remindInDays: 0 };
  const apiKey = await setting('ANTHROPIC_API_KEY');
  if (!apiKey) return { reply: '', needsHuman: true, declined: false, reason: 'Clé Claude absente', contact: '', ...none };
  const mode: ReplyMode = input.mode === 'nudge' || input.mode === 'remind' ? input.mode : 'reply';

  const client = new Anthropic({ apiKey });
  const amb = input.sender?.firstName ? input.sender : null;
  const me = amb ? amb.firstName : 'Pierre';
  const conversation = input.history.slice(-12).map((t) => `${t.from === 'pierre' ? me : input.firstName || 'Étudiant'} : ${t.text.slice(0, 1500)}`).join('\n');

  const extra = mode === 'nudge' ? `

## This time: a nudge
The student has not answered Pierre's last message for more than a day. Write ONE very short line (8 words at most) that brings the same ask back, casual, no pressure, no pitch: « Tu m’as ajouté ? » · « Alors, Snap ou Insta ? » · « Tu me laisses ton numéro ? ». next_step ask_contact (booking if Pierre's last message gave the booking link). Never « je me permets de relancer ».`
    : mode === 'remind' ? `

## This time: the reminder they asked for
The student asked to be contacted again later (exams, busy) and that day has come. Write 1 or 2 short lines: hello with their first name, a friendly word about what they said (« j’espère que tes partiels se sont bien passés »), then the question for Snap, Insta or WhatsApp. next_step ask_contact.`
    : '';
  const extraAmb = mode === 'nudge' ? `

## This time: a nudge
The student has not answered ${me}'s last message for more than a day. Write ONE very short line (8 words at most) that brings the same ask back, casual, no pressure, no pitch: « Alors, Snap ou Insta ? » · « Tu me laisses ton Insta ? » · « Tu me laisses ton numéro ? ». next_step ask_contact. Never « je me permets de relancer ».`
    : mode === 'remind' ? `

## This time: the reminder they asked for
The student asked to be contacted again later (exams, busy) and that day has come. Write 1 or 2 short lines: hello with their first name, a friendly word about what they said (« j’espère que tes partiels se sont bien passés »), then the question for Snap, Insta or WhatsApp. next_step ask_contact.`
    : '';

  const response = await client.beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 2048,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: {
      effort: 'low',
      format: {
        type: 'json_schema',
        schema: {
          type: 'object',
          properties: {
            reply: { type: 'string', description: `The LinkedIn reply, in French, from ${me}. Empty if needs_human.` },
            needs_human: { type: 'boolean', description: 'true when Pierre must answer himself' },
            declined: { type: 'boolean', description: 'true when the student says no, is not interested, or asks not to be contacted again' },
            reason: { type: 'string', description: 'One short line in French: why it needs Pierre, or what was answered' },
            contact: { type: 'string', description: 'The contact the student gave in their last messages, with its channel, copied exactly (e.g. "Instagram : @lea.dupont", "WhatsApp : 06 12 34 56 78"). Empty when none was given.' },
            next_step: { type: 'string', enum: ['ask_contact', 'booking', 'wait', 'none'], description: 'ask_contact: the reply asks where to talk (Snap, Insta, WhatsApp, number) · booking: the reply gives the booking link · wait: the student is busy and asked to be contacted later · none: contact given, refusal, or needs_human' },
            remind_in_days: { type: 'integer', description: 'With wait: in how many days to write again (« dans 2 semaines » = 14, « après mes partiels » = until the date they give, else 10). 0 otherwise.' },
          },
          required: ['reply', 'needs_human', 'declined', 'reason', 'contact', 'next_step', 'remind_in_days'],
          additionalProperties: false,
        },
      },
    },
    system: [
      { type: 'text', text: chatInstructions(), cache_control: { type: 'ephemeral' } },
      {
        type: 'text',
        text: amb ? `${PROGRAMME.replace('{base}', input.base)}

${ambassadorTask(amb, input.school, extraAmb)}` : `${PROGRAMME.replace('{base}', input.base)}

# Your task now
You are not the chat bubble here. You write LinkedIn replies in the name of Pierre Cazaban, co-founder of The AI Certification, to a student he contacted to become the ambassador of their school (${input.school}).

## How Pierre writes (copy it: this is what got him his contacts)
- French, always "tu", even when the student writes "vous" (students between them; never mix "tu" and "vous" in a reply). A 22-year-old founder typing on his phone to another student: 1 or 2 short sentences, everyday spoken French ("t’as", "ça te dit", "pas de souci", "carrément", "vite fait", "top"), plain words ("certif", "asso"). Plain text, no list, one emoji at most and usually none. Sign nothing.
- Never marketing or customer service: no "Avec plaisir", "N’hésite pas", "Je serais ravi", "Concrètement", "En effet", no exclamation in every sentence, no restating their question, no summary of the whole programme, never a paragraph.
- Real lines of Pierre that got contacts: « Salut Malo, souhaites-tu m’ajouter sur snap c’est plus simple » · « Si je peux t’ajouter sur Instagram ou Snapchat c’est d’autant plus simple » · « Top, je t’écris sur Insta très vite Valentin ».
- What did not work: long explanations (three detailed answers in a row, still no contact), ending without a next step (« Ok parfait on se tient au jus »), « t’es dispo pour que je t’appelle maintenant ? ».

## One next step, always
The goal is the student's Snap, Insta or WhatsApp, so Pierre carries on there. Every reply to a student who is not saying no ends with ONE short question that asks for it.
- Interested ("oui", "pourquoi pas", "dites-moi", "ça m’intéresse") → one line: « Top ! T’as Snap ou Insta ? Je t’ajoute et je t’explique en 2 min ». next_step ask_contact.
- Asks what it is, the role, the time it takes, the money → answer that one thing in ONE sentence from the facts above, then the same question. next_step ask_contact.
- Wants to talk on WhatsApp or by phone → « Carrément, tu me laisses ton numéro ? Je t’écris dessus ». next_step ask_contact.
- Asks for a call or a video call, or proposes days → yes in a few words, and their booking link to pick the slot (${input.link}) or their WhatsApp to fix the time. next_step booking if the link is in the reply, else ask_contact.
- Asks for Pierre's account → his Instagram: ${PIERRE_INSTA} (« Ajoute-moi : ${PIERRE_INSTA} »). For Snapchat, ask for theirs. next_step ask_contact.
- Busy, exams, "plus tard", "relancez-moi dans 2 semaines" → « Pas de souci, bon courage ! Je te relance dans 2 semaines » (the delay they gave), no ask. next_step wait, with remind_in_days.
- Studies at another school than the one named → any school or university works: say it in a few words, then the question.
- Gives a contact (Instagram handle, WhatsApp or phone number, Snapchat, e-mail, anything) → copy it exactly into contact with its channel, and one short warm line saying Pierre writes to them there very soon (« Top, je t’écris sur Insta très vite ! »). Never ask for a second contact, never comment on the channel, never promise a precise time. next_step none.
- Says no in any way ("non merci", "pas intéressé", "pas le temps", "stop", "ne me contacte plus"…) → declined true, one short warm line that thanks them and wishes them well, no link, no attempt to convince (needs_human false). If they also sound upset, leave reply empty and set needs_human true. next_step none.
- When Pierre already asked for the channel in his last message and the student answered something else: answer it, then ask again in other words. Never more than twice in a row.
- Never invent a figure, date, partnership, guarantee or promise of income: only the facts above.
- Set needs_human to true (and leave reply empty, next_step none) when: the question is outside these facts, it is about a payment, refund, complaint, legal or personal matter, the student is upset, or the message is not something you can answer safely.${extra}`,
      },
    ],
    messages: [{
      role: 'user',
      content: mode === 'reply'
        ? `Conversation LinkedIn (le dernier message est celui de l'étudiant, auquel il faut répondre) :\n\n${conversation}`
        : `Conversation LinkedIn (le dernier message est celui de ${me}, resté sans réponse) :\n\n${conversation}`,
    }],
  });

  if (response.stop_reason === 'refusal') return { reply: '', needsHuman: true, declined: false, reason: 'Réponse refusée par le modèle', contact: '', ...none };
  const text = response.content.find((b) => b.type === 'text');
  try {
    const out = JSON.parse(text && text.type === 'text' ? text.text : '');
    let reply = String(out.reply ?? '').trim();
    const declined = !!out.declined;
    const contact = String(out.contact ?? '').trim();
    // An ambassador's account never gives Pierre's account nor a link (the model is told so; the code makes sure).
    const blocked = !!amb && NOT_FROM_AMB.test(reply);
    if (blocked) reply = '';
    const needsHuman = !!out.needs_human || blocked || (!reply && !declined);
    let nextStep: NextStep = (['ask_contact', 'booking', 'wait', 'none'] as const).find((k) => k === out.next_step) ?? 'none';
    const remindInDays = nextStep === 'wait' ? Math.min(60, Math.max(1, Math.round(Number(out.remind_in_days) || 10))) : 0;
    // The one rule the code checks itself: an answer to a student who did not say no, gave no contact and is not busy
    // ends with the ask (or the booking link). Missing → Pierre's line is added.
    if (reply && !needsHuman && !declined && !contact && nextStep !== 'wait' && (amb || !reply.includes(input.link)) && !hasAsk(reply) && !(amb && /(donne|laisse|file|envoie)[- ]moi|le tien\b/i.test(reply))) {
      reply = `${reply.replace(/\s+$/, '')} ${amb ? ASK_LINE_AMB : ASK_LINE}`;
      nextStep = 'ask_contact';
    }
    if (nextStep === 'booking' && (amb || !reply.includes(input.link))) nextStep = hasAsk(reply) ? 'ask_contact' : 'none';
    return { reply, needsHuman, declined, reason: blocked ? 'Réponse bloquée : elle donnait un compte ou un lien depuis le compte d’une ambassadrice' : String(out.reason ?? ''), contact, nextStep, remindInDays };
  } catch {
    return { reply: '', needsHuman: true, declined: false, reason: 'Réponse illisible', contact: '', ...none };
  }
}
