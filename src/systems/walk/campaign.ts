import type { Era } from '../../core/era';
import { crossedRemark } from './remarks';
import { Polyline } from './route';
import type { WalkRemark } from './types';

interface Leg {
  id: string;
  beat: string;
  era: Era;
  points: readonly (readonly [number, number])[];
  /** A pack or story line ID reuses its recording. Inline Laub dialogue is FIKTION. */
  lines: readonly string[];
  when?: { flag: string; set: boolean };
  arrivalRadius?: number;
}

const SOURCE: readonly Leg[] = [
  {
    id: 'k1-bleiche', beat: 'k1_0b', era: '1789', when: { flag: 'disguise.coat', set: true },
    points: [[1005, -871], [1050, -916], [1138, -931], [1200, -959], [1221, -993]],
    lines: [
      'Der Rock sitzt. Atmen dürfen Sie darin, aber auffallen lieber nicht.',
      'An der Kleidung erkennt man hier den Rang. Am Zustand meiner Manschetten erkennt man den Dienstweg.',
      'Halten Sie sich an den Weg. Mit Stiefeln im Beet wird man uns auch im besten Rock bemerken.',
      'Ohne Siegel ist Papier nur Papier. Fragen Sie den Hofgärtner danach.',
    ],
  },
  {
    id: 'k1-zwinger', beat: 'k1_5', era: '1789',
    points: [[1287, -1228], [1280, -1300], [1250, -1400], [1227, -1466], [1205, -1520], [1177, -1571]],
    lines: [
      'Am Marstall vorbei. Die Hunde hören Sie früher, als Sie sie sehen.',
      'Wenn ein Hund bellt, bleibe ich gern stehen. Eine schlechte Gewohnheit für einen Geometer.',
      'Sehen Sie auf den Boden. Wo die Hunde oft laufen, bleibt kein Gras.',
      'laub.bark.hounds_near.01',
      'Warten Sie, wenn ein Hund nur schaut. Rennen können Sie immer noch.',
      'Suchen Sie Jost beim Zwinger. Er weiß, wo man hier aus dem Blick gerät.',
    ],
  },
  {
    id: 'k1-karlslust', beat: 'k1_7', era: 'today',
    points: [[1059, -833], [1210, -897], [1340, -885], [1460, -760], [1533, -600], [1600, -470], [1660, -300], [1740, -120], [1822, 70]],
    lines: [
      'Wir gehen zur Karlslust. Halten Sie das Tal im Auge, wenn der Weg sich teilt.',
      'Eine gerade Linie zeichnet sich schneller, als sie sich geht.',
      'Der Weg steigt noch ein Stück. Meine Karte hat dafür leider kein Atemzeichen.',
      'laub.bark.relief.01',
      'Sehen Sie die Senke zwischen den Bäumen? Auf dem Papier ist das kaum eine Falte.',
      'Wo zwei Wege gleich breit aussehen, entscheidet der Hang. Der verhandelt nicht.',
      'Auf meiner Karte ist der nächste Knick bloß ein Strich. Vor Ort hat er es eilig.',
      'Die Bussole hat kein Scharnier für Ungeduld. Ich habe nachgesehen.',
      'Bleiben Sie auf dem Weg, wenn er um den Hang biegt. Querfeldein gewinnt hier selten.',
      'Hören Sie, wie die Schritte auf dem festeren Boden klingen? So lässt sich auch im Dunkeln ein Weg finden.',
      'Als ich Wege aufnehmen musste, war die Rückrichtung immer länger. Auf dem Papier natürlich nicht.',
      'Man kann eine Strecke zweimal messen und sich auf beiden Wegen verlaufen.',
      'Die Karlslust liegt noch vor uns. Bei der Terrasse wechseln wir die Zeit.',
      'Wenn es still wird, zählt man seine Schritte. Ich komme selten über hundert, ohne mich zu verzählen.',
      'Der Weg bleibt brauchbar, auch wenn am Rand schon alles nach Abend aussieht.',
      'Jetzt kommt das letzte Stück. Ich sage es nur, weil es sich gewöhnlich nicht so anfühlt.',
      'Den Zeitwechsel machen Sie erst an der Terrasse. Hier bleiben wir noch im Heute.',
      'Achten Sie auf die Markierung. Die Terrasse hält sich nicht an die Länge meiner Ankündigung.',
      'Die Terrasse ist nah. Für den Zeitsprung bleiben Sie kurz stehen.',
      'Gleich sind wir da. Den Hinweg schreibe ich als einen Posten auf. Es fühlt sich nach dreien an.',
      'Ich hätte die Karte näher falten sollen. Sie macht lange Wege so harmlos.',
      'Ich lasse Ihnen den Vortritt. Mir bleibt ohnehin nur die Bussole.',
    ],
  },
  {
    id: 'k1-rondell', beat: 'k1_11', era: '1789',
    points: [[1958, 146], [1910, 215], [1852, 248], [1830, 303], [1815, 328]],
    lines: [
      'Unten liegt das Wasser. Lassen Sie sich vom Licht darin nicht täuschen.',
      'Wenn eines der Lichter zurückweicht, geben Sie ihm Platz. Nicht ins Wasser hinterher.',
      'Am Ufer haben Sie festen Boden. Das genügt mir als taktischer Rat.',
    ],
  },
  {
    id: 'k2-parkzaun', beat: 'k2_0', era: 'today',
    points: [[1059, -833], [1240, -901], [1380, -880], [1460, -760], [1533, -600], [1600, -470], [1680, -400]],
    lines: [
      'Der Parkzaun liegt ein gutes Stück von hier. Heute ist der Weg wenigstens hell.',
      'Auf einer Karte ist der Zaun ein Strich. Im Wald muss man erst einmal den Anfang finden.',
      'Nehmen Sie lieber den Bogen des Weges. Ein gerader Strich hilft nicht gegen einen Graben.',
      'Auf diesem Boden hört man Sie schon von Weitem. Im Frost wird das nicht besser.',
      'Wenn Ihnen der Weg gleichförmig vorkommt, sehen Sie auf die Abzweige. Einer genügt, um falsch anzukommen.',
      'Vorne hält der Wald den Wind ab. An den Schuhen merkt man den Frost trotzdem.',
      'Bleiben Sie auf dieser Seite des Hangs. Der Zaun läuft uns nicht weg.',
      'Den Zaun werden wir drüben brauchen. Ein Tor ist immer auch ein Platz, an dem jemand wartet.',
      'Gehen Sie ruhig weiter. Die Eile fängt erst im Februar an.',
      'Die Karte zählt keine Höhenmeter. Ich erwähne das nur zu ihrer Entlastung.',
      'Das Torhaus ist unser Ziel. Erst dort wechseln wir in die Nacht.',
      'Vorne an der Biegung bleiben Sie auf dem Hauptweg. Der Zaun liegt dahinter.',
      'Auf der letzten Strecke bleiben Sie auf dem Weg. Im Dunkeln finden wir ihn schlechter wieder.',
      'Gleich ist der Parkzaun da. Merken Sie sich, wo Sie hergekommen sind.',
    ],
  },
  {
    id: 'k2-allee', beat: 'k2_2', era: '1793-02', when: { flag: 'k2.augen', set: false },
    // The Torhaus is solid in February. Follow the north side and the open park fence.
    points: [[1672, -408], [1674, -404], [1650, -401], [1614.3, -401],
      [1611.6, -402.5], [1610, -403], [1575, -410], [1537, -476], [1500, -542]],
    lines: [
      'Gehen Sie auf festem Boden. Ihre Spur ist auf dem hellen Grund gut zu sehen.',
      'Wenn Sie etwas hören, warten Sie einen Atemzug. Sie müssen nicht jedem Geräusch entgegengehen.',
      'Ich würde die Laterne bereithalten. Zum Ausmachen, meine ich.',
    ],
  },
  {
    id: 'k2-orangerie', beat: 'k2_2', era: '1793-02', when: { flag: 'k2.patrol_clear', set: true },
    points: [[1478, -584], [1465, -676], [1434, -800], [1380, -900], [1275, -960]],
    lines: [
      'Sehen Sie zurück zur Hecke. Dort brach unsere Spur ab. Das ist der Abstand, den Sie gebraucht haben.',
      'laub.bark.hound_lost.01',
      'Der Raureif zeigt den Weg nur, solange keiner darüberläuft. Sehen Sie auch neben die Spur.',
      'Die Orangerie liegt vor uns. Nehmen Sie lieber den festen Weg als die offene Wiese.',
      'Der Wind wechselt am Hang. Wenn Sie wieder Hunde hören, bleiben Sie erst einmal stehen.',
      'Unter den Bäumen lässt sich die Spur schwerer lesen. Suchen Sie sie auf den hellen Stellen.',
      'An der Orangerie bekommen wir Antworten. Oder zumindest weniger Platz, um uns zu verlaufen.',
      'Wir sind fast da. Die Spur führt zum Haus, nicht weiter den Hang hinab.',
    ],
  },
  {
    id: 'k2-wachhaus', beat: 'k2_4', era: '1793-02', arrivalRadius: 26,
    points: [[1275, -960], [1210, -1000], [1176, -1058], [1180, -1120]],
    lines: [
      'Zum Wachhaus halten Sie sich am Rand. Von dort sehen Sie, wer sich am Feuer wärmt.',
      'Nicht jedes Licht muss eine Laterne sein. Wir sehen es früh genug.',
      'Das Wachhaus steht vor dem Gitter. Bleiben Sie am Weg, dann sehen Sie es früh genug.',
    ],
  },
  {
    id: 'k3-ehrenhof', beat: 'k3_0', era: 'today',
    points: [[1059, -833], [1100, -901], [1138, -931], [1210, -979], [1210, -1060], [1210, -1114]],
    lines: [
      'Zum Ehrenhof geht es bergauf. Ich zähle die Schritte, Sie gehen sie.',
      'Der Hof liegt oben. Es ist derselbe Anstieg wie damals, auch wenn heute niemand mehr am Tor steht.',
      'Am Hang kann man zwischen den Bäumen schon die Höhe des Hofes abschätzen. Ich rate trotzdem zum Weg.',
      'Wenn wir am Hof ankommen, ist es drüben noch Nachmittag. Das ist wichtig.',
      'Wir gehen oben in den Hof. Die Bussole braucht Platz für den Wechsel, und Sie vermutlich auch.',
      'Gleich kommt der Ehrenhof. Suchen Sie die Markierung dort, wo der Weg eben wird.',
    ],
  },
  {
    id: 'k3-garten', beat: 'k3_6', era: '1793-07',
    points: [[1292, -1175], [1315, -1220], [1295, -1260], [1270, -1293]],
    lines: [
      'Im Freien können Sie durchatmen. Bleiben Sie trotzdem unten, solange Sie die Hunde hören.',
      'Vorne ist die Gärtnerei. Nehmen Sie den Rand, wo der Boden dunkler ist.',
    ],
  },
  {
    id: 'k3-zwinger', beat: 'k3_7', era: '1793-07',
    points: [[1270, -1293], [1272, -1330], [1276, -1418], [1263, -1500], [1258, -1566]],
    lines: [
      'laub.bark.hounds_near.01',
      'Die Hunde sind weiter unten. Gehen Sie erst, wenn Sie wissen, auf welcher Seite.',
      'Ich weiß, dass Sie schneller könnten. Das weiß der Hund auch, und darauf wartet er.',
      'Halten Sie sich auf dem letzten Stück an den Rand. Jost sollte am Zwinger sein.',
    ],
  },
  {
    id: 'k3-heim', beat: 'k3_9', era: 'today',
    points: [[1216, -1571], [1260, -1450], [1300, -1300], [1320, -1180], [1220, -1050], [1160, -943], [1059, -833]],
    lines: [
      'laub.bark.return.02',
      'Der Weg zur Quelle ist hier derselbe. Nur die Hunde fehlen auf ihm.',
      'Marlene wartet an der Quelle. Wir sollten ihr erzählen, was wir gesehen haben.',
      'Einmal nicht zur Eile mahnen. Auch das muss ich erst lernen.',
      'Bleiben Sie am Hang auf dem Weg. Wir haben für heute genug Abkürzungen genommen.',
      'Wenigstens können wir diesmal das Licht auslassen, wenn wir wollen.',
      'Oben ist der Hof. Wir gehen daran vorbei und hinunter zum Wasser.',
      'Vielleicht sollten wir den Bericht erst anfangen, wenn wir am Trog sitzen.',
      'Es tut gut, wieder Schritte zu hören, die uns nicht folgen.',
      'Die Quelle liegt unterhalb des Weges. Sobald Sie Wasser hören, ist es nicht mehr weit.',
      'Ich halte Sie nicht länger auf. Ich bin ja ohnehin dabei.',
      'Bis zum Trog ist es nur noch der letzte Hang. Lassen Sie den Hof hinter sich.',
      'Der Rückweg ist jetzt fast aufgebraucht. Wir gehen direkt zu Marlene.',
      'Da unten muss das Wasser sein. Ich warte, bis Sie angekommen sind.',
      'Das nächste Geräusch sollte der Bach sein. Endlich wieder eine einfache Feststellung.',
    ],
  },
  {
    id: 'k4-tal', beat: 'k4_1', era: 'today',
    points: [[1059, -833], [990, -861], [898, -908], [819, -875], [760, -915], [650, -930], [545, -911], [497, -900]],
    lines: [
      'Folgen Sie dem Weg hinunter. An der Quelle haben wir lange genug gestanden.',
      'Hören Sie das Wasser hinter uns? Von hier an wird es leiser.',
      'Die Karte zeigt das Tal auf einer Handbreit. Zu Fuß ist es etwas großzügiger.',
      'Der Talweg hält sich an den Hang. Bei Dunkelheit ist das eine bessere Auskunft als meine Karte.',
      'Man sieht im Wald immer nur bis zum nächsten Knick. Das genügt in der Regel.',
      'Geben Sie acht, wo der Weg abfällt. An den Wachhäusern brauchen wir Sie noch auf beiden Füßen.',
      'Unten stehen die Wachhäuser. Merken Sie sich ihre Stelle, bevor wir wechseln.',
      'Wenn Sie im Dunkeln das Ende des Weges vermuten, sehen Sie noch einmal auf die Markierung.',
      'Wir wechseln erst am Taleingang. Bis dahin bleibt es dieses Jahr.',
      'Gleich sind wir unten. Am Taleingang steht der Ankerpunkt, dort wechseln wir.',
      'Hier wird der Weg flacher. Das Tal nimmt uns auf, ob es will oder nicht.',
    ],
  },
  {
    id: 'k4-westblick', beat: 'k4_3', era: '1796',
    points: [[508, -900], [470, -905], [380, -905], [300, -903], [200, -905]],
    lines: [
      'Sehen Sie, wie die Straße nach Westen zieht. Die Karren müssen bei dieser Last auf ihr bleiben.',
      'Ich hätte früher die Straße vermessen. Heute interessieren mich die Steine darauf.',
      'Noch sehen wir nur den Waldrand. Von der Kuppe schauen wir über ihn hinweg.',
      'Am Waldrand wird der Blick frei. Suchen Sie die Markierung oberhalb des Weges.',
    ],
  },
  {
    id: 'k4-magazin', beat: 'k4_4', era: '1796',
    points: [[202, -904], [300, -903], [380, -905], [470, -902], [496, -842]],
    lines: [
      'Auf demselben Weg zurück. Diesmal suchen wir kein Schloss am Ende.',
      'Wenn wir bei den Wachhäusern sind, biegen wir zum Baumagazin ab.',
      'Soll müsste noch da sein. Er geht gewöhnlich erst, wenn der letzte Posten stimmt.',
      'Das Baumagazin steht abseits der Straße. Achten Sie auf die Abzweigung.',
      'Fragen Sie dort nach Soll. Die Antwort wird länger sein als die Frage.',
    ],
  },
  {
    id: 'k4-steinplatz', beat: 'k4_5', era: '1796',
    points: [[478, -852], [530, -910], [650, -930], [800, -960], [1000, -1000], [1130, -1060], [1216, -1114]],
    lines: [
      'Zum Ehrenhof geht es jetzt bergauf. Den Karren war die andere Richtung sicher lieber.',
      'Wenn Sie Spuren von Rädern sehen, bleiben Sie am Rand. Die Straße ist breit genug.',
      'Vom Tal sieht man nur den Hang. Was oben fehlt, sieht man erst, wenn man dort steht.',
      'An Geröll und Staub erkennt man keine Grenze. Halten Sie sich lieber an die Straße.',
      'Die Steine am Weg tragen kein Verzeichnis. Da hätte Soll wenigstens etwas zu tun.',
      'Der Hang macht einen Bogen. Halten Sie ihn auf derselben Seite, dann kommen wir hinauf.',
      'Ein Karren leer bergauf, voll bergab. Immerhin hat jemand bis zwei gezählt.',
      'Den letzten Anstieg habe ich auf der Karte kleiner in Erinnerung. Das ist wohl die Schuld der Erinnerung.',
      'Oben liegt der Ehrenhof. Erinnern Sie sich, wo das Tor stand.',
      'Gehen Sie so weit, bis der Hof eben wird. Dort sehen wir weiter.',
      'Der Hof ist nah. Lassen Sie sich nicht von jedem Mauerrest vom Weg ziehen.',
      'Noch ein Stück. Ich möchte sehen, was sie auf dem Steinplatz übrig gelassen haben.',
      'Jetzt kommt der Hof. Ich hätte gern eine bessere Nachricht für das Ende des Weges.',
      'Oben halte ich mich kurz. Erst einmal sehen wir uns die Stelle an.',
    ],
  },
  {
    id: 'k4-brunnen', beat: 'k4_8', era: '1796',
    points: [[1240, -1193], [1260, -1240], [1300, -1320], [1340, -1400], [1386, -1477]],
    lines: [
      'Der Brunnen liegt beim alten Forsthaus. Sie werden ihn auch ohne das Haus erkennen.',
      'Ich bin diesen Weg einmal mit einem Stativ gegangen. Heute haben Sie es leichter.',
      'Wenn Sie an einer Senke vorbeikommen, bleiben Sie oben auf dem Weg. Ich wollte Sie zum Brunnen führen.',
      'Meinen Standpunkt suchte ich mir nach der Aussicht aus. Was ich da sehen würde, wusste ich noch nicht.',
      'Bis zum Brunnen ist es noch ein Stück. Was ich dort sagen muss, wartet so lange.',
      'Gleich sind wir da. Wenn Sie Wasser hören, nehmen Sie sich einen Augenblick.',
    ],
  },
  {
    id: 'k4-zwinger', beat: 'k4_11', era: 'today',
    points: [[1386, -1477], [1310, -1525], [1216, -1571]],
    lines: [
      'Der Weg zum Zwinger ist noch da. Gehen Sie weiter auf ihn zu.',
      'Hören Sie erst hin, wenn Sie angekommen sind. Hier trägt der Wald alles durcheinander.',
      'Am Zwinger nehmen Sie sich Zeit. Die Hunde kennen unsere Eile schon.',
    ],
  },
];

