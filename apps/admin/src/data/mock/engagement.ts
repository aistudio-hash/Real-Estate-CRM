/**
 * Fictional inbox, AI-calling and automation data. Nothing here was sent, received or dialled:
 * every message and call is simulated. Times are relative to page load so the demo stays "live".
 */
import type { AgentConfig, AICall, AICallStats, Automation, Message, MessageTemplate, Thread } from '../types';

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
const ahead = (min: number) => new Date(Date.now() + min * 60_000).toISOString();

export const threads: Thread[] = [
  { id: 'th1', leadId: 'L1', channel: 'whatsapp', unread: 1, lastAt: ago(12), preview: 'क्या पार्क व्यू वाला ऊँची मंज़िल का 3 BHK मिलेगा?', assigneeId: 'e1', status: 'open', windowEndsAt: ahead(23 * 60 + 48) },
  { id: 'th2', leadId: 'L6', channel: 'whatsapp', unread: 2, lastAt: ago(34), preview: 'Final decision this week — can you do anything on floor rise?', assigneeId: 'e1', status: 'open', windowEndsAt: ahead(22 * 60) },
  { id: 'th3', leadId: 'L12', channel: 'whatsapp', unread: 1, lastAt: ago(95), preview: 'कृपया 2 BHK ची कॉस्ट शीट पाठवा.', assigneeId: 'e3', status: 'open', windowEndsAt: ahead(20 * 60) },
  { id: 'th4', leadId: 'L5', channel: 'web_chat', unread: 1, lastAt: ago(140), preview: 'What is the total cost with registration?', assigneeId: null, status: 'open' },
  { id: 'th5', leadId: 'L4', channel: 'whatsapp', unread: 0, lastAt: ago(300), preview: 'સવારે ૧૧ વાગ્યે ફોન કરજો.', assigneeId: 'e3', status: 'waiting', windowEndsAt: ahead(19 * 60) },
  { id: 'th6', leadId: 'L3', channel: 'email', unread: 0, lastAt: ago(420), preview: 'Can my parents join the visit? We will be four people.', assigneeId: 'e1', status: 'open' },
  { id: 'th7', leadId: 'L2', channel: 'whatsapp', unread: 0, lastAt: ago(26 * 60), preview: 'मला उद्या संध्याकाळी फोन करा, प्लीज.', assigneeId: 'e2', status: 'waiting', windowEndsAt: ago(2 * 60) },
  { id: 'th8', leadId: 'L9', channel: 'sms', unread: 0, lastAt: ago(30 * 60), preview: 'Aaranya Residences: 2 BHK homes from ₹84 L. Reply YES for a callback.', assigneeId: 'e2', status: 'waiting' },
];

let n = 0;
const m = (threadId: string, min: number, direction: Message['direction'], author: string, body: string, extra: Partial<Message> = {}): Message =>
  ({ id: 'm' + ++n, threadId, at: ago(min), direction, author, body, status: direction === 'out' ? 'read' : undefined, ...extra });

