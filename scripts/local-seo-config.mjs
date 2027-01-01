// Public editorial data only. Management IDs and OAuth credentials never belong here.
export const origin = "https://www.sweetescapememphis.com";
export const brand = {
  id: `${origin}/#organization`,
  name: "Sweet Escape",
  alternateName: "The Sweet Escape",
  logo: "/assets/sweet-escape-logo.svg",
  sameAs: [
    "https://www.instagram.com/sweet_escape901/",
    "https://www.tiktok.com/@sweetescape901",
    "https://www.facebook.com/p/Sweet-Escape-61578682570988/",
  ],
};
export const places = {
  "memphis-tn": { "@type": "City", "@id": "https://www.wikidata.org/entity/Q16563", name: "Memphis, Tennessee" },
};

export function googleLocationLinks(address, placeId) {
  const query = encodeURIComponent(address);
  const place = encodeURIComponent(placeId);
  return {
    mapUrl: `https://www.google.com/maps/search/?api=1&query=${query}&query_place_id=${place}`,
    directionsUrl: `https://www.google.com/maps/dir/?api=1&destination=${query}&destination_place_id=${place}`,
  };
}

const whittenAddress = "1674 Whitten Rd, Suite 106, Memphis, TN 38134";
const whittenPlaceId = "ChIJBRpy6fudf4gRADWgBnrQIoU";
export const locations = {
  "whitten-road": {
    // Preserve the business identifier already referenced across the deployed site.
    entityId: `${origin}/#business`,
    schemaType: "IceCreamShop",
    name: "Sweet Escape",
    label: "Sweet Escape on Whitten Road",
    page: "/visit.html",
    menu: "/stock.html",
    phone: "+19017185812",
    phoneLabel: "(901) 718-5812",
    address: {
      display: whittenAddress, streetAddress: "1674 Whitten Rd, Suite 106",
      addressLocality: "Memphis", addressRegion: "TN", postalCode: "38134", addressCountry: "US",
    },
    placeId: whittenPlaceId,
    profileUrl: "https://share.google/4KF1GDH3zOARV0nm1",
    ...googleLocationLinks(whittenAddress, whittenPlaceId),
    sameAs: [
      "https://www.yelp.com/biz/sweet-escape-memphis",
      "https://www.restaurantji.com/tn/memphis/sweet-escape-/",
      "https://www.tripadvisor.com/Restaurant_Review-g55197-d34721960-Reviews-Sweet_Escape-Memphis_Tennessee.html",
    ],
    geo: { latitude: 35.1710184, longitude: -89.836094 },
    hours: { opens: "11:00", closes: "22:00", days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] },
    cuisine: ["Ice cream", "Frozen yogurt", "Gelato", "Sorbet", "Desserts"],
    images: [
      "/assets/specialties/cookie-dough-sundae-photo-20261113.webp",
      "/assets/specialties/self-serve-froyo-photo-20261113.webp",
      "/assets/specialties/dubai-dream-photo-20261113.webp",
    ],
    localPlace: "memphis-tn",
    // Storefront, not a delivery or Google service-area business.
    serviceArea: [],
    websiteLabel: "Visit details",
    localReadingTitle: "Ice cream stories and guides for your Memphis visit",
  },
};
export const primaryLocation = "whitten-road";
export const services = {
  scoops: { page: "/flavors.html", label: "Hand-dipped ice cream", type: "In-store hand-dipped ice cream", locations: ["whitten-road"], articlePrefixes: ["/scoops/"] },
  yogurt: { page: "/yogurt.html", label: "Self-serve frozen yogurt", type: "In-store self-serve frozen yogurt", locations: ["whitten-road"], articlePrefixes: ["/yogurt/"] },
  gelato: { page: "/gelato.html", label: "Gelato and sorbetto", type: "In-store gelato and sorbetto", locations: ["whitten-road"], articlePrefixes: ["/gelato/"] },
  cakes: { page: "/ice-cream-cakes.html", label: "Ice cream cakes", type: "Ice cream cake pickup", locations: ["whitten-road"] },
  milkshakes: { page: "/milkshakes.html", label: "Ice cream milkshakes", type: "In-store ice cream milkshakes", locations: ["whitten-road"] },
  specialties: { page: "/specialties.html", label: "Specialty desserts", type: "In-store specialty desserts", locations: ["whitten-road"], articlePrefixes: ["/specialties/"] },
};

