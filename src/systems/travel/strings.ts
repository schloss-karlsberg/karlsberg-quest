export const MAP_HINT_LINE = 'laub.travel.map';

/** German texts of the travel system (Reisepunkte, Karte, Fundstücke, Wegsteine, Laufschritt). */
export const TRAVEL_DE = {
  deepWater: 'Zu tief zum Waten. Am Ufer entlang gehen.',
  mapTitle: 'Karte · Reisepunkte',
  mapAria: 'Karte des Karlsbergs mit den Reisepunkten',
  mapHint: 'Wähle einen entdeckten Reisepunkt und reise dorthin. Mit einer Zifferntaste wählst du das Ziel, mit Enter reist du. Mit dem Mausrad änderst du den Maßstab. Ziehe die Karte, um sie zu verschieben.',
  mapLabel: 'Karte',
  fundLabel: 'Funde',
  go: 'Hinreisen',
  here: 'du bist hier',
  walk: (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`),
  unknown: (n: number) => n === 1 ? '1 Reisepunkt noch unentdeckt. Geh zum Kreuz auf der Karte.' : `${n} Reisepunkte noch unentdeckt. Geh zu den Kreuzen auf der Karte.`,
  layers: 'Historische Karte im Gelände:',
  layerOff: 'aus',
  layer1840: '1836–41',
  layer1935: '1935–40',
  block: {
    combat: 'Nicht mitten im Kampf.',
    hunt: 'Die Meute ist zu nah. Erst entkommen, dann reisen.',
    threat: 'Diese Erinnerung hält dich fest. Erst das hier, dann die Reise.',
    locked: 'Laub: „Nicht jetzt. Hier passiert gerade etwas.“',
    /** The guided tour (round twenty, R20-4): found points count, journeys wait until it is over. */
    tour: 'Während der Führung bleibst du bei der Gruppe. Reisen kannst du danach.',
    busy: 'Der Übergang läuft. Warte kurz und versuche es erneut.',
    /** A story line is playing (it waits while the map pauses the game). */
    talk: 'Gerade spricht jemand. Hör erst zu Ende, dann kannst du reisen.',
  } as Record<string, string>,
  activated: (name: string) => `Reisepunkt entdeckt: ${name}`,
  activatedSub: 'Von jetzt an bringt dich die Karte hierher (M).',
  // the name in quotes: „den Reisepunkt Standpunkt über dem Zwinger“ read as two nouns (round-ten F-Y7)
  announced: (name: string, control = 'M', touch = false) => `Der Reisepunkt „${name}“ liegt nah am Ziel. ${touch ? `Tippen Sie auf „${control}“` : `Drücken Sie ${control}`} und wählen Sie dort „Hinreisen“.`,
  travelTo: (name: string) => name,
  travelSub: 'Laub peilt an. Die Bussole dreht sich.',
  arrived: (name: string) => `${name}.`,
  wakeHint: (name: string) => `Schnellreise: M öffnet die Karte. ${name} liegt nah am Ziel.`,
  firstMap: (control: string) => `${control ? `Mit ${control} öffnest du die Karte.` : 'Öffne die Karte.'} Zu entdeckten Reisepunkten kannst du direkt reisen.`,
  /** Shown while the player already sprints (round thirteen R13-17): it confirms, it does not ask. */
  sprint: 'Laufschritt: Bleibst du länger auf der Umschalttaste, wirst du außerhalb von Kämpfen noch schneller.',
  /** `sprint` in touch mode: the stick pushed to the rim runs (src/player/touchMap.ts `sprintAt`). */
  sprintTouch: 'Laufschritt: Bleibt der Bewegungsregler länger ganz vorn, wirst du außerhalb von Kämpfen noch schneller.',
  shrine: 'Der Wegstein ist warm. Die Lebenskraft kehrt zurück.',
  shrineOil: 'Der Wegstein ist warm. Die Laterne hat wieder Öl.',
  shrineCool: 'Der Wegstein ruht noch.',
  cacheOpen: 'Die Truhe springt auf.',
  cacheGuarded: 'Etwas bewacht die Truhe.',
  fundTitle: 'Fundstück',
  fundTag: 'FIKTION, nach den Quellen erzählt',
  fundEmpty: 'Noch nichts gefunden. Am Wegesrand liegt manchmal etwas, das leuchtet.',
  fundCount: (n: number, of: number) => `${n} von ${of} gefunden`,
  close: 'E / Klick: weiter',
};