export const CAMPAIGN_WALKS = SOURCE.map(({ points, lines, ...leg }) => {
  const path = new Polyline(points);
  const spacing = path.length / (lines.length + 1);
  const remarks: WalkRemark[] = lines.map((line, i) => ({
    at: spacing * (i + 1),
    line: line.includes('.') && !line.includes(' ') ? line : `laub.walk.${leg.id}.${i + 1}`,
  }));
  const direct = new Polyline([points[0]!, points.at(-1)!]);
  return { ...leg, path, direct, goal: path.pointAt(path.length), remarks, lines };
});

const campaignRemarkIds = new Set(CAMPAIGN_WALKS.flatMap((leg) => leg.remarks.map((remark) => remark.line)));

export function isCampaignRemark(id: string | undefined): boolean {
  return id !== undefined && campaignRemarkIds.has(id);
}

export function activeCampaignWalk(beat: string | null, era: Era, flags: Readonly<Record<string, unknown>>) {
  // Once the hedge is clear, the Orangerie leg supersedes the avenue on the same beat.
  return CAMPAIGN_WALKS.findLast((walk) => walk.beat === beat && walk.era === era &&
    (!walk.when || !!flags[walk.when.flag] === walk.when.set));
}

/** Progress starts at the player’s new position after a jump. Heard remarks last for the session. */
export class CampaignRemarkCursor {
  private readonly heard = new Set<string>();
  private legId: string | null = null;
  private progress = 0;
  private missed: WalkRemark | undefined;
  private previous: { x: number; z: number } | null = null;

