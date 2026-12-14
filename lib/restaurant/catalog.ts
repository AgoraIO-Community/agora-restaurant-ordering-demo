export type RestaurantId = 'north-pier' | 'stack-burger' | 'mesa-bowl';
export interface ModifierOption { id: string; name: string; priceCents: number; available?: boolean }
export interface ModifierGroup { id: string; name: string; min: number; max: number; options: ModifierOption[] }
export interface MenuItem { id: string; name: string; category: string; description: string; prices: Record<string, number>; toppings: string[]; soldOut?: boolean; modifierGroups: ModifierGroup[] }
export interface RestaurantProfile { id: RestaurantId; business: string; subtitle: string; timeZone: string; currency: string; hours: string; voiceEnv: string; persona: string; menu: MenuItem[] }
const option = (id: string, priceCents = 0): ModifierOption => ({ id, name: id.replaceAll('-', ' '), priceCents });
const group = (id: string, name: string, options: ModifierOption[], min = 0, max = 1): ModifierGroup => ({ id, name, options, min, max });
const burgerGroups = [group('cheese', 'Cheese', [option('cheddar', 100), option('american', 100)]), group('meal', 'Make it a meal', [option('make-meal')]), group('side', 'Meal side (required with meal)', [option('fries',250),option('large-fries',350)]), group('drink', 'Meal drink (required with meal)', [option('soda',250),option('water',200)])];
const mexicanGroups = [group('protein', 'Protein', [option('chicken'), option('steak', 200), option('vegetables')], 1), group('rice', 'Rice', [option('white-rice'), option('brown-rice'), option('no-rice')], 1), group('beans', 'Beans', [option('black-beans'), option('pinto-beans'), option('no-beans')], 1), group('extras', 'Extras', [option('guacamole', 200), option('queso', 150), option('salsa')], 0, 3)];
const item = (id: string, name: string, category: string, prices: Record<string, number>, toppings: string[] = [], modifierGroups: ModifierGroup[] = [], soldOut = false): MenuItem => ({ id, name, category, prices, toppings, modifierGroups, soldOut, description: `${name}, prepared to order. Ingredients: ${toppings.join(', ') || 'ask staff for ingredient details'}. Allergen and cross-contact information is not verified.` });
const base = { timeZone: 'America/New_York', currency: 'USD', hours: '11 AM to 10 PM Boston time' };
export const RESTAURANTS: RestaurantProfile[] = [
  { ...base, id: 'north-pier', business: 'North Pier Pizza', subtitle: 'Neighborhood pizza counter', voiceEnv: 'RESTAURANT_PIZZA_VOICE_ID', persona: 'Warm, concise neighborhood pizza counter assistant.', menu: [
    item('garden', 'Garden Pizza', 'Pizzas', {medium:1600,large:2000}, ['mushrooms','onions','bell peppers']), item('margherita','Margherita Pizza','Pizzas',{medium:1400,large:1800},['mozzarella','basil']), item('pepperoni','Pepperoni Pizza','Pizzas',{medium:1700,large:2100},['pepperoni','mozzarella']), item('knots','Garlic Knots','Sides',{regular:600}), item('lemonade','House Lemonade','Drinks',{regular:350},[],[],true), item('soda','Sparkling Lemon Soda','Drinks',{regular:350})]},
  { ...base, id:'stack-burger',business:'Stack Burger',subtitle:'Burgers, fries and good company',voiceEnv:'RESTAURANT_BURGER_VOICE_ID',persona:'Friendly, efficient burger counter assistant. Do not repeatedly upsell.',menu:[
    item('classic','Classic Burger','Burgers',{single:800,double:1100},['lettuce','tomato','onion','pickles'],burgerGroups), item('garden-patty','Garden Patty Burger','Burgers',{single:900},['lettuce','tomato'],burgerGroups), item('fries','Fries','Sides',{regular:400,large:550}),item('fountain','Fountain Drink','Drinks',{regular:300}),item('shake','Vanilla Shake','Drinks',{regular:500},[],[],true)]},
  { ...base, id:'mesa-bowl',business:'Mesa Bowl',subtitle:'Build your bowl, your way',voiceEnv:'RESTAURANT_MEXICAN_VOICE_ID',persona:'Calm, concise assembly-line assistant. Ask one missing required choice at a time.',menu:[
    item('bowl','Build a Bowl','Meals',{regular:1000},[],mexicanGroups),item('burrito','Build a Burrito','Meals',{regular:1100},[],mexicanGroups),item('chips','Chips & Salsa','Sides',{regular:400}),item('agua','Agua Fresca','Drinks',{regular:350}),item('water','Sparkling Water','Drinks',{regular:250},[],[],true)]},
];
export function restaurantProfile(id: string = 'north-pier'): RestaurantProfile {
  const profile = RESTAURANTS.find(p => p.id === id);
  if (!profile) throw new Error('Unknown restaurant.');
  return profile;
}
export interface DailySpecial { id: string; itemId: string; size: string; name: string; discountCents: number; priceCents: number }
export function dailySpecials(id: string, now = Date.now()) {
  const profile = restaurantProfile(id);
  const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: profile.timeZone, year:'numeric',month:'2-digit',day:'2-digit' }).format(now);
  const weekday = new Intl.DateTimeFormat('en-US',{timeZone:profile.timeZone,weekday:'long'}).format(now);
  const day = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].indexOf(weekday);
  const candidates = profile.menu.filter(i => !i.soldOut);
  const featured = candidates[day % candidates.length];
  const size = Object.keys(featured.prices)[0];
  const discountCents = [100,150,200,100,150,200,250][day];
  // Resolve next local midnight by advancing minutes. Handles DST without assuming a fixed UTC offset.
  let validUntil = now - (now % 60_000) + 60_000;
  const dateFormatter = new Intl.DateTimeFormat('en-CA',{timeZone:profile.timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
  while (dateFormatter.format(validUntil) === localDate) validUntil += 60_000;
  const specials: DailySpecial[] = [{id: `${id}:${localDate}`,itemId:featured.id,size,name:`${weekday} ${featured.name} special`,discountCents,priceCents:featured.prices[size]-discountCents}];
  return {localDate,weekday,timeZone:profile.timeZone,specialsVersion:`${id}:${localDate}:1`,validUntil,specials};
}
export function restaurantCatalog(id: string, now = Date.now()) { return {...restaurantProfile(id), ...dailySpecials(id,now)}; }
