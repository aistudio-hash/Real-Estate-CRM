/** What the bell says about client requests and recharges. The database (or the demo) gives the facts, this gives the words. */
import { POTS, type Pot } from './billing';

export interface Alert {
  id: string; at: string;
  /** To Amuwa: asked, yes, no, recharge_asked; task: to whoever does the work. The rest goes to the client's admin. */
  what: 'asked' | 'yes' | 'no' | 'task' | 'recharge_asked' | 'accepted' | 'price' | 'price_waiting' | 'declined' | 'recharge_added' | 'recharge_declined';
  client: string; title: string; price: number | null; pot: Pot | null; quantity: number | null;
}
const rupees = (n: number | null) => '₹' + (n ?? 0).toLocaleString('en-IN');

/** Who it is from, the line under it, and the page it opens. */
export function alertText(a: Alert): { from: string; text: string; link: string } {
  const amount = a.pot === 'calls' ? `${rupees(a.quantity)} of AI calling credit` : a.pot === 'pages' ? `${a.quantity} more project page${a.quantity === 1 ? '' : 's'}` : `${(a.quantity ?? 0).toLocaleString('en-IN')} WhatsApp messages`;
  const pot = a.pot ? POTS[a.pot].label : '';
  const client = (text: string, link: string) => ({ from: a.client, text, link }), amuwa = (text: string, link: string) => ({ from: 'Amuwa', text, link });
  switch (a.what) {
    case 'asked': return client(`New request: ${a.title}`, '/admin/requests');
    case 'yes': return client(`Said yes to ${rupees(a.price)}: ${a.title}`, '/admin/requests');
    case 'no': return client(`Said no to ${rupees(a.price)}: ${a.title}`, '/admin/requests');
    case 'task': return client(`Said yes, so this is your task now: ${a.title}`, '/admin/work');
    case 'recharge_asked': return client(`Asks for ${amount}`, '/admin/billing');
    case 'accepted': return amuwa(`Said yes to your request: ${a.title}`, '/requests');
    case 'price': return amuwa(`Gave a price of ${rupees(a.price)}: ${a.title}`, '/requests');
    case 'price_waiting': return amuwa(`Needs your yes or no to ${rupees(a.price)}: ${a.title}`, '/requests');
    case 'declined': return amuwa(`Declined your request: ${a.title}`, '/requests');
    case 'recharge_added': return amuwa(`Added your recharge: ${pot}`, '/plan');
    case 'recharge_declined': return amuwa(`Declined your recharge: ${pot}`, '/plan');
  }
}
