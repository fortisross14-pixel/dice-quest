// What can be bought where. Food is eaten on the spot and heals a little.

export interface ShopItem {
  name: string
  price: number
  description: string
  /** Eaten or drunk at once, restoring this much health. */
  heal?: number
}

export const SHOPS: Record<string, { name: string; items: ShopItem[] }> = {
  loc_tallow_street: {
    name: 'Noodle counter',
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
    items: [{ name: 'Coffee', price: 4, description: 'Strong enough to stand a spoon in.', heal: 1 }],
  },
  loc_neon_mile: {
    name: 'Skewer cart',
    items: [{ name: 'Chilli skewers', price: 7, description: 'Charcoal, chilli and grease.', heal: 2 }],
  },
}

/** Sold only by a criminal who trusts you. */
export const UNDER_THE_COUNTER: ShopItem[] = [
  { name: 'Pistol', price: 350, description: 'Unregistered. Two shots a second if you need them.' },
  { name: 'Brass knuckles', price: 40, description: 'Your fists, but worse for them.' },
]
