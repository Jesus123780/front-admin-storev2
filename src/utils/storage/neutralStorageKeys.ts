/**
 * Browser keys used to start with the product name. They now start with `pos`, so the product can
 * be renamed without losing anything. This script moves what earlier versions stored (including an
 * unconfirmed cash sale and the idempotency key of a cancellation), recognising each key by what
 * follows the prefix. Runs in <head>, before any component reads the storage.
 */
const STORED = [
  'aside\\.recents', 'recentOrders', 'orders\\.table', 'purchases\\.',
  'financial-activity:seen', 'financial-cancellation:attempt', 'rewards:', 'products:list-layout',
  'pos-sale-panel', 'cash-register:', 'pending-cash-sale:'
].join('|')

export const NEUTRAL_STORAGE_KEYS_SCRIPT = `(function(){var re=/^(?!pos[:.])[a-z]+([:.](?:${STORED}).*)$/;['localStorage','sessionStorage'].forEach(function(n){try{var s=window[n],k=[],i;for(i=0;i<s.length;i++)k.push(s.key(i));k.forEach(function(o){var m=re.exec(o);if(!m)return;var t='pos'+m[1];if(s.getItem(t)===null)s.setItem(t,s.getItem(o));s.removeItem(o)})}catch(e){}})})();`
