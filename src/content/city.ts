// The city's street grid and the kinds of building that line its streets.
// Everything here is data: the engine (engine/city.ts) lays the city out from it
// at the start of each game, with fresh buildings and names every time.

/** Two rows of six streets, two to a district, joined end to end and across. */
export interface StreetSpec {
  id: string
  name: string
  district: string
  /** Grid position: column 0–5, row 0 (uptown) or 1 (by the water). */
  col: number
  row: number
  /** An existing place in the base world, or a new street. */
  existing?: boolean
  kind?: 'street' | 'square'
  description?: string
  /** The buildings on this street, by type, door A to H; the base world's own come first. */
  lots: string[]
}

export const STREETS: StreetSpec[] = [
  // The Narrows: the university quarter.
  { id: 'loc_stair_market', name: 'Stair Market', district: 'The Narrows', col: 0, row: 0, existing: true,
    lots: ['bookshop', 'pub', 'cafe', 'flats', 'grocer', 'flats', 'diner', 'library'] },
  { id: 'loc_kiln_lane', name: 'Kiln Lane', district: 'The Narrows', col: 1, row: 0,
    description: 'The university: a college in old red brick, a library with a green dome, and a pub that has heard every argument twice.',
    lots: ['college', 'college', 'library', 'pub', 'store', 'flats', 'flats', 'house'] },
  // Meridian Hill: the centre.
  { id: 'loc_clocktower_square', name: 'Clocktower Square', district: 'Meridian Hill', col: 2, row: 0, existing: true,
    lots: ['office', 'store', 'cafe', 'police', 'office', 'cinema', 'flats', 'pharmacy'] },
  { id: 'loc_chancery_row', name: 'Chancery Row', district: 'Meridian Hill', col: 3, row: 0,
    description: 'Offices with brass plates, a gym with glass walls, and a sandwich bar that knows every clerk by name.',
    lots: ['office', 'gym', 'diner', 'office', 'flats', 'clinic', 'bar', 'grocer'] },
  // Glasshouse: the rich, around a park.
  { id: 'loc_halden_plaza', name: 'Halden Plaza', district: 'Glasshouse', col: 4, row: 0, existing: true,
    lots: ['office', 'tower', 'cafe', 'tower', 'mansion', 'clinic', 'gym', 'store'] },
  { id: 'loc_corvin_park', name: 'Corvin Park', district: 'Glasshouse', col: 5, row: 0, kind: 'square',
    description: 'A private-feeling park of clipped lawns and old trees, lined with houses that cost more than a street in Ropewalk.',
    lots: ['mansion', 'mansion', 'mansion', 'cafe', 'mansion', 'mansion', 'mansion', 'hall'] },
  // Lantern Row: shops, food and nights out.
  { id: 'loc_neon_mile', name: 'The Neon Mile', district: 'Lantern Row', col: 0, row: 1, existing: true,
    lots: ['diner', 'diner', 'theatre', 'club', 'cafe', 'furniture', 'bar', 'flats'] },
  { id: 'loc_paper_street', name: 'Paper Street', district: 'Lantern Row', col: 1, row: 1,
    description: 'Shops in old print works: furniture, records, a noodle bar, and a market hall that smells of oranges.',
    lots: ['furniture', 'diner', 'cafe', 'store', 'grocer', 'flats', 'club', 'empty'] },
  // Ropewalk: working people, flats and terraces.
  { id: 'loc_tallow_street', name: 'Tallow Street', district: 'Ropewalk', col: 2, row: 1, existing: true,
    lots: ['supermarket', 'laundromat', 'flats', 'flats', 'house'] },
  { id: 'loc_hawser_lane', name: 'Hawser Lane', district: 'Ropewalk', col: 3, row: 1,
    description: 'Rope sheds turned into flats and workshops. A chip shop, a boxing gym and a corner shop that never closes.',
    lots: ['flats', 'house', 'house', 'grocer', 'gym', 'workshop', 'flats', 'diner'] },
  // Saltmarsh Flats: family houses by the water, and the port gate.
  { id: 'loc_gate_nine', name: 'Gate Nine', district: 'Saltmarsh Flats', col: 4, row: 1, existing: true,
    lots: ['warehouse', 'warehouse', 'house', 'house', 'supermarket', 'diner', 'motel', 'police'] },
  { id: 'loc_brine_road', name: 'Brine Road', district: 'Saltmarsh Flats', col: 5, row: 1,
    description: 'Semi-detached houses with little front gardens, a school run every morning, and the gulls from the port.',
    lots: ['house', 'house', 'house', 'house', 'house', 'clinic', 'hall', 'grocer'] },
]

