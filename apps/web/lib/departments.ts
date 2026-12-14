import { unstable_cache } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import { getAllCategoryNodes } from "@/lib/categories";
import { getLocale } from "next-intl/server";
import { breadcrumbSlugPath } from "@/lib/slug";
import { departmentLabel } from "@/lib/department-labels";

// Departments are how buyers start: the 17 departments that buyers in Africa know from the big
// local classifieds sites, in the same order and with the same subcategories, plus Tickets &
// Events and Other for what MarketitNow also carries. Each subcategory points at the MarketitNow
// category (by stable key) that holds those ads, so categories, ids and every /categories URL stay
// as they are. A key that doesn't exist (yet) is skipped. A department with a single entry (Jobs,
// Seeking Work) shows that category's own subcategories instead.
// `icon` is a Fluent 3D emoji (MIT, Microsoft) served from /icons/cat/<icon>.png
// (scripts/fetch-category-icons.mjs).
// `label` is the English name shown for the entry (translated in lib/department-labels.ts); the
// category's own name is the fallback.
type LinkDef = { key: string; icon: string; label: string };
type DepartmentDef = { key: string; icon: string; links: readonly LinkDef[] };

export const DEPARTMENTS = [
  {
    key: "vehicles",
    icon: "automobile",
    links: [
      { key: "car-parts", icon: "wrench", label: "Vehicle Parts & Accessories" },
      { key: "cars", icon: "automobile", label: "Cars" },
      { key: "motorcycles", icon: "motorcycle", label: "Motorcycles & Scooters" },
      { key: "cars-buses-minibuses", icon: "bus", label: "Buses & Microbuses" },
      { key: "cars-vrachtwagens", icon: "delivery_truck", label: "Trucks & Trailers" },
      { key: "business-goods-grp-machines-en-bouw", icon: "building_construction", label: "Construction & Heavy Machinery" },
      { key: "watersports-boats", icon: "motor_boat", label: "Watercraft & Boats" },
      { key: "bikes-mopeds", icon: "bicycle", label: "Personal Mobility" },
      { key: "motorcycles-tricycles", icon: "auto_rickshaw", label: "Tricycles & Tuk-tuks" },
      { key: "caravans-camping", icon: "minibus", label: "Caravans & Campers" },
      { key: "car-misc", icon: "oil_drum", label: "Car Accessories & Care" },
      { key: "services-trades-grp-auto-en-vervoer", icon: "hammer_and_wrench", label: "Auto Services" },
    ],
  },
  {
    key: "property",
    icon: "house_with_garden",
    links: [
      { key: "houses-rooms-nieuwbouwprojecten", icon: "building_construction", label: "New Builds" },
      { key: "houses-rooms-grp-te-huur", icon: "house", label: "Houses & Apartments For Rent" },
      { key: "houses-rooms-grp-te-koop", icon: "house_with_garden", label: "Houses & Apartments For Sale" },
      { key: "houses-rooms-short-let", icon: "bed", label: "Short Let" },
      { key: "houses-rooms-land-for-rent", icon: "national_park", label: "Land & Plots for Rent" },
      { key: "houses-rooms-kavels-en-percelen", icon: "world_map", label: "Land & Plots For Sale" },
      { key: "houses-rooms-event-venues", icon: "circus_tent", label: "Event Centres, Venues & Workstations" },
      { key: "houses-rooms-commercial-property", icon: "office_building", label: "Commercial Property For Rent" },
      { key: "business-goods-bedrijfs-onroerend-goed", icon: "convenience_store", label: "Commercial Property For Sale" },
      { key: "holidays", icon: "beach_with_umbrella", label: "Holiday Homes" },
    ],
  },
  {
    key: "phones",
    icon: "mobile_phone",
    links: [
      { key: "telecom-grp-mobiele-telefoons", icon: "mobile_phone", label: "Mobile Phones" },
      { key: "telecom-grp-telefoon-accessoires", icon: "electric_plug", label: "Accessories for Phones & Tablets" },
      { key: "telecom-grp-hoesjes-en-frontjes", icon: "mobile_phone_with_arrow", label: "Phone Cases & Covers" },
      { key: "jewelry-bags-beauty-smartwatches", icon: "watch", label: "Smart Watches" },
      { key: "computers-software-grp-tablets-en-e-readers", icon: "clipboard", label: "Tablets" },
      { key: "audio-tv-photo-portable-audio-headphones", icon: "headphone", label: "Headphones" },
    ],
  },
  {
    key: "electronics",
    icon: "laptop",
    links: [
      { key: "computers-software-grp-computers", icon: "laptop", label: "Computers" },
      { key: "computers-software-laptops", icon: "laptop", label: "Laptops" },
      { key: "audio-tv-photo-grp-film-en-televisie", icon: "television", label: "TV & Video Equipment" },
      { key: "consoles-games", icon: "video_game", label: "Video Game Consoles" },
      { key: "audio-tv-photo-audio", icon: "speaker_high_volume", label: "Audio & Music Equipment" },
      { key: "audio-tv-photo-portable-audio-headphones", icon: "headphone", label: "Headphones" },
      { key: "audio-tv-photo-photo-video", icon: "camera", label: "Photo & Video Cameras" },
      { key: "audio-tv-photo-videobewaking", icon: "video_camera", label: "Security & Surveillance" },
      { key: "computers-software-grp-netwerk-en-internet", icon: "globe_with_meridians", label: "Networking Products" },
      { key: "computers-software-grp-printers-en-toebehoren", icon: "printer", label: "Printers & Scanners" },
      { key: "computers-software-monitors", icon: "desktop_computer", label: "Computer Monitors" },
      { key: "computers-software-grp-computeronderdelen", icon: "floppy_disk", label: "Computer Hardware" },
      { key: "computers-software-grp-randapparatuur-en-accessoires", icon: "keyboard", label: "Computer Accessories" },
      { key: "audio-tv-photo-accessories", icon: "battery", label: "Accessories & Supplies for Electronics" },
      { key: "consoles-games-games", icon: "joystick", label: "Video Games" },
      { key: "computers-software-software", icon: "optical_disk", label: "Software" },
    ],
  },
  {
    key: "home",
    icon: "couch_and_lamp",
    links: [
      { key: "home-interior", icon: "couch_and_lamp", label: "Furniture" },
      { key: "home-interior-grp-lampen", icon: "light_bulb", label: "Lighting" },
      { key: "home-interior-cabinets", icon: "package", label: "Storage & Organization" },
      { key: "home-interior-home-accessories", icon: "framed_picture", label: "Home Accessories" },
      { key: "whitegoods-appliances-grp-huishouden", icon: "basket", label: "Home Appliances" },
      { key: "whitegoods-appliances-grp-keuken", icon: "cooking", label: "Kitchen Appliances" },
      { key: "home-interior-grp-keuken", icon: "fork_and_knife_with_plate", label: "Kitchenware & Cookware" },
      { key: "home-interior-schoonmaakartikelen", icon: "lotion_bottle", label: "Household Chemicals" },
      { key: "garden-patio", icon: "potted_plant", label: "Garden Supplies" },
      { key: "home-interior-grp-slaapkamer", icon: "bed", label: "Bedroom & Bedding" },
    ],
  },
  {
    key: "fashion",
    icon: "dress",
    links: [
      { key: "womens-clothing", icon: "dress", label: "Women's Fashion" },
      { key: "mens-clothing", icon: "necktie", label: "Men's Fashion" },
      { key: "children-babies-children-s-clothing", icon: "t-shirt", label: "Baby & Kids' Fashion" },
      { key: "womens-clothing-grp-schoenen-en-beenmode", icon: "high-heeled_shoe", label: "Shoes" },
      { key: "jewelry-bags-beauty-grp-tassen-en-koffers", icon: "handbag", label: "Bags" },
      { key: "jewelry-bags-beauty-grp-sieraden", icon: "ring", label: "Jewelry" },
      { key: "jewelry-bags-beauty-grp-horloges", icon: "watch", label: "Watches" },
      { key: "womens-clothing-african-wear", icon: "kimono", label: "African Wear & Fabrics" },
    ],
  },
  {
    key: "beauty",
    icon: "lipstick",
    links: [
      { key: "jewelry-bags-beauty-uiterlijk-haarverzorging", icon: "ribbon", label: "Hair Beauty" },
      { key: "jewelry-bags-beauty-wigs-hair", icon: "crown", label: "Wigs & Hair Extensions" },
      { key: "jewelry-bags-beauty-uiterlijk-gezichtsverzorging", icon: "lotion_bottle", label: "Face Care" },
      { key: "jewelry-bags-beauty-uiterlijk-mondverzorging", icon: "toothbrush", label: "Oral Care" },
      { key: "jewelry-bags-beauty-uiterlijk-lichaamsverzorging", icon: "soap", label: "Body Care" },
      { key: "jewelry-bags-beauty-uiterlijk-parfum", icon: "bouquet", label: "Fragrance" },
      { key: "jewelry-bags-beauty-uiterlijk-cosmetica-en-make-up", icon: "lipstick", label: "Makeup" },
      { key: "whitegoods-appliances-grp-persoonlijke-apparatuur", icon: "sparkles", label: "Tools & Accessories" },
      { key: "jewelry-bags-beauty-vitamins", icon: "pill", label: "Vitamins & Supplements" },
      { key: "sports-fitness-massageproducten", icon: "candle", label: "Massagers" },
      { key: "services-trades-grp-welzijn-uiterlijk-en-verzorging", icon: "barber_pole", label: "Health & Beauty Services" },
    ],
  },
  {
    key: "services",
    icon: "hammer_and_wrench",
    links: [
      { key: "services-trades-grp-agri", icon: "tractor", label: "Agriculture & Farm Services" },
      { key: "services-trades-grp-huis-en-tuin", icon: "building_construction", label: "Building & Trades Services" },
      { key: "services-trades-grp-auto-en-vervoer", icon: "automobile", label: "Auto Services" },
      { key: "services-trades-computer-en-internet-experts", icon: "laptop", label: "Computer & IT Services" },
      { key: "services-trades-grp-kleine-reparaties", icon: "hammer_and_wrench", label: "Repair Services" },
      { key: "services-trades-cleaning", icon: "broom", label: "Cleaning Services" },
      { key: "services-trades-drukwerk-en-grafisch-ontwerpers", icon: "printer", label: "Printing Services" },
      { key: "services-trades-manufacturing", icon: "factory", label: "Manufacturing Services" },
      { key: "services-trades-logistics-courier", icon: "package", label: "Logistics Services" },
      { key: "services-trades-juristen-en-notarissen", icon: "balance_scale", label: "Legal Services" },
      { key: "services-trades-boekhouders-en-administrateurs", icon: "money_bag", label: "Accounting, Tax & Financial Services" },
      { key: "services-trades-recruitment", icon: "handshake", label: "Recruitment Services" },
      { key: "services-trades-verhuur-gereedschap-en-machines", icon: "key", label: "Rental Services" },
      { key: "services-trades-koeriers-chauffeurs-en-taxi-s", icon: "taxi", label: "Chauffeur & Airport Transfer Services" },
      { key: "services-trades-travel-agents", icon: "airplane", label: "Travel Agents & Tours" },
      { key: "services-trades-grp-cursus-workshop-en-les", icon: "graduation_cap", label: "Classes & Courses" },
      { key: "services-trades-oppas-en-kinderopvang", icon: "teddy_bear", label: "Child Care & Education Services" },
      { key: "services-trades-grp-welzijn-uiterlijk-en-verzorging", icon: "barber_pole", label: "Health & Beauty Services" },
      { key: "services-trades-personal-trainers", icon: "trophy", label: "Fitness & Personal Training Services" },
      { key: "services-trades-grp-feest-uitjes-en-vrije-tijd", icon: "party_popper", label: "Party, Catering & Event Services" },
      { key: "services-trades-muzikanten-artiesten-en-dj-s", icon: "musical_notes", label: "DJ & Entertainment Services" },
      { key: "services-trades-wedding-services", icon: "wedding", label: "Wedding Venues & Services" },
      { key: "services-trades-fotografen", icon: "camera_with_flash", label: "Photography & Video Services" },
      { key: "services-trades-tuinmannen-en-stratenmakers", icon: "deciduous_tree", label: "Landscaping & Gardening Services" },
      { key: "services-trades-grp-huishouden-gezin-en-dier", icon: "paw_prints", label: "Pet Services" },
      { key: "services-trades-overige-diensten", icon: "gear", label: "Other Services" },
    ],
  },
  {
    key: "repair",
    icon: "hammer",
    links: [
      { key: "diy-renovation-grp-solar", icon: "sun", label: "Solar & Renewable" },
      { key: "diy-renovation-aggregaten", icon: "high_voltage", label: "Generators" },
      { key: "diy-renovation-grp-verlichting-elektra-en-kabels", icon: "electric_plug", label: "Electrical Equipment" },
      { key: "diy-renovation-grp-materialen", icon: "brick", label: "Building Materials & Supplies" },
      { key: "diy-renovation-grp-sanitair-en-tegels", icon: "droplet", label: "Plumbing & Water Systems" },
      { key: "diy-renovation-grp-machines-en-apparaten", icon: "gear", label: "Electrical Hand Tools" },
      { key: "diy-renovation-grp-gereedschappen", icon: "hammer", label: "Hand Tools" },
      { key: "diy-renovation-meetapparatuur", icon: "straight_ruler", label: "Measuring & Testing Tools" },
      { key: "diy-renovation-ijzerwaren-en-bevestigingsmiddelen", icon: "nut_and_bolt", label: "Hardware & Fasteners" },
      { key: "diy-renovation-grp-ramen-deuren-en-kozijnen", icon: "door", label: "Doors, Windows & Security" },
      { key: "diy-renovation-grp-dak-en-gevel", icon: "house", label: "Roofing & Facades" },
      { key: "diy-renovation-grp-verf-en-schilderen", icon: "paintbrush", label: "Paint & Painting" },
      { key: "diy-renovation-grp-overige", icon: "toolbox", label: "Other Repair & Construction Items" },
      { key: "services-trades-grp-huis-en-tuin", icon: "building_construction", label: "Building & Trades Services" },
      { key: "services-trades-grp-kleine-reparaties", icon: "hammer_and_wrench", label: "Repair Services" },
    ],
  },
  {
    key: "commercial",
    icon: "toolbox",
    links: [
      { key: "business-goods-medical-equipment", icon: "stethoscope", label: "Medical Equipment & Supplies" },
      { key: "diy-renovation-grp-werkkleding-en-bescherming", icon: "safety_vest", label: "Safety Equipment & Protective Gear" },
      { key: "business-goods-machines-en-bouw-industrie-en-techniek", icon: "factory", label: "Manufacturing Equipment" },
      { key: "diy-renovation-grp-materialen", icon: "brick", label: "Manufacturing Materials & Supplies" },
      { key: "business-goods-kantoor-en-winkelinrichting-winkel-en-inventaris", icon: "shopping_cart", label: "Retail & Store Equipment" },
      { key: "business-goods-grp-horeca", icon: "cooking", label: "Restaurant & Catering Equipment" },
      { key: "business-goods-kantoor-en-winkelinrichting-kantoorartikelen", icon: "paperclip", label: "Stationery & Office Equipment" },
      { key: "business-goods-salon-equipment", icon: "barber_pole", label: "Salon & Beauty Equipment" },
      { key: "business-goods-printing-equipment", icon: "printer", label: "Printing & Graphics Equipment" },
      { key: "music-instruments-grp-apparatuur-en-elektronica", icon: "studio_microphone", label: "Stage & Event Equipment" },
      { key: "services-trades-manufacturing", icon: "gear", label: "Manufacturing Services" },
      { key: "business-goods-grp-machines-en-bouw", icon: "building_construction", label: "Construction & Heavy Machinery" },
    ],
  },
  {
    key: "leisure",
    icon: "soccer_ball",
    links: [
      { key: "bikes-mopeds", icon: "bicycle", label: "Personal Mobility" },
      { key: "sports-fitness", icon: "soccer_ball", label: "Sports Equipment" },
      { key: "sports-fitness-massageproducten", icon: "candle", label: "Massagers" },
      { key: "music-instruments", icon: "guitar", label: "Musical Instruments & Gear" },
      { key: "books", icon: "books", label: "Books & Table Games" },
      { key: "hobbies-leisure", icon: "artist_palette", label: "Arts, Crafts & Hobbies" },
      { key: "caravans-camping-grp-kampeerartikelen-en-outdoor", icon: "camping", label: "Outdoor Gear" },
      { key: "collectibles-rookartikelen-aanstekers-en-luciferdoosjes", icon: "fire", label: "Smoking Accessories" },
      { key: "cd-dvd", icon: "optical_disk", label: "Music & Video" },
      { key: "services-trades-personal-trainers", icon: "trophy", label: "Fitness & Personal Training Services" },
      { key: "antiques-art", icon: "framed_picture", label: "Antiques & Art" },
      { key: "collectibles", icon: "gem_stone", label: "Collectibles" },
      { key: "stamps-coins", icon: "coin", label: "Stamps & Coins" },
      { key: "holidays", icon: "beach_with_umbrella", label: "Holidays & Travel" },
    ],
  },
  {
    key: "kids",
    icon: "teddy_bear",
    links: [
      { key: "children-babies-indoor-toys", icon: "teddy_bear", label: "Toys & Games" },
      { key: "children-babies-children-s-furniture", icon: "chair", label: "Children's Furniture" },
      { key: "children-babies-children-s-clothing", icon: "t-shirt", label: "Children's Clothing" },
      { key: "children-babies-kinderkleding-schoenen-en-sokken", icon: "running_shoe", label: "Children's Shoes" },
      { key: "children-babies-fashion-accessories", icon: "ribbon", label: "Babies & Kids Accessories" },
      { key: "children-babies-baby-essentials", icon: "baby_bottle", label: "Baby Gear & Equipment" },
      { key: "children-babies-babyvoeding-en-toebehoren", icon: "spoon", label: "Care & Feeding" },
      { key: "children-babies-baby-clothing", icon: "socks", label: "Baby Clothing" },
      { key: "children-babies-on-the-go", icon: "baby_symbol", label: "Transport & Safety" },
      { key: "children-babies-speelgoed-buiten-speeltoestellen", icon: "kite", label: "Playground Equipment" },
      { key: "children-babies-services-professionals", icon: "school", label: "Child Care & Education Services" },
    ],
  },
  {
    key: "food",
    icon: "sheaf_of_rice",
    links: [
      { key: "food-agriculture-grp-food", icon: "shopping_bags", label: "Food & Beverages" },
      { key: "food-agriculture-farm-animals", icon: "cow", label: "Farm Animals" },
      { key: "food-agriculture-seeds-fertilizers", icon: "seedling", label: "Seeds & Fertilizers" },
      { key: "food-agriculture-farm-machinery", icon: "tractor", label: "Farm Machinery & Equipment" },
      { key: "food-agriculture-feeds", icon: "sheaf_of_rice", label: "Farm Animal Feed & Supplements" },
      { key: "animals-supplies-grp-vee", icon: "chicken", label: "Livestock & Poultry" },
    ],
  },
  {
    key: "animals",
    icon: "dog_face",
    links: [
      { key: "animals-supplies-grp-toebehoren", icon: "bone", label: "Pet's Accessories" },
      { key: "animals-supplies-cats", icon: "cat_face", label: "Cats & Kittens" },
      { key: "animals-supplies-dogs", icon: "dog_face", label: "Dogs & Puppies" },
      { key: "animals-supplies-fish", icon: "tropical_fish", label: "Fish" },
      { key: "animals-supplies-birds", icon: "bird", label: "Birds" },
      { key: "animals-supplies-grp-overige-dieren", icon: "rabbit_face", label: "Other Animals" },
      { key: "services-trades-grp-huishouden-gezin-en-dier", icon: "paw_prints", label: "Pet Services" },
    ],
  },
  { key: "jobs", icon: "briefcase", links: [{ key: "jobs", icon: "briefcase", label: "Jobs" }] },
  { key: "cvs", icon: "page_facing_up", links: [{ key: "seeking-work", icon: "page_facing_up", label: "Seeking Work – CVs" }] },
  {
    key: "business",
    icon: "office_building",
    links: [
      { key: "business-goods-exploitaties-en-overnames", icon: "handshake", label: "Business for Sale & Investment" },
      { key: "services-trades-logistics-courier", icon: "ship", label: "Import/Export & Logistics" },
      { key: "business-goods-grp-partijgoederen-en-retail", icon: "package", label: "Wholesale & Bulk" },
      { key: "services-trades-grp-zakelijke-diensten", icon: "briefcase", label: "Business Services" },
      { key: "business-goods-bedrijfs-onroerend-goed", icon: "office_building", label: "Commercial Property" },
      { key: "business-goods", icon: "toolbox", label: "Commercial Equipment & Tools" },
    ],
  },
  {
    key: "tickets",
    icon: "admission_tickets",
    links: [
      { key: "tickets", icon: "admission_tickets", label: "Tickets" },
      { key: "miscellaneous-grp-feesten-en-evenementen", icon: "party_popper", label: "Party Supplies & Events" },
      { key: "contacts-messages-grp-feesten-en-evenementen", icon: "confetti_ball", label: "Event Announcements" },
    ],
  },
  {
    key: "other",
    icon: "label",
    links: [
      { key: "miscellaneous", icon: "label", label: "Miscellaneous" },
      { key: "contacts-messages", icon: "speech_balloon", label: "Contacts & Messages" },
    ],
  },
] as const satisfies readonly DepartmentDef[];

