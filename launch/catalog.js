// The models Dad can pick from on /stock.html. Shared with the public page (brand names only).
//
// url:   the maker's own page for that model. Read from the maker's site or its search listing on 2026-12-05.
//        A few makers (Beautyrest, Stearns & Foster) only have a reliable collection page, so the link goes there.
// queen: the Queen price shown on the maker's own site on 2026-12-05, used only to pre-fill the
//        "maker's price" box when Dad picks Queen. Every other size starts empty. Dad can always change it,
//        and the app asks him to check it on the maker's page before saving.
//        Left out where the maker's page did not show a clear Queen price that day.
window.CATALOG_CHECKED = "2026-12-05";
window.SIZES = ["Twin", "Twin XL", "Full", "Queen", "King", "Cal King"];
window.CATALOG = {
  "Saatva": { site: "saatva.com", models: [
    { name: "Saatva Classic", url: "https://www.saatva.com/mattresses/saatva-classic", queen: 2229 },
    { name: "Saatva Latex Hybrid", url: "https://www.saatva.com/mattresses/saatva-latex-hybrid" },
    { name: "Saatva HD", url: "https://www.saatva.com/mattresses/saatva-hd" },
    { name: "Saatva Contour5", url: "https://www.saatva.com/mattresses/saatva-contour5" },
    { name: "Saatva Zenhaven", url: "https://www.saatva.com/mattresses/zenhaven" },
    { name: "Saatva Rx", url: "https://www.saatva.com/mattresses/saatva-rx" }
  ]},
  "Helix": { site: "helixsleep.com", models: [
    { name: "Helix Midnight", url: "https://helixsleep.com/products/midnight" },
    { name: "Helix Midnight Luxe", url: "https://helixsleep.com/products/midnight-luxe" },
    { name: "Helix Sunset Luxe", url: "https://helixsleep.com/products/sunset-luxe", queen: 1874 },
    { name: "Helix Twilight Luxe", url: "https://helixsleep.com/products/twilight-luxe" },
    { name: "Helix Midnight Elite", url: "https://helixsleep.com/products/midnight-elite" }
  ]},
  "Nectar": { site: "nectarsleep.com", models: [
    { name: "Nectar Classic Hybrid", url: "https://www.nectarsleep.com/mattresses/hybrid-mattress", queen: 849 },
    { name: "Nectar Premier Hybrid", url: "https://www.nectarsleep.com/mattresses/premier-hybrid-mattress", queen: 1199 },
    { name: "Nectar Luxe Hybrid", url: "https://www.nectarsleep.com/queen-size-mattresses", queen: 1649 },
    { name: "Nectar Ultra Hybrid", url: "https://www.nectarsleep.com/mattresses/ultra-hybrid-mattress", queen: 2249 },
    { name: "Nectar Premier Memory Foam", url: "https://www.nectarsleep.com/mattresses/premier-memory-foam-mattress", queen: 999 }
  ]},
  "Purple": { site: "purple.com", models: [
    { name: "Purple Restore Hybrid", url: "https://purple.com/mattresses/restore" },
    { name: "Purple RestorePlus Hybrid", url: "https://purple.com/mattresses/restore-plus" },
    { name: "Purple Rejuvenate", url: "https://purple.com/mattresses/rejuvenate" },
    { name: "Purple RejuvenatePlus", url: "https://purple.com/mattresses/rejuvenate-plus" }
  ]},
  "DreamCloud": { site: "dreamcloudsleep.com", models: [
    { name: "DreamCloud Classic Hybrid", url: "https://www.dreamcloudsleep.com/mattress", queen: 699 },
    { name: "DreamCloud Premier Hybrid", url: "https://www.dreamcloudsleep.com/mattresses/premier-hybrid-mattress" },
    { name: "DreamCloud Luxe Hybrid", url: "https://www.dreamcloudsleep.com/mattresses/luxe-hybrid-mattress" }
  ]},
  "Casper": { site: "casper.com", models: [
    { name: "Casper Dream Hybrid", url: "https://casper.com/products/casper-dream-hybrid", queen: 1595 },
    { name: "Casper Snow Hybrid", url: "https://casper.com/products/casper-snow-v3", queen: 2175 },
    { name: "Casper Dream Max Hybrid", url: "https://casper.com/products/casper-dream-max-hybrid", queen: 2695 },
    { name: "Casper Snow Max Hybrid", url: "https://casper.com/products/casper-snow-max-hybrid-v3", queen: 3295 }
  ]},
  "Beautyrest": { site: "beautyrest.com", models: [
    { name: "Beautyrest Black", url: "https://www.beautyrest.com/" },
    { name: "Beautyrest Harmony Lux", url: "https://www.beautyrest.com/" }
  ]},
  "Stearns & Foster": { site: "stearnsandfoster.com", models: [
    { name: "Stearns & Foster Lux Estate", url: "https://www.stearnsandfoster.com/mattresses/estate-collection/" },
    { name: "Stearns & Foster Reserve", url: "https://www.stearnsandfoster.com/mattresses/reserve-collection/" }
  ]},
  "Other": { site: "", models: [] }
};