export const messages: Message[] = [
  m('th1', 2 * 24 * 60, 'out', 'Automation', 'नमस्ते रोहन जी, आरण्य रेसिडेंसेस देखने के लिए धन्यवाद। क्या मैं आपको 3 BHK का फ़्लोर प्लान भेजूँ?', { translation: 'Namaste Rohan ji, thank you for exploring Aaranya Residences. Shall I send you the 3 BHK floor plan?', automated: true, template: 'Welcome (Hindi)' }),
  m('th1', 2 * 24 * 60 - 40, 'in', 'Rohan Deshmukh', 'हाँ, भेज दीजिए।', { translation: 'Yes, please send it.' }),
  m('th1', 24 * 60, 'out', 'Automation', '📄 Aaranya Residences — 3 BHK floor plan, Tower A (PDF)', { automated: true, template: 'Floor plan' }),
  m('th1', 12, 'in', 'Rohan Deshmukh', 'क्या पार्क व्यू वाला ऊँची मंज़िल का 3 BHK मिलेगा?', { translation: 'Is there a 3 BHK on a higher floor with a park view?' }),

  m('th2', 3 * 24 * 60, 'out', 'Kavya Rao', 'Hi Nikhil, sharing the revised cost sheet for A-1203 as discussed.', {}),
  m('th2', 50, 'in', 'Nikhil Joshi', 'Thanks. The base price works for us.'),
  m('th2', 34, 'in', 'Nikhil Joshi', 'Final decision this week — can you do anything on floor rise?'),

  m('th3', 2 * 24 * 60, 'out', 'Automation', 'नमस्कार दीपक जी, सीवूड्स क्रेस्टमध्ये आपल्या चौकशीबद्दल धन्यवाद!', { translation: 'Hello Deepak ji, thank you for your enquiry about Seawoods Crest!', automated: true, template: 'Welcome (Marathi)' }),
  m('th3', 95, 'in', 'Deepak Shetty', 'कृपया 2 BHK ची कॉस्ट शीट पाठवा.', { translation: 'Please send the cost sheet for the 2 BHK.' }),

  m('th4', 150, 'in', 'Imran Shaikh', 'Hi, I saw the 2 BHK on your website.'),
  m('th4', 148, 'out', 'Website assistant (AI)', 'Hello! Seawoods Crest 2 BHK homes start at ₹1.3 Cr. Would you like the full price list?', { automated: true }),
  m('th4', 140, 'in', 'Imran Shaikh', 'What is the total cost with registration?'),

  m('th5', 26 * 60, 'out', 'Saanvi (AI)', 'નમસ્તે મીરાબેન, સીવુડ્સ ક્રેસ્ટ વિશે વાત કરવા માટે આવતીકાલે કયો સમય અનુકૂળ રહેશે?', { translation: 'Hello Meeraben, what time tomorrow suits you to talk about Seawoods Crest?', automated: true }),
  m('th5', 300, 'in', 'Meera Patel', 'સવારે ૧૧ વાગ્યે ફોન કરજો.', { translation: 'Please call at 11 in the morning.' }),

  m('th6', 24 * 60, 'out', 'Kavya Rao', 'Hi Arjun, your site visit at Aaranya Residences is confirmed for Saturday, 11:00. Our sales lounge is at the Sector 35 entrance.'),
  m('th6', 420, 'in', 'Arjun Mehta', 'Can my parents join the visit? We will be four people.'),

  m('th7', 27 * 60, 'out', 'Siddharth Pawar', 'नमस्कार अनन्या, आरण्य रेसिडेन्सेसच्या 2 BHK बद्दल बोलायला कधी वेळ आहे?', { translation: 'Hello Ananya, when do you have time to talk about the 2 BHK at Aaranya Residences?' }),
  m('th7', 26 * 60, 'in', 'Ananya Kulkarni', 'मला उद्या संध्याकाळी फोन करा, प्लीज.', { translation: 'Please call me tomorrow evening.' }),

  m('th8', 30 * 60, 'out', 'Automation', 'Aaranya Residences: 2 BHK homes from ₹84 L. Reply YES for a callback.', { automated: true, template: 'Day 3 nudge (SMS)', status: 'delivered' }),
];

export const templates: MessageTemplate[] = [
  { id: 'tp1', name: 'Floor plan follow-up', language: 'English', channel: 'whatsapp', approved: true, body: 'Hi {name}, here is the floor plan for {project}. Would you like to book a site visit this weekend?' },
  { id: 'tp2', name: 'Site visit reminder', language: 'English', channel: 'whatsapp', approved: true, body: 'Reminder: your site visit at {project} is tomorrow at {time}. Reply 1 to confirm or 2 to reschedule.' },
  { id: 'tp3', name: 'Callback (Hindi)', language: 'Hindi', channel: 'whatsapp', approved: true, body: 'नमस्ते {name} जी, हमारे सेल्स एक्सपर्ट आपको आज शाम कॉल करेंगे। कौन सा समय ठीक रहेगा?' },
  { id: 'tp4', name: 'Cost sheet (Marathi)', language: 'Marathi', channel: 'whatsapp', approved: true, body: 'नमस्कार {name}, {project} ची कॉस्ट शीट सोबत जोडली आहे. काही प्रश्न असल्यास कळवा.' },
  { id: 'tp5', name: 'Welcome (Gujarati)', language: 'Gujarati', channel: 'whatsapp', approved: true, body: 'નમસ્તે {name}, {project} માં રસ દાખવવા બદલ આભાર! શું અમે તમને વધુ વિગતો મોકલીએ?' },
  { id: 'tp6', name: 'Price revision notice', language: 'English', channel: 'whatsapp', approved: false, body: 'Hi {name}, prices at {project} will be revised from {date}. Lock today’s price with a token booking.' },
];

