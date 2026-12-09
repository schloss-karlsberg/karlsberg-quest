/** Rooms on the July climb, southern escape and gallery-to-north-passage route. */
export const PALACE_ROUTE_ROOMS: ReadonlySet<string> = new Set([
  'B01.1.eg-vestibuel',
  'B01.1.eg-prunktreppe',
  'B01.2.og-festsaal',
  'B01.2.og-audienzzimmer',
  'B01.2.og-paradeschlafzimmer',
  'B01.2.og-garderobe-sued',
  'B01.1.eg-dienertreppe-sued',
  'B01.2.og-kabinett',
  'B02.1.eg-durchgang-cdl',
  'B02.1.eg-garderobe',
  'B02.1.eg-korridor',
  'B02.1.eg-durchfahrt',
  'B06.1.bildergalerie',
  'B06.1.vorraum-west',
  'B04.1.eg-treppe-nord',
  'B04.2.og-bibliothek',
  'B04.2.og-naturalienkabinett',
  'B04.2.og-physik',
  'B04.2.og-kupferstich',
  'B04.1.eg-treppe-sued',
  'B03.1.eg-registratur',
  'B03.1.eg-korridor-west',
  'B03.1.eg-durchfahrt',
].map((room) => `KB-${room.split('.')[0]}/${room}`));

export function palaceFireRoute(story: { active: boolean; chapter: string | null; beat: string | null } | undefined): boolean {
  return story?.active === true && story.chapter === 'k3' &&
    (story.beat === 'k3_3' || story.beat === 'k3_4' || story.beat === 'k3_5');
}