/** What a building is for. */
export interface BuildingType {
  id: string
  /** Map layout and 3D furniture: a kind from engine/prefabs.ts. */
  kind: string
  /** Names: {street}, {surname}, {first}, {n} and {thing} are filled in. */
  names: string[]
  /** One line, shown on the sign. */
  sign: string
  description: string[]
  objects: { name: string; description: string }[]
  /** How many residents it can house. */
  homes: number
  /** For homes: who lives there. */
  cls?: 'rich' | 'middle' | 'working' | 'poor'
  /** Words in a job that put someone to work here. */
  jobs: RegExp
  /** Open, and staffed, from and until (hours; past midnight runs over). */
  hours: [number, number]
  /** Facade and roof colours in 3D. */
  colour: number
  awning: number
}

export const BUILDING_TYPES: BuildingType[] = [
  {
    id: 'flats', kind: 'apartment', homes: 8, cls: 'working', jobs: /caretaker|landlord/, hours: [8, 18], colour: 0xf2a68c, awning: 0x3a6ad8,
    names: ['{street} flats, no. {n}', '{surname} House', 'Number {n}, {street}'], sign: 'Flats',
    description: ['A narrow block of flats: a stairwell that smells of other people\'s dinners, post piled by the door, a lift that has been broken since spring.'],
    objects: [{ name: 'Bed', description: 'A double bed, a lamp, a pile of clothes on the chair.' }, { name: 'Kitchenette', description: 'Two rings, a kettle and a fridge that hums.' }, { name: 'Sofa and TV', description: 'A sofa that has seen things, and a television.' }, { name: 'Bookshelf', description: 'Paperbacks, a plant that needs water, a stack of post.' }, { name: 'Wardrobe', description: 'One door sticks.' }, { name: 'Dining table', description: 'Two chairs, one wobbly.' }],
  },
  {
    id: 'house', kind: 'apartment', homes: 4, cls: 'middle', jobs: /^$/, hours: [0, 0], colour: 0xf0e4cc, awning: 0x2e9a8e,
    names: ['{n} {street}', 'The {surname} place'], sign: 'House',
    description: ['A terraced house, two up two down, with a front room that is too warm and a kitchen that is too small.'],
    objects: [{ name: 'Bed', description: 'A big bed under a sloping ceiling.' }, { name: 'Kitchenette', description: 'A proper kitchen: oven, fridge, a table by the window.' }, { name: 'Sofa and TV', description: 'A corner sofa and a big television.' }, { name: 'Bookshelf', description: 'Family photos between the books.' }, { name: 'Bathroom', description: 'A bath with a shower over it and a heated towel rail.' }, { name: 'Dining table', description: 'Seats six, used by two.' }],
  },
  {
    id: 'tower', kind: 'apartment', homes: 10, cls: 'rich', jobs: /doorman|concierge|porter/, hours: [0, 24], colour: 0x9cc4ec, awning: 0x2e2e36,
    names: ['{thing} Tower', 'The {thing}'], sign: 'Residences',
    description: ['An apartment tower with a doorman, a lobby that echoes and a view nobody inside has time to look at.'],
    objects: [{ name: 'Bed', description: 'Crisp sheets, a view of the whole city.' }, { name: 'Kitchenette', description: 'Stone worktops, a coffee machine that costs more than a car.' }, { name: 'Sofa and TV', description: 'A long white sofa facing a screen the size of a wall.' }, { name: 'Window', description: 'Floor to ceiling. The harbour lights.' }, { name: 'Bathroom', description: 'A rain shower and heated floors.' }, { name: 'Desk', description: 'Glass, empty, expensive.' }],
  },
  {
    id: 'motel', kind: 'apartment', homes: 6, cls: 'poor', jobs: /motel|receptionist|night porter/, hours: [0, 24], colour: 0xf4d58a, awning: 0xe84a5a,
    names: ['The {thing} Motel', '{surname}\'s Motor Inn'], sign: 'Motel · Vacancy',
    description: ['A motel of twenty rooms around a car park, an ice machine that works and a reception that smells of coffee.'],
    objects: [{ name: 'Reception desk', description: 'A bell, a book and a key board missing most of its keys.' }, { name: 'Ice machine', description: 'Humming loudly.' }],
  },
  {
    id: 'bar', kind: 'bar', homes: 0, jobs: /bar owner|bartender|barman|barmaid|landlady|publican/, hours: [16, 2], colour: 0xc86848, awning: 0x2e2e36,
    names: ['The {thing}', 'The {thing} and {thing2}', '{surname}\'s'], sign: 'Bar',
    description: ['A pub with sticky tables, a dartboard nobody uses and regulars who all turn to look when the door opens.'],
    objects: [{ name: 'Dartboard', description: 'Riddled with holes, none of them near the middle.' }, { name: 'Jukebox', description: 'Mostly the same six songs.' }],
  },
  {
    id: 'club', kind: 'bar', homes: 0, jobs: /doorman|bouncer|dj|performer|singer|dancer|promoter|club/, hours: [21, 4], colour: 0x7a52c0, awning: 0xff5a8a,
    names: ['Club {thing}', 'The {thing} Room', '{thing}'], sign: 'Club',
    description: ['A club with a velvet rope, a bass you feel in your teeth and a back room you need to know someone to see.'],
    objects: [{ name: 'Stage', description: 'A low stage with a microphone and a lot of tape on the floor.' }, { name: 'Bar counter', description: 'Lit from below, sticky from above.' }],
  },
  {
    id: 'theatre', kind: 'other', homes: 0, jobs: /actor|actress|performer|stagehand|usher|box office|director/, hours: [12, 23], colour: 0xe88a7a, awning: 0xf2b630,
    names: ['The {thing} Theatre', 'The Old {thing}'], sign: 'Theatre',
    description: ['A theatre with gold paint coming off the balconies and a box office window that is always about to close.'],
    objects: [{ name: 'Box office', description: 'Sold out tonight. Sold out tomorrow.' }, { name: 'Poster', description: 'A play nobody has heard of, starring someone everybody has.' }],
  },
  {
    id: 'cafe', kind: 'shop_small', homes: 0, jobs: /barista|cafe|café|coffee|baker|waiter|waitress/, hours: [7, 17], colour: 0xf6c0a0, awning: 0x2e9a8e,
    names: ['{first}\'s Café', 'The {thing} Café', '{thing} Coffee'], sign: 'Café',
    description: ['A café with steamed-up windows, chalkboard prices and one table by the radiator that everyone wants.'],
    objects: [{ name: 'Coffee machine', description: 'Chrome, hissing, older than the owner.' }, { name: 'Cake stand', description: 'Two slices of something left.' }],
  },
  {
    id: 'diner', kind: 'bar', homes: 0, jobs: /cook|chef|waiter|waitress|diner|fry/, hours: [6, 24], colour: 0xa8d898, awning: 0xe84a5a,
    names: ['{first}\'s Diner', 'The {thing} Grill', '{surname}\'s Noodle Bar', 'The Chip Shop'], sign: 'Food',
    description: ['Formica tables, a grill hissing behind the counter and a menu that has not changed in twenty years.'],
    objects: [{ name: 'Grill', description: 'Something is always on it.' }, { name: 'Menu board', description: 'Everything comes with chips.' }],
  },
  {
    id: 'grocer', kind: 'shop_small', homes: 0, jobs: /shopkeeper|shop owner|grocer|cashier|stall|market|corner shop|newsagent/, hours: [7, 22], colour: 0xf4d58a, awning: 0x3aa87a,
    names: ['{surname}\'s Grocery', '{street} Mini Market', 'The Corner Shop'], sign: 'Grocery',
    description: ['A corner shop with everything somewhere: bread, batteries, lottery tickets and a cat asleep on the newspapers.'],
    objects: [{ name: 'Till', description: 'A scratched counter and a bell that rings when you lean on it.' }, { name: 'Fridge', description: 'Milk, beer, and something nobody claims.' }],
  },
  {
    id: 'laundromat', kind: 'shop_small', homes: 0, jobs: /laundr/, hours: [7, 22], colour: 0x9fd8c8, awning: 0x3a7ae8,
    names: ['{street} Laundrette', 'Suds', 'The Wash House'], sign: 'Laundrette',
    description: ['Rows of washing machines, plastic chairs and the warm smell of other people\'s clothes.'],
    objects: [{ name: 'Washing machines', description: 'Number four eats coins.' }, { name: 'Notice board', description: 'Rooms to let, a guitar for sale, a missing person.' }],
  },
  {
    id: 'pharmacy', kind: 'shop_small', homes: 0, jobs: /pharmac|chemist/, hours: [8, 20], colour: 0xf4f8f8, awning: 0x3aa87a,
    names: ['{street} Pharmacy', '{surname} Chemists'], sign: 'Pharmacy',
    description: ['A pharmacy with a green cross that blinks, a queue that does not move and a pharmacist who knows everybody\'s business.'],
    objects: [{ name: 'Counter', description: 'Behind it, shelves of small white boxes.' }, { name: 'Medicine cabinet', description: 'Locked. Obviously.' }],
  },
  {
    id: 'clinic', kind: 'clinic', homes: 0, jobs: /nurse|doctor|paramedic|medic|surgeon|clinic|orderly/, hours: [0, 24], colour: 0xf4f8f8, awning: 0x3a9aa0,
    names: ['{street} Clinic', 'St {first}\'s Walk-in Centre', 'The {thing} Medical Centre'], sign: 'Clinic · Open',
    description: ['A walk-in clinic with plastic chairs, a ticket machine and a waiting room television nobody can turn off.'],
    objects: [{ name: 'Reception desk', description: 'Take a ticket. Wait.' }, { name: 'Vending machine', description: 'Crisps and hope.' }],
  },
  {
    id: 'office', kind: 'office', homes: 0, jobs: /clerk|lawyer|solicitor|accountant|councillor|mayor|secretary|manager|director|developer|executive|analyst|consultant|journalist|reporter|editor|estate agent|banker/, hours: [8, 18], colour: 0xe8ecf0, awning: 0x2e3440,
    names: ['{surname} & {surname2}', '{thing} House', 'The {street} Chambers'], sign: 'Offices',
    description: ['Offices behind frosted glass: carpet tiles, a water cooler and somebody always on the phone.'],
    objects: [{ name: 'Filing cabinet', description: 'Locked, and the key is on a hook right next to it.' }, { name: 'Computer', description: 'Logged in. Somebody left in a hurry.' }],
  },
  {
    id: 'police', kind: 'office', homes: 0, jobs: /police|sergeant|detective|officer|constable|inspector/, hours: [0, 24], colour: 0x9cb4d4, awning: 0x1e2a44,
    names: ['{street} Police Station'], sign: 'Police',
    description: ['A police station with a blue lamp over the door, a front desk behind thick glass and a bench for waiting.'],
    objects: [{ name: 'Front desk', description: 'A sergeant behind glass, writing slowly.' }, { name: 'Wanted posters', description: 'Faces you might have seen around.' }],
  },
  {
    id: 'workshop', kind: 'warehouse', homes: 0, jobs: /mechanic|welder|carpenter|joiner|plumber|electrician|repair|engineer|builder|tow|fixer/, hours: [8, 18], colour: 0xb8aa98, awning: 0xf2b630,
    names: ['{surname}\'s Garage', '{street} Motors', '{surname} & Sons'], sign: 'Garage',
    description: ['A garage that smells of oil: a car up on the ramp, a radio playing football and a calendar from three years ago.'],
    objects: [{ name: 'Car on a ramp', description: 'Wheels off, engine out.' }, { name: 'Tool wall', description: 'Every spanner outlined in marker pen. Two are missing.' }],
  },
  {
    id: 'warehouse', kind: 'warehouse', homes: 0, jobs: /dock|docker|stevedore|port|warehouse|forklift|driver|courier|delivery|haulier|crane/, hours: [6, 22], colour: 0x8aa0b4, awning: 0xf2b630,
    names: ['{surname} Freight', 'Unit {n}', '{thing} Logistics'], sign: 'Freight',
    description: ['A warehouse of pallets and roller shutters, forklifts reversing with a beep, and a foreman with a clipboard.'],
    objects: [{ name: 'Forklift', description: 'Keys in it.' }, { name: 'Shipping manifest', description: 'Pages of numbers, one of them circled.' }],
  },
  {
    id: 'gym', kind: 'warehouse', homes: 0, jobs: /boxer|trainer|coach|gym|fighter/, hours: [6, 23], colour: 0xe84a5a, awning: 0x2e2e36,
    names: ['{surname}\'s Gym', 'The {thing} Boxing Club'], sign: 'Gym',
    description: ['A boxing gym: a ring with saggy ropes, heavy bags held together with tape and a smell you never forget.'],
    objects: [{ name: 'Weights and treadmills', description: 'Free weights, two treadmills, a rowing machine with a loose seat.' }, { name: 'Boxing ring', description: 'Ropes sagging, canvas stained.' }],
  },
  {
    id: 'hall', kind: 'other', homes: 0, jobs: /organiser|organizer|youth worker|activist|priest|preacher|volunteer|community/, hours: [9, 22], colour: 0xc8b4e4, awning: 0x7a52c0,
    names: ['{street} Community Hall', 'St {first}\'s Hall'], sign: 'Hall',
    description: ['A community hall: stacked chairs, a tea urn, a noticeboard of good intentions and a piano nobody tunes.'],
    objects: [{ name: 'Tea urn', description: 'Always on. Always too hot.' }, { name: 'Notice board', description: 'Meetings, classes, a campaign poster.' }],
  },
  {
    id: 'library', kind: 'other', homes: 0, jobs: /librar|teacher|lecturer|tutor|student|school|professor/, hours: [9, 19], colour: 0xf0e4cc, awning: 0x8a5634,
    names: ['{street} Library', '{thing} College'], sign: 'Library',
    description: ['A public library with radiators that knock, a children\'s corner and a librarian who hears everything.'],
    objects: [{ name: 'Bookshelves', description: 'Local history, three shelves. Crime, eleven.' }, { name: 'Computer', description: 'Free internet, forty minutes, sign the sheet.' }],
  },
  {
    id: 'mansion', kind: 'mansion', homes: 3, cls: 'rich', jobs: /butler|housekeeper|gardener|nanny|chauffeur/, hours: [7, 19], colour: 0xf4ecdc, awning: 0x2e5a3a,
    names: ['{surname} House', 'The {thing}', '{n} Corvin Park'], sign: 'Private residence',
    description: ['A tall house behind iron railings: a polished door, a hall of black and white tiles, and quiet you can hear.'],
    objects: [{ name: 'Grand piano', description: 'Black and polished, a vase of lilies on it.' }, { name: 'Drinks cabinet', description: 'Crystal decanters, the good bottles at the back.' }, { name: 'Fireplace', description: 'Marble, with a fire laid and ready.' }, { name: 'Kitchenette', description: 'A huge kitchen with an island and two ovens.' }, { name: 'Dining table', description: 'Twelve chairs, a silver candelabra.' }, { name: 'Bookshelf', description: 'Leather-bound sets nobody has opened.' }, { name: 'Sofa and TV', description: 'Velvet sofas around a screen hidden in a cabinet.' }, { name: 'Plant', description: 'A tree, indoors, in a pot the size of a bath.' }, { name: 'Rug', description: 'Persian, older than the house.' }],
  },
  {
    id: 'supermarket', kind: 'shop', homes: 0, jobs: /cashier|shelf|stock|supermarket|shop assistant|checkout/, hours: [7, 22], colour: 0x9fd8c8, awning: 0xe84a5a,
    names: ['{street} Supermarket', 'FreshWay', 'Corvin Co-op'], sign: 'Supermarket',
    description: ['A supermarket: trolleys with wonky wheels, aisles of everything, and a self-checkout that always needs help.'],
    objects: [{ name: 'Checkout', description: 'Beeping, queueing, a bag for life.' }, { name: 'Fresh food aisle', description: 'Vegetables, bread, things you could actually cook.' }],
  },
  {
    id: 'store', kind: 'shop', homes: 0, jobs: /sales assistant|store manager|salesman|saleswoman|retail/, hours: [9, 20], colour: 0xc8b4e4, awning: 0x2e2e36,
    names: ['{surname}\'s Department Store', 'The {thing} Store', '{street} Goods'], sign: 'Store',
    description: ['A shop of three floors: clothes, phones, kitchenware, and a perfume counter you walk through holding your breath.'],
    objects: [{ name: 'Sales counter', description: 'A till and a tired smile.' }, { name: 'Clothes rail', description: 'Last season, half price.' }],
  },
  {
    id: 'furniture', kind: 'warehouse', homes: 0, jobs: /furniture|upholster|carpenter|delivery/, hours: [9, 19], colour: 0xd8b07a, awning: 0x5a3a26,
    names: ['{surname} Furniture', 'Home & {thing}', 'The Chair Shop'], sign: 'Furniture',
    description: ['A furniture showroom: sofas in rows, beds made up for nobody, and a man who says everything is on sale.'],
    objects: [{ name: 'Showroom sofa', description: 'Very comfortable. Very expensive.' }, { name: 'Order desk', description: 'Delivery in six to eight weeks.' }],
  },
  {
    id: 'cinema', kind: 'other', homes: 0, jobs: /usher|projectionist|cinema|ticket/, hours: [12, 24], colour: 0x2e3a62, awning: 0xffbf47,
    names: ['The {thing} Picture House', 'Odeon {thing}', 'The {thing} Cinema'], sign: 'Cinema',
    description: ['A cinema: red seats, a carpet that sticks, popcorn smell and a screen the size of a house.'],
    objects: [{ name: 'Ticket desk', description: 'Tonight: three films, one of them good.' }, { name: 'Screen', description: 'Waiting for the lights to go down.' }],
  },
  {
    id: 'college', kind: 'office', homes: 0, jobs: /lecturer|professor|student|tutor|dean|researcher/, hours: [8, 18], colour: 0xc86848, awning: 0x2e3a62,
    names: ['{thing} College', 'St {first}\'s College', 'Corvin University'], sign: 'College',
    description: ['A college in red brick: lecture halls, a noticeboard of societies, and students asleep on every bench.'],
    objects: [{ name: 'Lecture hall', description: 'Rows of seats and a lectern.' }, { name: 'Enrolment desk', description: 'Courses this term, and what they cost.' }],
  },
  {
    id: 'bookshop', kind: 'shop_small', homes: 0, jobs: /bookseller|bookshop/, hours: [9, 19], colour: 0x3a6a5a, awning: 0xf4ecdc,
    names: ['{surname} Books', 'The {thing} Bookshop', 'Second Chapter'], sign: 'Books',
    description: ['A bookshop of narrow aisles and leaning stacks, with a cat that guards the poetry.'],
    objects: [{ name: 'Book table', description: 'New this week, and three old favourites.' }, { name: 'Till', description: 'A bell, a bag, a bookmark.' }],
  },
  {
    id: 'pub', kind: 'bar', homes: 0, jobs: /landlord|landlady|barman|barmaid|bartender|publican/, hours: [12, 24], colour: 0x6a4028, awning: 0x2e5a3a,
    names: ['The {thing} and {thing2}', 'The Old {thing}', 'The {thing}'], sign: 'Pub',
    description: ['A pub of dark wood and student noise: a quiz on Tuesdays, a pool table, and chips at the bar.'],
    objects: [{ name: 'Pool table', description: 'One cue, slightly bent.' }, { name: 'Quiz board', description: 'Last week\'s winners: The Usual Suspects.' }],
  },
  {
    id: 'empty', kind: 'other', homes: 0, jobs: /^$/, hours: [0, 0], colour: 0xb8b4ac, awning: 0x6a6a6a,
    names: ['The old {thing}', 'Empty shop, no. {n}'], sign: 'To let',
    description: ['An empty shop: whitewashed windows, post piled up inside the door, and a To Let sign that has gone yellow.'],
    objects: [{ name: 'Pile of post', description: 'Final demands, addressed to a business that is long gone.' }, { name: 'Back door', description: 'Not quite shut.' }],
  },
]

