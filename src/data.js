import MENU from '../menu-data.json';

export default MENU;
export const photo = (id) => `/assets/items/${id}.jpg`;
export const fmt = (n) => `${n} ${MENU.currency}`;

export const itemById = Object.fromEntries(MENU.items.map((i) => [i.id, i]));
export const addonById = Object.fromEntries(
  ['beef', 'chicken', 'sauces'].flatMap((g) => MENU.addons[g] || []).map((a) => [a.id, a])
);

export function lineUnit(line) {
  const item = itemById[line.id];
  if (!item) return 0;
  let unit = item.sizes ? item.sizes[line.size || 'M'] : item.price;
  (line.addons || []).forEach((aid) => { unit += (addonById[aid] || { price: 0 }).price; });
  return unit;
}
export function lineTotal(line) { return lineUnit(line) * line.qty; }

export function lineLabel(line) {
  const item = itemById[line.id];
  if (!item) return line.id;
  const parts = [item.name];
  if (item.sizes) parts.push(line.size === 'L' ? 'كبير' : 'وسط');
  (line.addons || []).forEach((aid) => parts.push((addonById[aid] || {}).name || aid));
  return parts.join(' + ');
}

// توحيد رقم الموبايل المصري — يرجع 10 أرقام تبدأ بـ 1 أو null
export function normalizePhone(raw) {
  let p = String(raw || '').replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (p.startsWith('0020')) p = p.slice(4);
  else if (p.startsWith('20') && p.length >= 12) p = p.slice(2);
  if (p.startsWith('0')) p = p.slice(1);
  return /^1[0125][0-9]{8}$/.test(p) ? p : null;
}

export const STATUS_TXT = {
  new: 'تم استلام الطلب',
  confirmed: 'تم التأكيد — جاري التحضير',
  out: 'خرج للتوصيل',
  delivered: 'تم التوصيل',
  cancelled: 'ملغي',
};

export const STATUS_CLS = {
  new: 'new',
  confirmed: 'confirmed',
  out: 'out',
  delivered: 'delivered',
  cancelled: 'cancelled',
  local: 'local',
};