/* ---------------- AI calling ---------------- */
export const aiCalls: AICall[] = [
  {
    id: 'c1', leadId: 'L1', status: 'live', startedAt: ago(1), durationSec: 72, language: 'Hindi', agentName: 'Saanvi',
    transcript: [
      { at: 0, speaker: 'ai', text: 'नमस्ते रोहन जी, मैं सान्वी हूँ, सह्याद्री डेवलपर्स की वर्चुअल असिस्टेंट। यह कॉल गुणवत्ता के लिए रिकॉर्ड हो सकती है। क्या अभी दो मिनट बात कर सकते हैं?', translation: 'Namaste Rohan ji, I’m Saanvi, Sahyadri Developers’ virtual assistant. This call may be recorded for quality. Can we talk for two minutes?' },
      { at: 6, speaker: 'customer', text: 'हाँ, बोलिए।', translation: 'Yes, go ahead.' },
      { at: 9, speaker: 'ai', text: 'आपने आरण्य रेसिडेंसेस में 3 BHK देखा था। क्या यह परिवार के रहने के लिए है?', translation: 'You looked at a 3 BHK at Aaranya Residences. Is it for your family to live in?' },
      { at: 16, speaker: 'customer', text: 'जी, हम चार लोग हैं। ऊँची मंज़िल चाहिए, पार्क व्यू हो तो अच्छा।', translation: 'Yes, we are four. We want a higher floor — park view would be nice.' },
      { at: 25, speaker: 'ai', text: 'बिल्कुल। आपका बजट लगभग कितना है?', translation: 'Of course. Roughly what is your budget?' },
      { at: 30, speaker: 'customer', text: 'एक करोड़ बीस लाख तक, थोड़ा ऊपर-नीचे चल जाएगा।', translation: 'Up to 1.2 crore, a little either way is fine.' },
      { at: 40, speaker: 'ai', text: 'समझ गई। होम लोन लेंगे या अपने फंड से?', translation: 'Understood. Will you take a home loan or use your own funds?' },
      { at: 45, speaker: 'customer', text: 'लोन लेंगे, बैंक से बात चल रही है।', translation: 'A loan — we are talking to the bank.' },
      { at: 54, speaker: 'ai', text: 'क्या इस शनिवार या रविवार साइट विज़िट रखें?', translation: 'Shall we schedule a site visit this Saturday or Sunday?' },
      { at: 60, speaker: 'customer', text: 'रविवार सुबह ठीक रहेगा।', translation: 'Sunday morning works.' },
      { at: 66, speaker: 'ai', text: 'रविवार सुबह 11 बजे बुक कर रही हूँ। कन्फ़र्मेशन व्हाट्सऐप पर आएगा।', translation: 'Booking Sunday, 11 am. The confirmation will come on WhatsApp.' },
    ],
    extracted: [
      { label: 'Looking for', value: '3 BHK', at: 9, confirmedAt: 16 },
      { label: 'Purpose', value: 'Self-use, family of four', at: 16, confirmedAt: 25 },
      { label: 'Preference', value: 'High floor, park view', at: 16 },
      { label: 'Budget', value: 'Up to ₹1.2 Cr (flexible)', at: 30 },
      { label: 'Financing', value: 'Home loan, in progress', at: 45, confirmedAt: 54 },
      { label: 'Site visit', value: 'Sun, 11:00', at: 60, confirmedAt: 66 },
    ],
  },
  {
    id: 'c2', leadId: 'L4', status: 'live', startedAt: ago(1), durationSec: 48, language: 'Gujarati', agentName: 'Saanvi',
    transcript: [
      { at: 0, speaker: 'ai', text: 'નમસ્તે મીરાબેન, હું સાન્વી, સહ્યાદ્રી ડેવલપર્સની વર્ચ્યુઅલ આસિસ્ટન્ટ. શું અત્યારે વાત કરી શકીએ?', translation: 'Hello Meeraben, I’m Saanvi, Sahyadri Developers’ virtual assistant. Can we talk now?' },
      { at: 5, speaker: 'customer', text: 'હા, બોલો.', translation: 'Yes, go on.' },
      { at: 8, speaker: 'ai', text: 'સીવુડ્સ ક્રેસ્ટમાં 2 BHK રોકાણ માટે જોઈએ છે કે રહેવા માટે?', translation: 'Is the 2 BHK at Seawoods Crest for investment or to live in?' },
      { at: 15, speaker: 'customer', text: 'રોકાણ માટે. ભાડાની વિગતો મળશે?', translation: 'For investment. Can I get rental details?' },
      { at: 22, speaker: 'ai', text: 'હા, અમારી ટીમ ભાડાની વિગતો મોકલશે. તમારું બજેટ કેટલું છે?', translation: 'Yes, our team will send rental details. What is your budget?' },
      { at: 30, speaker: 'customer', text: 'દોઢ કરોડ આસપાસ.', translation: 'Around 1.5 crore.' },
      { at: 38, speaker: 'ai', text: 'ક્યાં સુધીમાં નક્કી કરવું છે?', translation: 'By when would you like to decide?' },
      { at: 43, speaker: 'customer', text: 'ત્રણ-ચાર મહિનામાં.', translation: 'In three or four months.' },
    ],
    extracted: [
      { label: 'Purpose', value: 'Investment', at: 15, confirmedAt: 22 },
      { label: 'Wants', value: 'Rental details', at: 15 },
      { label: 'Budget', value: 'Around ₹1.5 Cr', at: 30 },
      { label: 'Timeline', value: '3–4 months', at: 43 },
    ],
  },
  {
    id: 'c3', leadId: 'L5', status: 'live', startedAt: ago(1), durationSec: 46, language: 'English', agentName: 'Saanvi',
    transcript: [
      { at: 0, speaker: 'ai', text: 'Hello, this is Saanvi, a virtual assistant from Sahyadri Developers. Which language would you prefer — English, Hindi or Marathi?' },
      { at: 6, speaker: 'customer', text: 'English is fine.' },
      { at: 9, speaker: 'ai', text: 'Thanks. You enquired about Seawoods Crest. Are you looking for a 2 BHK or a 3 BHK?' },
      { at: 15, speaker: 'customer', text: '2 BHK, but I want to see the price list first.' },
      { at: 22, speaker: 'ai', text: 'I’ll send the price list on WhatsApp right after this call. What budget range should I keep in mind?' },
      { at: 30, speaker: 'customer', text: 'I’d rather not say yet.' },
      { at: 36, speaker: 'ai', text: 'No problem. Shall a sales executive call you back this evening?' },
      { at: 42, speaker: 'customer', text: 'Yes, after 7.' },
    ],
    extracted: [
      { label: 'Language', value: 'English', at: 6, confirmedAt: 9 },
      { label: 'Looking for', value: '2 BHK', at: 15, confirmedAt: 22 },
      { label: 'Budget', at: 30 },
      { label: 'Callback', value: 'Today after 19:00', at: 42 },
    ],
  },
  { id: 'c4', leadId: 'L2', status: 'completed', startedAt: ago(26 * 60), durationSec: 220, language: 'Marathi', agentName: 'Saanvi', outcome: 'Qualified', sentiment: 'positive',
    summary: 'Wants a 2 BHK at Aaranya Residences for self-use within 3 months. Budget ₹84–90 L, home loan pre-approved. Asked for a callback from a person tomorrow evening.',
    transcript: [
      { at: 0, speaker: 'ai', text: 'नमस्कार अनन्या, मी सान्वी, सह्याद्री डेव्हलपर्सची व्हर्च्युअल असिस्टंट.', translation: 'Hello Ananya, I’m Saanvi, Sahyadri Developers’ virtual assistant.' },
      { at: 5, speaker: 'customer', text: 'हो, बोला.', translation: 'Yes, go ahead.' },
    ], extracted: [{ label: 'Budget', value: '₹84–90 L', at: 60, confirmedAt: 80 }, { label: 'Financing', value: 'Loan pre-approved', at: 120, confirmedAt: 130 }] },
  { id: 'c5', leadId: 'L3', status: 'completed', startedAt: ago(2 * 24 * 60), durationSec: 312, language: 'English', agentName: 'Saanvi', outcome: 'Site visit booked', sentiment: 'positive',
    summary: 'Upgrading from a 2 BHK; ready to move. Budget ₹1.2–1.35 Cr, own funds plus 50% loan. Site visit booked for Saturday 11:00.', transcript: [], extracted: [] },
  { id: 'c6', leadId: 'L7', status: 'no_answer', startedAt: ago(5 * 60), durationSec: 0, language: 'Hindi', agentName: 'Saanvi', outcome: 'No answer (2nd attempt)', summary: 'No answer twice. Next attempt scheduled per calling hours; automation paused after 3 attempts.', transcript: [], extracted: [] },
  { id: 'c7', leadId: 'L10', status: 'completed', startedAt: ago(3 * 24 * 60), durationSec: 170, language: 'Hindi', agentName: 'Saanvi', outcome: 'Not a fit', sentiment: 'neutral',
    summary: 'Budget around ₹38 L — below the starting price of Aaranya Residences. Offered to notify about smaller units; customer agreed.', transcript: [], extracted: [] },
  { id: 'c8', leadId: 'L11', status: 'completed', startedAt: ago(4 * 24 * 60), durationSec: 270, language: 'Hindi', agentName: 'Saanvi', outcome: 'Site visit booked', sentiment: 'positive',
    summary: 'Family moving from Thane. 2 BHK, budget ₹85–90 L. Site visit booked; asked about school distance.', transcript: [], extracted: [] },
  { id: 'c9', leadId: 'L12', status: 'failed', startedAt: ago(6 * 60), durationSec: 0, language: 'Marathi', agentName: 'Saanvi', outcome: 'Number unreachable', summary: 'Network said the number was unreachable. Moved to WhatsApp follow-up.', transcript: [], extracted: [] },
];