// Location and GBP selection are editorial opt-ins, never inferred from a city name.
// "about" is for stories substantially about the shop/service, not incidental links.
const local = (service, extra = {}) => ({ locations: ["whitten-road"], primaryService: service, ...extra });
export const articleRelations = {
  "calvary-waffle-shop-peppermint-ice-cream-memphis": local("scoops", {
    place: "memphis-tn", priority: 30, gbp: {
      "whitten-road": {
        fact: "Calvary’s Waffle Shop listed peppermint ice cream for 20 cents in 1956. The flavor appeared again on its 2026 Lenten menu.",
        invitation: "See what the two menus tell us about a downtown Memphis tradition.",
      },
    },
  }),
  "bartlett-dessert-stop-guide": local("scoops", { about: ["location"], priority: 20 }),
  "first-timers-guide": local("scoops", { about: ["location"], priority: 16 }),
  "kids-first-ice-cream-visit": local("scoops", { about: ["location"], priority: 12 }),
  "two-choice-dessert-shortlist": local("scoops", { about: ["location"], priority: 10 }),
  "check-live-menu-before-you-visit": local("scoops", { about: ["location"], priority: 15 }),
  "after-school-sweet-escape-dessert-ideas": local("specialties", { about: ["location"], priority: 14 }),
  "stracciatella-gelato-memphis": local("gelato", { priority: 14 }),
  "vegan-gelato-memphis-guide": local("gelato", { priority: 12 }),
  "gelato-catalog-filters": local("gelato", { about: ["service"], priority: 10 }),
  "what-is-sorbetto": local("gelato", { priority: 8 }),
  "frozen-yogurt-catalog-filters": local("yogurt", { about: ["service"], priority: 11 }),
  "build-a-frozen-yogurt-cup": local("yogurt", { about: ["service"], priority: 14 }),
  "espresso-frozen-yogurt-memphis": local("yogurt", { priority: 12 }),
  "french-parfait-vs-yogurt-parfait": { primaryService: "yogurt" },
  "sweet-escape-specialties-guide": local("specialties", { about: ["service"], priority: 15 }),
  "cookie-ice-cream-sandwich-guide": local("specialties", { priority: 12 }),
  "ice-cream-nachos-memphis": local("specialties", { priority: 11 }),
  "malted-milk-sprouted-grain": { primaryService: "milkshakes" },
  "milkshake-bendy-straw-invention": { primaryService: "milkshakes" },
  "why-ice-cream-makes-soda-foam": { primaryService: "scoops" },
  "why-pie-a-la-mode-comes-with-ice-cream": { primaryService: "scoops" },
  "why-orange-peel-sprays-oil": { primaryService: "scoops" },
  "memphis-ice-cream-plant-three-labels": local("scoops", { place: "memphis-tn", priority: 16 }),
  "why-banana-candy-tastes-different": { primaryService: "scoops" },
  "a-schwab-beale-street-soda-fountain": local("specialties", { place: "memphis-tn", priority: 16 }),
  "why-lemon-curdles-milk-not-always-ice-cream": { primaryService: "gelato" },
  "jerrys-sno-cones-supreme-memphis": local("yogurt", { place: "memphis-tn", priority: 16 }),
  "shelby-farms-starry-nights-ice-cream-plan": local("specialties", { place: "memphis-tn", priority: 18 }),
  "klinke-ice-cream-tub-i240-memphis": local("milkshakes", { place: "memphis-tn", priority: 17 }),
  "memphis-nutcracker-sugar-plum-ice-cream": local("scoops", { place: "memphis-tn", priority: 17 }),
  "memphis-polar-bears-frozen-custard": local("scoops", { place: "memphis-tn", priority: 18 }),
  "pink-palace-gingerbread-ice-cream-sandwich": local("specialties", { place: "memphis-tn", priority: 18 }),
  "wiles-smith-memphis-milkshake-mixing-cup": local("milkshakes", { place: "memphis-tn", priority: 18 }),
  "collierville-town-square-ice-cream-history": local("scoops", { priority: 18 }),
  "memphis-1914-wedding-book-ice-cream": local("scoops", { place: "memphis-tn", priority: 18 }),
  "tom-lee-park-fire-pit-friday-smores-sundae": local("specialties", { place: "memphis-tn", priority: 18 }),
  "memphis-ice-cream-cabinet-patents": local("scoops", { place: "memphis-tn", priority: 18 }),
  "hickory-hill-pancakes-santa-ice-cream": local("scoops", { place: "memphis-tn", priority: 18 }),
  "fortunes-memphis-curbside-ice-cream-history": local("scoops", { place: "memphis-tn", priority: 18 }),
  "memphis-botanic-garden-holiday-lights-herb-ice-cream": local("scoops", { place: "memphis-tn", priority: 18 }),
  "memphis-big-scoop-ice-cream-festival-history": local("specialties", { place: "memphis-tn", priority: 18 }),
  "memphis-art-museum-first-draft-affogato": local("scoops", { place: "memphis-tn", priority: 18 }),
  "hansonhurst-creamery-brunswick-ice-cream-history": local("scoops", { priority: 18 }),
  "deck-the-diamond-memphis-rink-ice-vs-ice-cream": local("scoops", { place: "memphis-tn", priority: 18 }),
  "peabody-memphis-1944-butterscotch-ice-cream": local("scoops", { place: "memphis-tn", priority: 18 }),
  "graceland-christmas-tour-peanut-butter-banana-sundae": local("scoops", { place: "memphis-tn", priority: 18 }),
  "mr-bingle-memphis-ice-cream-cone-hat": local("scoops", { place: "memphis-tn", priority: 18 }),
  "memphis-zoo-lantern-festival-ice-cream-color": local("scoops", { place: "memphis-tn", priority: 18 }),
  "memphis-first-day-hikes-maple-pecan-sundae": local("gelato", { place: "memphis-tn", priority: 18 }),
  "memphis-alco-ice-cream-cones-by-the-thousand": local("scoops", { place: "memphis-tn", priority: 18 }),
  "memphis-monster-truck-ice-cream-course": local("scoops", { place: "memphis-tn", priority: 18 }),
  "memphis-1930s-ice-cream-letter-grades": local("scoops", { place: "memphis-tn", priority: 18 }),
  "graceland-birthday-cake-ice-cream-for-a-crowd": local("cakes", { place: "memphis-tn", priority: 18 }),
  "memphis-merrymobile-round-ice-cream-truck": local("specialties", { place: "memphis-tn", priority: 18 }),
  "bosis-memphis-1981-47-cent-ice-cream-scoop": local("scoops", { place: "memphis-tn", priority: 18 }),
  "beale-street-record-drop-ice-cream-pie": local("scoops", { place: "memphis-tn", priority: 18 }),
  "memphis-newsboy-train-ice-cream": local("scoops", { place: "memphis-tn", priority: 18 }),
  "memphis-liberty-bowl-2027-campus-ice-cream": local("scoops", { place: "memphis-tn", priority: 18 }),
  "snowden-memphis-1941-school-ice-cream-yearbook": local("scoops", { place: "memphis-tn", priority: 18 }),
  "memphis-new-years-at-noon-frozen-dessert-passport": local("gelato", { place: "memphis-tn", priority: 18 }),
  "memphis-cotton-carnival-ice-cream-fiddlesticks": local("scoops", { place: "memphis-tn", priority: 18 }),
  "memphis-bowman-self-stirring-ice-cream-tray": local("scoops", { place: "memphis-tn", priority: 18 }),
  "memphis-christmas-cold-ice-cream-storage": local("scoops", { place: "memphis-tn", priority: 18 }),
  "hoadley-ice-cream-adler-hotel-memphis": local("scoops", { place: "memphis-tn", priority: 18 }),
  "ice-bean-memphis-soy-frozen-dessert": local("specialties", { place: "memphis-tn", priority: 18 }),
  "christmas-day-dining-ice-cream-memphis-2026": local("scoops", { place: "memphis-tn", priority: 18 }),
};
