import type { TpNftCollection, TpNftItem, TpRentItem } from '../shared/types.ts';

interface NftCollectionSeed {
  id: string;
  name: string;
  basePrice: number;
  sampleNums: number[];
}

// Complete catalog of all 125 Telegram Collectible NFT Gift collections
const TELEGRAM_NFT_COLLECTION_SEEDS: NftCollectionSeed[] = [
  { id: 'plushpepe', name: 'Plush Pepes', basePrice: 103795800, sampleNums: [1001, 1002, 1048] },
  { id: 'heartlocket', name: 'Heart Lockets', basePrice: 14800000, sampleNums: [412, 1890] },
  { id: 'durovscap', name: 'Durov’s Caps', basePrice: 11200000, sampleNums: [88, 342, 1205] },
  { id: 'preciouspeach', name: 'Precious Peaches', basePrice: 6400000, sampleNums: [215, 1640] },
  { id: 'durovsglasses', name: 'Durov’s Glasses', basePrice: 3208300, sampleNums: [190, 912] },
  { id: 'astralshard', name: 'Astral Shards', basePrice: 3250000, sampleNums: [714, 2409] },
  { id: 'lootbag', name: 'Loot Bags', basePrice: 2890000, sampleNums: [918, 3310] },
  { id: 'heroichelmet', name: 'Heroic Helmets', basePrice: 2750000, sampleNums: [309, 1522] },
  { id: 'nailbracelet', name: 'Nail Bracelets', basePrice: 2450000, sampleNums: [520, 2118] },
  { id: 'mightyarm', name: 'Mighty Arms', basePrice: 2340000, sampleNums: [445, 2290] },
  { id: 'minioscar', name: 'Mini Oscars', basePrice: 2150000, sampleNums: [611, 1984] },
  { id: 'iongem', name: 'Ion Gems', basePrice: 1980000, sampleNums: [1402, 4120] },
  { id: 'khabibspapakha', name: 'Khabib’s Papakhas', basePrice: 1890000, sampleNums: [77, 1777] },
  { id: 'perfumebottle', name: 'Perfume Bottles', basePrice: 1620000, sampleNums: [834, 3102] },
  { id: 'swisswatch', name: 'Swiss Watches', basePrice: 1450000, sampleNums: [1055, 4210] },
  { id: 'scaredcat', name: 'Scared Cats', basePrice: 1380000, sampleNums: [629, 2874] },
  { id: 'magicpotion', name: 'Magic Potions', basePrice: 1290000, sampleNums: [912, 3451] },
  { id: 'gemsignet', name: 'Gem Signets', basePrice: 1180000, sampleNums: [1180, 5022] },
  { id: 'signetring', name: 'Signet Rings', basePrice: 980000, sampleNums: [2314, 6190] },
  { id: 'diamondring', name: 'Diamond Rings', basePrice: 940000, sampleNums: [1940, 5412] },
  { id: 'vintagecigar', name: 'Vintage Cigars', basePrice: 890000, sampleNums: [1502, 4880] },
  { id: 'genielamp', name: 'Genie Lamps', basePrice: 840000, sampleNums: [1733, 4921] },
  { id: 'electricskull', name: 'Electric Skulls', basePrice: 790000, sampleNums: [2041, 6103] },
  { id: 'sharptongue', name: 'Sharp Tongues', basePrice: 760000, sampleNums: [1325, 4490] },
  { id: 'kissedfrog', name: 'Kissed Frogs', basePrice: 720000, sampleNums: [2240, 5781] },
  { id: 'artisanbrick', name: 'Artisan Bricks', basePrice: 685000, sampleNums: [1645] },
  { id: 'nekohelmet', name: 'Neko Helmets', basePrice: 660000, sampleNums: [2890, 7410] },
  { id: 'lowrider', name: 'Low Riders', basePrice: 640000, sampleNums: [3120, 8840] },
  { id: 'westsidesign', name: 'Westside Signs', basePrice: 590000, sampleNums: [4102, 9205] },
  { id: 'snoopcigar', name: 'Snoop Cigars', basePrice: 540000, sampleNums: [5210, 11400] },
  { id: 'swagbag', name: 'Swag Bags', basePrice: 495000, sampleNums: [6190, 14200] },
  { id: 'snoopdogg', name: 'Snoop Doggs', basePrice: 465000, sampleNums: [7405, 18920] },
  { id: 'toybear', name: 'Toy Bears', basePrice: 450000, sampleNums: [3412, 9120] },
  { id: 'berrybox', name: 'Berry Boxes', basePrice: 420000, sampleNums: [2980] },
  { id: 'eternalrose', name: 'Eternal Roses', basePrice: 410000, sampleNums: [4521, 10230] },
  { id: 'madpumpkin', name: 'Mad Pumpkins', basePrice: 239200, sampleNums: [3810] },
  { id: 'skullflower', name: 'Skull Flowers', basePrice: 380000, sampleNums: [5102] },
  { id: 'cupidcharm', name: 'Cupid Charms', basePrice: 365000, sampleNums: [4419] },
  { id: 'trappedheart', name: 'Trapped Hearts', basePrice: 352400, sampleNums: [8920] },
  { id: 'crystalball', name: 'Crystal Balls', basePrice: 350000, sampleNums: [6211] },
  { id: 'voodoodoll', name: 'Voodoo Dolls', basePrice: 340000, sampleNums: [7180] },
  { id: 'flyingbroom', name: 'Flying Brooms', basePrice: 325000, sampleNums: [5920] },
  { id: 'resistancedog', name: 'Resistance Dogs', basePrice: 318000, sampleNums: [4802] },
  { id: 'ufcstrike', name: 'UFC Strikes', basePrice: 312000, sampleNums: [5110] },
  { id: 'bondedring', name: 'Bonded Rings', basePrice: 298000, sampleNums: [6304] },
  { id: 'ionicdryer', name: 'Ionic Dryers', basePrice: 285000, sampleNums: [6405] },
  { id: 'recordplayer', name: 'Record Players', basePrice: 275000, sampleNums: [7712] },
  { id: 'bunnymuffin', name: 'Bunny Muffins', basePrice: 265000, sampleNums: [10420] },
  { id: 'lovepotion', name: 'Love Potions', basePrice: 248000, sampleNums: [9410] },
  { id: 'lovecandle', name: 'Love Candles', basePrice: 242000, sampleNums: [11204] },
  { id: 'sakuraflower', name: 'Sakura Flowers', basePrice: 235000, sampleNums: [12850] },
  { id: 'snowglobe', name: 'Snow Globes', basePrice: 229000, sampleNums: [14302] },
  { id: 'tophat', name: 'Top Hats', basePrice: 224000, sampleNums: [13190] },
  { id: 'luckylocket', name: 'Lucky Lockets', basePrice: 219000, sampleNums: [14820] },
  { id: 'sleighbell', name: 'Sleigh Bells', basePrice: 215000, sampleNums: [15210] },
  { id: 'jinglebells', name: 'Jingle Bells', basePrice: 208000, sampleNums: [16490] },
  { id: 'snowmittens', name: 'Snow Mittens', basePrice: 198000, sampleNums: [17320] },
  { id: 'spicedwine', name: 'Spiced Wines', basePrice: 192000, sampleNums: [18410] },
  { id: 'santahat', name: 'Santa Hats', basePrice: 188000, sampleNums: [19240] },
  { id: 'lolpop', name: 'Lol Pops', basePrice: 185000, sampleNums: [210, 418, 1193] },
  { id: 'jellybunny', name: 'Jelly Bunnies', basePrice: 176000, sampleNums: [22810] },
  { id: 'gingercookie', name: 'Ginger Cookies', basePrice: 172000, sampleNums: [24105] },
  { id: 'evileye', name: 'Evil Eyes', basePrice: 165000, sampleNums: [9124] },
  { id: 'deskcalendar', name: 'Desk Calendars', basePrice: 164000, sampleNums: [27410] },
  { id: 'lunarsnake', name: 'Lunar Snakes', basePrice: 159000, sampleNums: [28901] },
  { id: 'snakebox', name: 'Snake Boxes', basePrice: 155000, sampleNums: [30210] },
  { id: 'mythmask', name: 'Myth Masks', basePrice: 153500, sampleNums: [31100] },
  { id: 'petsnake', name: 'Pet Snakes', basePrice: 152000, sampleNums: [31890] },
  { id: 'hangingstar', name: 'Hanging Stars', basePrice: 149000, sampleNums: [33400] },
  { id: 'starnotepad', name: 'Star Notepads', basePrice: 145000, sampleNums: [34820] },
  { id: 'hypnolollipop', name: 'Hypno Lollipops', basePrice: 142000, sampleNums: [36110] },
  { id: 'bowtie', name: 'Bow Ties', basePrice: 135000, sampleNums: [38900] },
  { id: 'cookieheart', name: 'Cookie Hearts', basePrice: 132000, sampleNums: [40120] },
  { id: 'lushbouquet', name: 'Lush Bouquets', basePrice: 129000, sampleNums: [41850] },
  { id: 'prettyposy', name: 'Pretty Posies', basePrice: 127000, sampleNums: [42910] },
  { id: 'eternalcandle', name: 'Eternal Candles', basePrice: 125900, sampleNums: [75400] },
  { id: 'spyagaric', name: 'Spy Agarics', basePrice: 125800, sampleNums: [37450] },
  { id: 'springbasket', name: 'Spring Baskets', basePrice: 124000, sampleNums: [45710] },
  { id: 'cloverpin', name: 'Clover Pins', basePrice: 122000, sampleNums: [46900] },
  { id: 'moonpendant', name: 'Moon Pendants', basePrice: 120000, sampleNums: [48210] },
  { id: 'faithamulet', name: 'Faith Amulets', basePrice: 118000, sampleNums: [49500] },
  { id: 'lightsword', name: 'Light Swords', basePrice: 116000, sampleNums: [51200] },
  { id: 'restlessjar', name: 'Restless Jars', basePrice: 115000, sampleNums: [52410] },
  { id: 'joyfulbundle', name: 'Joyful Bundles', basePrice: 114000, sampleNums: [53890] },
  { id: 'witchhat', name: 'Witch Hats', basePrice: 113200, sampleNums: [8340] },
  { id: 'valentinebox', name: 'Valentine Boxes', basePrice: 113000, sampleNums: [54900] },
  { id: 'whipcupcake', name: 'Whip Cupcakes', basePrice: 112000, sampleNums: [56210] },
  { id: 'skystilettos', name: 'Sky Stilettos', basePrice: 111000, sampleNums: [57800] },
  { id: 'blingbinky', name: 'Bling Binkies', basePrice: 110000, sampleNums: [59120] },
  { id: 'inputkey', name: 'Input Keys', basePrice: 109000, sampleNums: [60450] },
  { id: 'jollychimp', name: 'Jolly Chimps', basePrice: 107000, sampleNums: [63410] },
  { id: 'freshsocks', name: 'Fresh Socks', basePrice: 106000, sampleNums: [64800] },
  { id: 'happybrownie', name: 'Happy Brownies', basePrice: 105000, sampleNums: [66200] },
  { id: 'icecream', name: 'Ice Creams', basePrice: 104000, sampleNums: [67510] },
  { id: 'stellarrocket', name: 'Stellar Rockets', basePrice: 103000, sampleNums: [68900] },
  { id: 'tamagadget', name: 'Tama Gadgets', basePrice: 102000, sampleNums: [70120] },
  { id: 'partysparkler', name: 'Party Sparklers', basePrice: 101000, sampleNums: [71540] },
  { id: 'homemadecake', name: 'Homemade Cakes', basePrice: 100700, sampleNums: [21450] },
  { id: 'jesterhat', name: 'Jester Hats', basePrice: 100000, sampleNums: [72900] },
  { id: 'winterwreath', name: 'Winter Wreaths', basePrice: 99000, sampleNums: [74120] },
  { id: 'candycane', name: 'Candy Canes', basePrice: 96000, sampleNums: [76800] },
  { id: 'jackinthebox', name: 'Jacks-in-the-Box', basePrice: 95000, sampleNums: [78100] },
  { id: 'xmasstocking', name: 'Xmas Stockings', basePrice: 94000, sampleNums: [79450] },
  { id: 'holidaydrink', name: 'Holiday Drinks', basePrice: 93000, sampleNums: [80900] },
  { id: 'bigyear', name: 'Big Years', basePrice: 91000, sampleNums: [83700] },
  { id: 'hexpot', name: 'Hex Pots', basePrice: 90000, sampleNums: [85120] },
  { id: 'victorymedal', name: 'Victory Medals', basePrice: 88400, sampleNums: [82310] },
  { id: 'bdaycandle', name: 'B-Day Candles', basePrice: 88200, sampleNums: [25900] },
  { id: 'easteregg', name: 'Easter Eggs', basePrice: 88000, sampleNums: [62040, 65673] },
  { id: 'instantramen', name: 'Instant Ramens', basePrice: 88000, sampleNums: [61900] },
  { id: 'poolfloat', name: 'Pool Floats', basePrice: 94500, sampleNums: [86120] },
  { id: 'moneypot', name: 'Money Pots', basePrice: 112500, sampleNums: [87240] },
  { id: 'surgeboard', name: 'Surge Boards', basePrice: 121000, sampleNums: [88410] },
  { id: 'timelessbook', name: 'Timeless Books', basePrice: 148000, sampleNums: [89102] },
  { id: 'vicecream', name: 'Vice Creams', basePrice: 134000, sampleNums: [90125] },
  { id: 'chillflame', name: 'Chill Flames', basePrice: 128000, sampleNums: [91230] },
  { id: 'finepen', name: 'Fine Pens', basePrice: 162000, sampleNums: [92410] },
  { id: 'libertyfigure', name: 'Liberty Figures', basePrice: 284000, sampleNums: [93500] },
  { id: 'miragelamp', name: 'Mirage Lamps', basePrice: 175000, sampleNums: [94610] },
  { id: 'moodpack', name: 'Mood Packs', basePrice: 119000, sampleNums: [95720] },
  { id: 'moussecake', name: 'Mousse Cakes', basePrice: 126000, sampleNums: [96830] },
  { id: 'rarebird', name: 'Rare Birds', basePrice: 245000, sampleNums: [97940] },
  { id: 'hoarsehorse', name: 'Hoarse Horses', basePrice: 192000, sampleNums: [98120] },
  { id: 'algorithmcup', name: 'Algorithm Cups', basePrice: 310000, sampleNums: [99210] },
  { id: 'intelligencecup', name: 'Intelligence Cups', basePrice: 345000, sampleNums: [99850] },
];