/** What each district has more of: building type ids, repeated for weight. Fills gaps. */
export const DISTRICT_MIX: Record<string, string[]> = {
  'The Narrows': ['flats', 'flats', 'cafe', 'pub', 'bookshop', 'diner'],
  'Meridian Hill': ['office', 'office', 'cafe', 'flats'],
  'Glasshouse': ['mansion', 'tower', 'cafe'],
  'Lantern Row': ['diner', 'cafe', 'club', 'flats'],
  'Ropewalk': ['flats', 'house', 'grocer', 'diner'],
  'Saltmarsh Flats': ['house', 'house', 'grocer', 'warehouse'],
}

/** The upper floor of a big house. */
export const UPSTAIRS_OBJECTS = [
  { name: 'Four-poster bed', description: 'Curtains, a dozen pillows and silence.' }, { name: 'Wardrobe', description: 'Walk-in, and you could live in it.' },
  { name: 'Bathroom', description: 'A clawfoot bath in the middle of the room.' }, { name: 'Desk', description: 'A writing desk with a green lamp.' },
  { name: 'Bookshelf', description: 'First editions and a hidden latch, maybe.' }, { name: 'Plant', description: 'A fern that is doing better than you.' },
  { name: 'Rug', description: 'Thick enough to lose a shoe in.' }, { name: 'Window', description: 'Over the park and the city beyond.' },
  { name: 'Dressing table', description: 'A mirror with lights round it.' },
]