  reset(): void {
    this.legId = null;
    this.previous = null;
    this.missed = undefined;
  }

  update(beat: string | null, era: Era, position: { x: number; z: number }, flags: Readonly<Record<string, unknown>>, quiet: boolean) {
    const leg = activeCampaignWalk(beat, era, flags);
    if (!leg) {
      this.reset();
      return undefined;
    }

    const { x, z } = position;
    const route = leg.path.project(x, z);
    const direct = leg.direct.project(x, z);
    // Keep the authored cadence on the route and spread the same lines evenly on its shortcut.
    // Between the two, give the closer path more weight, with no cutoff for walking elsewhere.
    const weight = route.dist / (route.dist + direct.dist || 1);
    const s = route.s * (1 - weight) + direct.s / leg.direct.length * leg.path.length * weight;
    const walked = this.legId === leg.id && this.previous !== null &&
      Math.hypot(x - this.previous.x, z - this.previous.z) < 15;
    this.legId = leg.id;
    this.previous = { x, z };
    const previous = this.progress;
    const arrived = Math.hypot(x - leg.goal.x, z - leg.goal.z) <= (leg.arrivalRadius ?? 6);
    if (!walked || arrived) {
      this.progress = arrived ? leg.path.length : s;
      this.missed = undefined;
      return undefined;
    }
    if (s <= previous) return undefined;
    this.progress = s;
    const slot = crossedRemark(leg.remarks, previous, s);
    if (!slot) return undefined;
    const remark = this.heard.has(slot.line) ? undefined : slot;
    const next = this.missed ?? remark;
    if (!next) return undefined;
    if (!quiet) {
      this.missed = next;
      return undefined;
    }
    // Keep at most one deferred line, so a long conversation does not build up a backlog.
    this.missed = this.missed ? remark : undefined;
    this.heard.add(next.line);
    return { id: next.line, line: leg.lines[leg.remarks.indexOf(next)]! };
  }
}