function toSingularCollectionName(name: string): string {
  if (name === 'Jacks-in-the-Box') return 'Jack-in-the-Box';
  if (name === 'Durov’s Glasses') return 'Durov’s Glasses';
  if (name === 'Happy Brownies') return 'Happy Brownie';
  if (name.endsWith('ies')) return `${name.slice(0, -3)}y`;
  if (/(?:ch|sh|x)es$/i.test(name)) return name.slice(0, -2);
  if (name.endsWith('s')) return name.slice(0, -1);
  return name;
}

export function buildTelegramNftItems(): Array<TpNftItem & { sold?: boolean }> {
  const items: Array<TpNftItem & { sold?: boolean }> = [];
  for (const col of TELEGRAM_NFT_COLLECTION_SEEDS) {
    const singularName = toSingularCollectionName(col.name);
    col.sampleNums.forEach((num, idx) => {
      const priceStep = idx === 0 ? 0 : idx === 1 ? Math.round(col.basePrice * 0.08) : Math.round(col.basePrice * 0.16);
      items.push({
        id: `${col.id}-${num}`,
        name: `${singularName} #${num}`,
        collection: col.name,
        collection_id: col.id,
        num,
        price: col.basePrice + priceStep,
        image: '',
      });
    });
  }
  return items;
}