export type DepartmentKey = (typeof DEPARTMENTS)[number]["key"];

export function isDepartmentKey(key: string): key is DepartmentKey {
  return DEPARTMENTS.some((d) => d.key === key);
}

export function iconSrc(icon: string): string {
  return `/icons/cat/${icon}.png`;
}

// Active ads per category id (the category the ad was posted in). Cached for 5 minutes; the whole
// site has few enough active ads that one column of ids is cheap. Swap for a grouped database view
// once there are tens of thousands.
const activeCountsByCategory = unstable_cache(
  async (): Promise<Record<string, number>> => {
    const supabase = createServiceClient();
    const counts: Record<string, number> = {};
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("listings").select("category_id").eq("status", "active").range(from, from + 999);
      if (error || !data) break;
      for (const row of data) counts[row.category_id] = (counts[row.category_id] ?? 0) + 1;
      if (data.length < 1000) break;
    }
    return counts;
  },
  ["active-counts-by-category"],
  { revalidate: 300 },
);

export type CategoryLink = { id: string; name: string; href: string; count: number };
export type DepartmentLink = CategoryLink & { icon: string; children: CategoryLink[] };
export type Department = {
  key: DepartmentKey;
  icon: string;
  href: string;
  count: number;
  // What the hover panel and the department page list: the department's subcategories, or for a
  // single-entry department (Jobs, Seeking Work) that category's own subcategories.
  links: DepartmentLink[];
  activeCategoryIds: string[];
};