/** One home to let in each district: which kind, and the weekly rent. */
export const RENTALS: Record<string, { type: string; weekly: number; street?: string }> = {
  'The Narrows': { type: 'flats', weekly: 110 },
  'Meridian Hill': { type: 'flats', weekly: 200 },
  'Glasshouse': { type: 'mansion', weekly: 900, street: 'loc_corvin_park' },
  'Lantern Row': { type: 'flats', weekly: 160 },
  'Ropewalk': { type: 'flats', weekly: 130 },
  'Saltmarsh Flats': { type: 'house', weekly: 260 },
}

/** Words for names. */
export const NAME_THINGS = ['Anchor', 'Lantern', 'Harbour', 'Gull', 'Copper', 'Crown', 'Rope', 'Tide', 'Swan', 'Lark', 'Kettle', 'Mariner', 'Beacon', 'Meridian', 'Juniper', 'Orchid', 'Signal', 'Comet', 'Atlas', 'Wren', 'Saltbox', 'Ferry', 'Granite', 'Velvet', 'Quarry']
export const NAME_SURNAMES = ['Okoro', 'Haskell', 'Marsh', 'Delacroix', 'Petrov', 'Byrne', 'Tanaka', 'Ferreira', 'Holm', 'Mensah', 'Kaur', 'Lindqvist', 'Rossi', 'Abara', 'Doyle', 'Varela', 'Whitlock', 'Nakamura', 'Sadiq', 'Cormac']
export const NAME_FIRSTS = ['Agnes', 'Bernard', 'Celia', 'Dimitri', 'Esme', 'Frank', 'Gloria', 'Hassan', 'Iris', 'Jude', 'Kit', 'Lou', 'Maeve', 'Nico', 'Olu', 'Pia']

/** Buildings of the base world, and the street they stand on, with their type. */
export const FIXED_BUILDINGS: Record<string, { street: string; type: string }> = {
  loc_stopped_clock: { street: 'loc_tallow_street', type: 'bar' },
  loc_home: { street: 'loc_tallow_street', type: 'flats' },
  loc_ropewalk_alley: { street: 'loc_tallow_street', type: 'empty' },
}
