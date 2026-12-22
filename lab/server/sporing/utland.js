// S10-suffikset peker på utstederen. Siste transportør kan være en annen.
export const utland = [
  [
    "usps",
    "USPS",
    "US",
    "https://tools.usps.com/go/TrackConfirmAction?tLabels=",
    /^(?:9[23456]\d{18,20}|420\d{5}9\d{19,21})$/,
  ],
  [
    "royalmail",
    "Royal Mail",
    "GB",
    "https://www.royalmail.com/track-your-item#/tracking-results/",
  ],
  [
    "deutschepost",
    "Deutsche Post",
    "DE",
    "https://www.deutschepost.de/de/s/sendungsverfolgung.html",
  ],
  [
    "postnl",
    "PostNL",
    "NL",
    "https://tracking.postnl.nl/track-and-trace/?lang=en",
    /^3S[A-Z0-9]{11,15}$/,
  ],
  [
    "correos",
    "Correos",
    "ES",
    "https://www.correos.es/es/es/herramientas/localizador/envios",
  ],
  [
    "laposte",
    "La Poste",
    "FR",
    "https://www.laposte.fr/outils/suivre-vos-envois",
  ],
  ["posti", "Posti", "FI", "https://www.posti.fi/en/tracking"],
  ["bpost", "bpost", "BE", "https://track.bpost.cloud/"],
  [
    "posteit",
    "Poste Italiane",
    "IT",
    "https://www.poste.it/cerca/index.html#/risultati-spedizioni/",
  ],
  [
    "swisspost",
    "Swiss Post",
    "CH",
    "https://service.post.ch/ekp-web/ui/list?lang=en",
  ],
  [
    "canadapost",
    "Canada Post",
    "CA",
    "https://www.canadapost-postescanada.ca/track-reperage/en#/search?searchFor=",
  ],
  [
    "australiapost",
    "Australia Post",
    "AU",
    "https://auspost.com.au/mypost/track/details/",
  ],
  [
    "japanpost",
    "Japan Post",
    "JP",
    "https://trackings.post.japanpost.jp/services/srv/search/direct?locale=en&reqCodeNo1=",
  ],
  [
    "hongkongpost",
    "Hongkong Post",
    "HK",
    "https://www.hongkongpost.hk/en/mail_tracking/",
  ],
  ["singpost", "Singapore Post", "SG", "https://www.singpost.com/track-items"],
  ["chinapost", "China Post", "", "https://www.ems.com.cn/english/"],
  [
    "amazon",
    "Amazon Logistics",
    "",
    "https://www.amazon.com/gp/your-account/order-history",
    /^(?:TBA|TBC|TBD|TBAU)\d{9,16}$/,
  ],
  [
    "yunexpress",
    "YunExpress",
    "",
    "https://www.yuntrack.com/parcelTracking?id=",
    /^YT\d{16}$/,
  ],
  [
    "4px",
    "4PX",
    "",
    "https://track.4px.com/#/result/0/",
    /^4PX[A-Z0-9]{10,20}$/,
  ],
  ["dpd", "DPD", "", "https://www.dpd.com/"],
  ["dao", "dao", "", "https://dao.as/"],
  ["airmee", "Airmee", "", "https://www.airmee.com/"],
  ["matkahuolto", "Matkahuolto", "", "https://www.matkahuolto.fi/"],
  ["instabee", "Instabee", "", "https://instabee.com/"],
  [
    "dhlpaket",
    "DHL Paket",
    "",
    "https://www.dhl.de/de/privatkunden/dhl-sendungsverfolgung.html?piececode=",
  ],
];
export const formater = utland.map(([id, name, land, url, re]) => [
  id,
  name,
  (land || id.slice(0, 2)).toUpperCase(),
  "#324359",
  "#fff",
  [
    ...(land ? [new RegExp("^[A-Z]{2}[0-9]{9}" + land + "$")] : []),
    ...(re ? [re] : []),
  ],
  url,
]);
export const manuell = new Set(
  utland
    .filter(
      ([, , , url]) =>
        !/[=/]$/.test(url) ||
        url.endsWith(".com/") ||
        url.endsWith(".as/") ||
        /bpost|ems.com|hongkongpost|matkahuolto/.test(url),
    )
    .map(([id]) => id),
);