// "Other" entries last, then most ads, then the order given (or A-Z for a category's own children).
const CATCH_ALL = /(^|-)(overig|overige|other|others)(-|$)/;

export async function getDepartments(language?: string): Promise<Department[]> {
  const [nodes, counts, locale] = await Promise.all([getAllCategoryNodes(language), activeCountsByCategory(), language ?? getLocale()]);
  const byKey = new Map(nodes.map((n) => [n.stableKey, n]));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const children = new Map<string, typeof nodes>();
  for (const n of nodes) {
    if (!n.parentId) continue;
    const list = children.get(n.parentId) ?? [];
    list.push(n);
    children.set(n.parentId, list);
  }
  type Node = (typeof nodes)[number];
  const subtree = (id: string): string[] => [id, ...(children.get(id) ?? []).flatMap((c) => subtree(c.id))];
  const total = (id: string) => subtree(id).reduce((sum, x) => sum + (counts[x] ?? 0), 0);
  const href = (node: Node) => {
    const ancestors: { name: string }[] = [];
    for (let p = node.parentId ? byId.get(node.parentId) : undefined; p; p = p.parentId ? byId.get(p.parentId) : undefined) ancestors.unshift({ name: p.name });
    return `/categories/${breadcrumbSlugPath(ancestors, node.name, node.id)}`;
  };
  const childLinks = (node: Node): (CategoryLink & { key: string })[] =>
    (children.get(node.id) ?? [])
      .map((c) => ({ id: c.id, name: c.name, href: href(c), count: total(c.id), key: c.stableKey }))
      .sort((a, b) => Number(CATCH_ALL.test(a.key)) - Number(CATCH_ALL.test(b.key)) || b.count - a.count || a.name.localeCompare(b.name));
  const strip = (link: CategoryLink & { key: string }): CategoryLink => ({ id: link.id, name: link.name, href: link.href, count: link.count });

  return DEPARTMENTS.map((dept: DepartmentDef) => {
    const ids = new Set<string>();
    let links: DepartmentLink[] = [];
    for (const def of dept.links) {
      const node = byKey.get(def.key);
      if (!node) continue;
      subtree(node.id).forEach((id) => ids.add(id));
      links.push({ id: node.id, name: departmentLabel(def.label, locale), href: href(node), count: total(node.id), icon: def.icon, children: childLinks(node).map(strip) });
    }
    if (links.length === 1 && links[0].children.length > 0) {
      const only = byId.get(links[0].id)!;
      links = childLinks(only).map((c) => ({ ...strip(c), icon: dept.icon, children: childLinks(byId.get(c.id)!).map(strip) }));
    }
    const activeCategoryIds = [...ids].filter((id) => counts[id]);
    return {
      key: dept.key as DepartmentKey,
      icon: dept.icon,
      href: `/departments/${dept.key}`,
      count: activeCategoryIds.reduce((sum, id) => sum + counts[id], 0),
      links,
      activeCategoryIds,
    };
  });
}

// Counts stay hidden until a category has a meaningful number of ads: "1 ad" next to a big
// category makes the site look empty (the owner's standing request on the homepage). They appear
// on their own as the site grows.
export const COUNT_DISPLAY_MIN = 10;

export function departmentCountLabel(count: number, format: (n: number) => string): string | null {
  return count >= COUNT_DISPLAY_MIN ? format(count) : null;
}
