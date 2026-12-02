// Made-up shelves and jars for the sample mode.
export const SAMPLE = {
  'larder.items': [
    { id: 'coffee', name: 'Coffee beans', kind: 'stock', place: 'Pantry, top shelf', buy: 'Coffee beans, 2 lb bag', state: 'ok' },
    { id: 'hvac-filters', name: 'Furnace filters', kind: 'stock', place: 'Basement shelf', buy: 'Furnace filters 16x25x1 (2)', state: 'low', stateAt: Date.parse('2026-11-24T12:00:00Z') },
    { id: 'aa', name: 'AA batteries', kind: 'stock', place: 'Hall closet drawer', buy: 'AA batteries', state: 'ok' },
    { id: 'dog-food', name: 'Dog food', kind: 'stock', place: 'Mudroom bin', buy: 'Dog food, 24 lb', state: 'ok' },
    { id: 'smoked-paprika', name: 'Smoked paprika', kind: 'jar', type: 'ground', place: 'Spice drawer', netG: 49.6, fullG: 247.6, bought: '2026-02-10', state: 'ok' },
    { id: 'cumin', name: 'Cumin, ground', kind: 'jar', type: 'ground', place: 'Spice drawer', netG: 42.5, fullG: 238.5, bought: '2023-06-01', state: 'ok' },
    { id: 'oregano', name: 'Oregano', kind: 'jar', type: 'herb', place: 'Spice drawer', netG: 21.3, tareG: 196, bought: '2025-09-14', state: 'ok' },
    { id: 'cinnamon-sticks', name: 'Cinnamon sticks', kind: 'jar', type: 'whole', place: 'Baking shelf', netG: 34, bought: '2026-10-30', state: 'ok' },
  ],
  'larder.weighs': [
    { id: 'w1', item: 'smoked-paprika', gross: 214.1, at: Date.parse('2026-11-22T18:10:00Z') },
    { id: 'w2', item: 'cumin', gross: 203.9, at: Date.parse('2026-11-20T18:02:00Z') },
    { id: 'w3', item: 'oregano', gross: 211.2, at: Date.parse('2026-11-18T12:40:00Z') },
  ],
  'larder.queue': [
    { id: 'q1', item: 'hvac-filters', text: 'Furnace filters 16x25x1 (2)', why: 'low', at: Date.parse('2026-11-24T12:00:00Z'), synced: true },
  ],
};
