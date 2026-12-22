const links = new Map([
  ["Posten", "https://sporing.posten.no/sporing/"],
  ["PostNord", "https://my.postnord.no/tracking/"],
  ["UPS", "https://www.ups.com/track?tracknum="],
  ["FedEx", "https://www.fedex.com/fedextrack/?trknbr="],
  ["DHL Express", "https://www.dhl.com/no-no/home/tracking.html?tracking-id="],
  ["USPS", "https://tools.usps.com/go/TrackConfirmAction?tLabels="],
  [
    "Royal Mail",
    "https://www.royalmail.com/track-your-item#/tracking-results/",
  ],
]);
export function trackingURL(carrier: string, id: string) {
  const base = links.get(carrier);
  return base ? base + encodeURIComponent(id) : undefined;
}