export function buildTelegramNftCollections(items: Array<TpNftItem & { sold?: boolean }>): TpNftCollection[] {
  const byCollection = new Map<string, { count: number; minPrice: number }>();
  for (const item of items) {
    if (item.sold) continue;
    const prev = byCollection.get(item.collection_id);
    if (!prev) {
      byCollection.set(item.collection_id, { count: 1, minPrice: item.price });
    } else {
      prev.count += 1;
      prev.minPrice = Math.min(prev.minPrice, item.price);
    }
  }

  return TELEGRAM_NFT_COLLECTION_SEEDS.map((col) => {
    const stats = byCollection.get(col.id);
    return {
      id: col.id,
      name: col.name,
      count: stats?.count ?? 0,
      min_price: stats?.minPrice ?? col.basePrice,
      image: '',
    };
  }).filter((c) => c.count > 0);
}

function buildTelegramRentItems(): TpRentItem[] {
  const items: TpRentItem[] = [
    {
      id: 63001,
      name: 'Lol Pop #119301',
      collection: 'Lol Pop',
      collection_id: 'Lol Pop',
      num: 119301,
      category: 'gift',
      price_per_day: 1200,
      min_days: 1,
      max_days: 90,
      image: '',
      available: true,
    },
  ];

  let nextId = 63100;
  for (const col of TELEGRAM_NFT_COLLECTION_SEEDS) {
    const singularName = toSingularCollectionName(col.name);
    const num = col.sampleNums[0] ?? 100;
    const pricePerDay = Math.max(200, Math.min(35000, Math.round(col.basePrice / 450)));
    items.push({
      id: nextId++,
      name: `${singularName} #${num}`,
      collection: singularName,
      collection_id: singularName,
      num,
      category: 'gift',
      price_per_day: pricePerDay,
      min_days: 1,
      max_days: 90,
      image: '',
      available: true,
    });
  }

  items.push(
    {
      id: 71001,
      name: '@uzbek_dev',
      collection: 'Fragment Usernames',
      collection_id: 'Fragment Usernames',
      num: null,
      category: 'username',
      price_per_day: 4500,
      min_days: 3,
      max_days: 90,
      image: '',
      available: true,
    },
    {
      id: 71002,
      name: '@toshkent_vip',
      collection: 'Fragment Usernames',
      collection_id: 'Fragment Usernames',
      num: null,
      category: 'username',
      price_per_day: 5900,
      min_days: 3,
      max_days: 90,
      image: '',
      available: true,
    }
  );

  return items;
}

export const TELEGRAM_RENT_GIFTS: TpRentItem[] = buildTelegramRentItems();