export const aiCallStats: AICallStats = { placedToday: 186, connectedPct: 64, qualifiedPct: 38, avgDurationSec: 214, minutesThisMonth: 6_420, minutesLimit: 10_000 };

export const agentConfig: AgentConfig = {
  name: 'Saanvi', voice: 'Saanvi · warm', languages: ['Hindi', 'English', 'Marathi', 'Gujarati'], defaultLanguage: 'Hindi',
  greeting: 'Namaste! I’m Saanvi, a virtual assistant calling from Sahyadri Developers about your enquiry for {project}. Is this a good time to talk for two minutes?',
  disclosure: 'I’m an AI assistant, and this call may be recorded for quality.',
  questions: [
    { id: 'q1', text: 'Which configuration are you looking for?', field: 'Property type', required: true },
    { id: 'q2', text: 'What budget range are you considering?', field: 'Budget', required: true },
    { id: 'q3', text: 'Is this for your own use or an investment?', field: 'Purpose', required: true },
    { id: 'q4', text: 'When are you planning to buy?', field: 'Timeline', required: false },
    { id: 'q5', text: 'Will you take a home loan?', field: 'Financing', required: false },
    { id: 'q6', text: 'Would you like to visit the site this weekend?', field: 'Site visit', required: false },
  ],
  handoff: { onRequest: true, onNegative: true, budgetAboveLakh: 200 },
  hours: { start: '10:00', end: '19:00', days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
  maxAttempts: 3, respectDnd: true, recordCalls: true,
};

/* ---------------- Automation ---------------- */
export const automations: Automation[] = [
  { id: 'a1', name: 'New lead: welcome and qualify', description: 'Welcome on WhatsApp, qualify with an AI call, then hand qualified leads to the team.', enabled: true, trigger: 'lead_created', updatedAt: '2026-12-08',
    steps: [
      { id: 's1', kind: 'whatsapp', templateId: 'tp5' },
      { id: 's2', kind: 'wait', hours: 1 },
      { id: 's3', kind: 'ai_call', goal: 'Qualify: property type, budget, purpose, timeline' },
      { id: 's4', kind: 'condition', field: 'qualified', ifFalse: 'stop' },
      { id: 's5', kind: 'assign', ownerId: 'round_robin' },
      { id: 's6', kind: 'move_stage', stage: 'sales_conversation' },
    ], stats: { enrolled: 2480, active: 312, completed: 1876, exitedPct: 12 } },
  { id: 'a2', name: 'No reply: gentle nudges', description: 'If a lead goes quiet, nudge twice and try one more AI call.', enabled: true, trigger: 'no_reply', updatedAt: '2026-12-05',
    steps: [
      { id: 's1', kind: 'wait', hours: 24 },
      { id: 's2', kind: 'whatsapp', templateId: 'tp1' },
      { id: 's3', kind: 'wait', hours: 48 },
      { id: 's4', kind: 'condition', field: 'replied', ifFalse: 'continue' },
      { id: 's5', kind: 'ai_call', goal: 'Check interest; offer a callback from a person' },
    ], stats: { enrolled: 864, active: 141, completed: 602, exitedPct: 14 } },
  { id: 'a3', name: 'Site visit reminders', description: 'Confirm the visit and remind the day before.', enabled: true, trigger: 'site_visit_booked', updatedAt: '2026-11-29',
    steps: [
      { id: 's1', kind: 'whatsapp', templateId: 'tp2' },
      { id: 's2', kind: 'wait', hours: 24 },
      { id: 's3', kind: 'whatsapp', templateId: 'tp2' },
    ], stats: { enrolled: 214, active: 18, completed: 190, exitedPct: 3 } },
  { id: 'a4', name: 'Negotiation follow-up', description: 'Draft — keep negotiation leads warm with the cost sheet and a manager callback.', enabled: false, trigger: 'stage_changed', triggerStage: 'negotiation', updatedAt: '2026-12-10',
    steps: [
      { id: 's1', kind: 'whatsapp', templateId: 'tp4' },
      { id: 's2', kind: 'wait', hours: 72 },
      { id: 's3', kind: 'assign', ownerId: 'e1' },
    ], stats: { enrolled: 0, active: 0, completed: 0, exitedPct: 0 } },
];
