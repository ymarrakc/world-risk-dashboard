// Stage 1.3: short row labels for HS chapters (the full official name stays in the ⓘ tooltip).
// Labels only shorten the official chapter title; they never re-classify a product.
export const HS_SHORT: Record<string, string> = {
  '01': 'Live animals', '02': 'Meat', '03': 'Fish and seafood', '04': 'Dairy, eggs, honey', '05': 'Animal products',
  '06': 'Plants and flowers', '07': 'Vegetables', '08': 'Fruit and nuts', '09': 'Coffee, tea, spices', '10': 'Cereals',
  '11': 'Milling products', '12': 'Oil seeds', '13': 'Gums and resins', '14': 'Plaiting materials',
  '15': 'Fats and oils', '16': 'Meat and fish preparations', '17': 'Sugar', '18': 'Cocoa', '19': 'Cereal preparations',
  '20': 'Fruit and veg. preparations', '21': 'Food preparations', '22': 'Beverages', '23': 'Food residues, fodder',
  '24': 'Tobacco', '25': 'Salt, stone, cement', '26': 'Ores', '27': 'Fuels and oil', '28': 'Inorganic chemicals',
  '29': 'Organic chemicals', '30': 'Pharmaceuticals', '31': 'Fertilizers', '32': 'Dyes and paints',
  '33': 'Perfumes, cosmetics', '34': 'Soaps, waxes', '35': 'Proteins, glues', '36': 'Explosives', '37': 'Photographic goods',
  '38': 'Chemicals', '39': 'Plastics', '40': 'Rubber', '41': 'Hides and skins', '42': 'Leather goods', '43': 'Furskins',
  '44': 'Wood', '45': 'Cork', '46': 'Basketwork', '47': 'Wood pulp', '48': 'Paper', '49': 'Printed matter',
  '50': 'Silk', '51': 'Wool', '52': 'Cotton', '53': 'Vegetable fibres', '54': 'Man-made filaments', '55': 'Man-made fibres',
  '56': 'Wadding, twine', '57': 'Carpets', '58': 'Special fabrics', '59': 'Coated textiles', '60': 'Knitted fabrics',
  '61': 'Clothing (knitted)', '62': 'Clothing (not knitted)', '63': 'Other textiles', '64': 'Footwear', '65': 'Headgear',
  '66': 'Umbrellas', '67': 'Feathers, artificial flowers', '68': 'Stone articles', '69': 'Ceramics', '70': 'Glass',
  '71': 'Gold, gems, precious metals', '72': 'Iron and steel', '73': 'Iron and steel articles', '74': 'Copper',
  '75': 'Nickel', '76': 'Aluminium', '78': 'Lead', '79': 'Zinc', '80': 'Tin', '81': 'Other base metals', '82': 'Tools',
  '83': 'Metal products', '84': 'Machinery', '85': 'Electrical equipment', '86': 'Railway equipment', '87': 'Vehicles',
  '88': 'Aircraft', '89': 'Ships', '90': 'Instruments', '91': 'Clocks and watches', '92': 'Musical instruments',
  '93': 'Arms and ammunition', '94': 'Furniture, lighting', '95': 'Toys and sports goods', '96': 'Miscellaneous manufactures',
  '97': 'Art and antiques', '99': 'Not specified',
}

/** Short label for a chapter; unknown chapters fall back to the first clause of the official name. */
export function hsShort(hs: string, name: string): string {
  return HS_SHORT[hs] ?? name.split(/[;,]/)[0].trim()
}
