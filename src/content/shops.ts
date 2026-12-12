// What can be bought where. Food is eaten on the spot and heals a little.

export interface ShopItem {
  name: string
  price: number
  description: string
  /** Eaten or drunk at once, restoring this much health. */
  heal?: number
  /** Kept, not eaten: how many you get. */
  quantity?: number
}

export interface Shop {
  name: string
  /** The thing you buy at: a counter, cart or stall, matched by its name. With none, staff sell. */
  stand?: RegExp
  items: ShopItem[]
}

/** Shops of the base world's places. */
export const SHOPS: Record<string, Shop> = {
  loc_tallow_street: {
    name: 'Noodle counter',
    stand: /noodle/i,
    items: [
      { name: 'Bowl of noodles', price: 8, description: 'Hot, salty and filling.', heal: 3 },
      { name: 'Umbrella', price: 12, description: 'Black, cheap, will last a week.' },
    ],
  },
  loc_stopped_clock: {
    name: 'The bar',
    items: [
      { name: 'Whisky', price: 6, description: 'Takes the edge off.', heal: 1 },
      { name: 'Bar snacks', price: 4, description: 'Peanuts of uncertain age.', heal: 1 },
    ],
  },
  loc_stair_market: {
    name: 'Market stalls',
    stand: /stall|market/i,
    items: [
      { name: 'Burner phone', price: 30, description: 'Prepaid, no questions.' },
      { name: 'Kitchen knife', price: 25, description: 'Sharp enough to matter in a fight.' },
      { name: 'Crowbar', price: 20, description: 'Opens doors. Also heads.' },
      { name: 'First-aid kit', price: 40, description: 'Use it to patch up 6 health.' },
      { name: 'Hot bun', price: 3, description: 'Sweet, steaming, gone in three bites.', heal: 1 },
    ],
  },
  loc_clocktower_square: {
    name: 'Coffee cart',
    stand: /coffee cart/i,
    items: [{ name: 'Coffee', price: 4, description: 'Strong enough to stand a spoon in.', heal: 1 }],
  },
  loc_neon_mile: {
    name: 'Skewer cart',
    stand: /skewer/i,
    items: [{ name: 'Chilli skewers', price: 7, description: 'Charcoal, chilli and grease.', heal: 2 }],
  },
}

/** Shops in the city's buildings, by kind of building (content/city.ts). */
export const TYPE_SHOPS: Record<string, Shop> = {
  cafe: {
    name: 'Café counter', stand: /coffee machine|cake/i,
    items: [
      { name: 'Coffee', price: 4, description: 'Hot and strong.', heal: 1 },
      { name: 'Slice of cake', price: 5, description: 'The last-but-one slice.', heal: 1 },
    ],
  },
  diner: {
    name: 'Diner', stand: /grill|menu/i,
    items: [
      { name: 'Burger and chips', price: 9, description: 'Greasy and perfect.', heal: 3 },
      { name: 'Mug of tea', price: 2, description: 'Stewed. Two sugars whether you like it or not.', heal: 1 },
    ],
  },
  grocer: {
    name: 'Corner shop', stand: /till|fridge/i,
    items: [
      { name: 'Groceries', price: 14, quantity: 3, description: 'Three meals\' worth, corner-shop prices.' },
      { name: 'Sandwich', price: 5, description: 'Cheese and pickle, squashed.', heal: 2 },
      { name: 'Umbrella', price: 12, description: 'Black, cheap, will last a week.' },
      { name: 'Torch', price: 10, description: 'Batteries included, mostly.' },
    ],
  },
  pharmacy: {
    name: 'Pharmacy', stand: /counter/i,
    items: [
      { name: 'Painkillers', price: 8, description: 'Takes the edge off a beating.', heal: 2 },
      { name: 'First-aid kit', price: 40, description: 'Use it to patch up 6 health.' },
    ],
  },
  bar: {
    name: 'Bar',
    items: [
      { name: 'Pint of beer', price: 5, description: 'Cold, flat, welcome.', heal: 1 },
      { name: 'Whisky', price: 6, description: 'Takes the edge off.', heal: 1 },
    ],
  },
  supermarket: {
    name: 'Supermarket', stand: /checkout|fresh food/i,
    items: [
      { name: 'Groceries', price: 12, quantity: 3, description: 'Three meals\' worth. Cook them at home: cheaper than eating out.' },
      { name: 'Sandwich', price: 4, description: 'Meal deal, minus the deal.', heal: 2 },
      { name: 'Umbrella', price: 10, description: 'Black, cheap, will last a week.' },
    ],
  },
  bookshop: {
    name: 'Bookshop', stand: /till|book table/i,
    items: [{ name: 'Paperback', price: 8, quantity: 1, description: 'Something to read at home: fun if you like reading, and you learn a little.' }],
  },
  pub: {
    name: 'Pub', stand: /quiz board|pool table/i,
    items: [
      { name: 'Pint of beer', price: 5, description: 'Cold, flat, welcome.', heal: 1 },
      { name: 'Chips', price: 4, description: 'Salt, vinegar, paper cone.', heal: 2 },
    ],
  },
  store: {
    name: 'Store', stand: /sales counter/i,
    items: [{ name: 'Paperback', price: 9, quantity: 1, description: 'From the book corner on the second floor.' }, { name: 'Torch', price: 10, description: 'Batteries included, mostly.' }],
  },
  club: {
    name: 'Club bar', stand: /bar counter/i,
    items: [{ name: 'Cocktail', price: 12, description: 'Blue, sweet and mostly ice.', heal: 1 }],
  },
}

/** Sold only by a criminal who trusts you. */
export const UNDER_THE_COUNTER: ShopItem[] = [
  { name: 'Pistol', price: 350, description: 'Unregistered. Two shots a second if you need them.' },
  { name: 'Brass knuckles', price: 40, description: 'Your fists, but worse for them.' },
]
