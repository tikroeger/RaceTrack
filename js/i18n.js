/*
 * Languages. English is written into the page and the code; this file holds
 * the German. The page starts in the first language the browser asks for that
 * we have (navigator.languages), unless the player picked one with the
 * language button.
 *
 *   t('{p} completes lap {l} of {n}.', { p, l, n })
 *
 * Text built in code is looked up by its English template. Static page text
 * carries data-i18n="key" (its English stays in the HTML) and
 * data-i18n-attr="attribute:key" for attributes.
 */
(function (root) {
  'use strict';

  const DE = {
    // ------------------------------------------------------------ static page
    'doc.title': 'RaceTrack: das Rennspiel auf Karopapier',
    'doc.description': 'RaceTrack, das klassische Rennspiel mit Bleistift und Papier, im Browser. 1 bis 4 Spieler, Computergegner und vierzehn Strecken von leicht bis Experte.',
    'brand.aria': 'RaceTrack Startseite',
    'brand.tag': 'Bleistift, Papier &amp; Schwung',
    'btn.rules': 'Spielregeln',
    'setup.track': 'Strecke wählen',
    'setup.tracks': 'Strecken',
    'setup.drivers': 'Fahrer',
    'setup.rules': 'Rennregeln',
    'setup.laps': 'Runden',
    'setup.crash': 'Strafe bei Unfall',
    'setup.aids': 'Fahrhilfen',
    'aids.0': 'Keine: du bist auf dich gestellt',
    'aids.1': 'Züge markieren, die zum Unfall führen',
    'aids.2': 'Auch Züge markieren, nach denen ein Unfall unvermeidlich ist',
    'setup.extras': 'Extras',
    'opt.features': '<b>Streckenelemente</b><small>Öl, Eis, Kies, Boost-Felder, Reifenstapel und Sprünge, auf den Strecken, die sie haben.</small>',
    'opt.hazards': '<b>Bewegliche Gefahren</b><small>Züge, rollende Felsbrocken und umherlaufende Schafe, auf den Strecken, die sie haben.</small>',
    'opt.items': '<b>Item-Boxen</b><small>Fahr durch eine ?-Box für Nitro, Öl, Minen, Störsender, einen Schild oder eine Rakete.</small>',
    'opt.slipstream': '<b>Windschatten</b><small>Lande direkt hinter einem anderen Auto und du bekommst gratis +1 Tempo.</small>',
    'opt.bumping': '<b>Rempeln</b><small>Lande auf einem Auto und schieb es ein Feld weiter, vielleicht von der Strecke.</small>',
    'btn.start': 'Rennen starten',
    'board.aria': 'Rennstrecke',
    'pad.aria': 'Tempo ändern',
    'help.pick': 'Wähle einen der neun Punkte um den <b>Geisterpunkt</b> (dort landet dein Auto, wenn du dein Tempo hältst).',
    'help.touch': 'Tippe auf einen Punkt auf dem Spielfeld oder hier auf einen Pfeil. Wische über das Spielfeld, um dich umzusehen.',
    'help.keys': 'Tasten: der 3&times;3-Block <kbd data-code="KeyQ">Q</kbd><kbd data-code="KeyW">W</kbd><kbd data-code="KeyE">E</kbd> &hellip; <kbd data-code="KeyZ">Y</kbd><kbd data-code="KeyX">X</kbd><kbd data-code="KeyC">C</kbd> oder der Ziffernblock. <kbd>H</kbd> Tipp, <kbd>P</kbd> Leiste ausblenden.',
    'btn.hint': 'Tipp',
    'btn.restart': 'Neustart',
    'btn.new': 'Neues Rennen',
    'race.standings': 'Stand',
    'race.log': 'Rennverlauf',
    'foot': 'RaceTrack ist ein klassisches Spiel für Bleistift und Karopapier, gespielt seit den 1960ern. Dies ist eine kostenlose Browser-Version.',
    'res.driver': 'Fahrer',
    'res.time': 'Zeit',
    'res.crashes': 'Unfälle',
    'btn.view': 'Strecke ansehen',
    'btn.again': 'Noch mal',
    'btn.gotit': 'Alles klar',
    'rules.momentum': '<b>Schwung.</b> In jedem Zug wiederholt dein Auto seinen letzten Zug. Dieser Punkt ist der <em>Geisterpunkt</em>.',
    'rules.steer': '<b>Lenken.</b> Du darfst auf dem Geisterpunkt oder einem der 8 Punkte drumherum landen. So änderst du dein Tempo pro Zug um höchstens ein Feld zur Seite und ein Feld nach oben oder unten. Bremse also rechtzeitig.',
    'rules.track': '<b>Bleib auf der Strecke.</b> Die ganze Linie deines Zugs muss auf der Strecke bleiben. Verlässt sie die Strecke, hast du einen <b>Unfall</b>: Dein Auto bleibt stehen, kommt zurück an den Anfang des Zugs, und du setzt zwei Züge aus (oder vier, oder du scheidest aus, je nach Rennregeln).',
    'rules.park': '<b>Nicht auf anderen Autos parken.</b> Du darfst deinen Zug nicht auf einem Punkt beenden, auf dem ein anderes Auto steht. <em>Durch</em> eins hindurchfahren ist erlaubt.',
    'rules.win': '<b>Gewinnen.</b> Fahr in Pfeilrichtung um die Strecke und über die Ziellinie. Die wenigsten Züge gewinnen. Kommen zwei Autos in derselben Spielrunde ins Ziel, gewinnt das Auto, das die Linie in seinem Zug früher überquert hat. Eine Zeit wie <i>31,4</i> heißt also: Die Linie wurde nach 40&nbsp;% von Zug 32 überquert.',
    'rules.fair': '<b>Fairer Start.</b> Die Startplätze werden ausgelost, und wer zuerst zieht, wechselt jede Spielrunde. Denn wer zuerst zieht, hat freie Bahn. (Bei zwei Autos lässt sich das in den Rennregeln abschalten: Dann zieht ihr einfach abwechselnd.)',
    'opt.numbers': '<b>Züge nummerieren</b><small>Schreibt 1 bis 9 an die neun Punkte, angeordnet wie ein Ziffernblock (5 behält das Tempo), damit alle ihren Zug ansagen können. Die Zifferntasten wählen sie auch.</small>',
    'opt.rotate': '<b>Abwechselnd zuerst ziehen</b><small>Bei zwei Autos hat freie Bahn, wer zuerst zieht. Ein Wechsel in jeder Spielrunde gleicht das aus, deshalb zieht jedes Auto manchmal zweimal hintereinander.</small>',
    'rules.extras': 'Extras: jedes lässt sich in den Rennregeln ein- oder ausschalten.',
    'sum.features': '<b>Streckenelemente</b> <small>Öl, Eis, Kies, Boosts, Sprünge</small>',
    'sum.contact': '<b>Autokontakt</b> <small>Windschatten, Rempeln, 3 Leben</small>',
    'sum.items': '<b>Item-Boxen</b> <small>Nitro, Öl, Minen, Störsender, Schilde, Raketen</small>',
    'sum.hazards': '<b>Bewegliche Gefahren</b> <small>Züge, Felsbrocken, Schafe</small>',
    'leg.boost': '<span class="sw sw-boost"></span><b>Boost-Feld:</b> Landest du darauf, bekommst du ein Feld Tempo extra in Pfeilrichtung.',
    'leg.oil': '<span class="sw sw-oil"></span><b>Öl:</b> Landest du in Fahrt darauf, kannst du im nächsten Zug nicht lenken.',
    'leg.ice': '<span class="sw sw-ice"></span><b>Eis:</b> Du kannst nicht diagonal lenken, also dein Tempo nur entlang einer Achse ändern.',
    'leg.gravel': '<span class="sw sw-gravel"></span><b>Kies:</b> Dein Auto bleibt sofort stehen, und du setzt 3 Züge aus. Den gewonnenen Boden behältst du, also immer noch besser als die Mauer.',
    'leg.pillar': '<span class="sw sw-pillar"></span><b>Reifenstapel:</b> ein festes Hindernis. Fahr drumherum.',
    'leg.ramp': '<span class="sw sw-ramp"></span><b>Rampe:</b> Ein Zug, der auf der Rampe beginnt, darf übers Wasser fliegen, wenn er auf der Straße dahinter landet. Springst du zu kurz, geht es an der gestrichelten blauen Anlauflinie weiter, weit genug zurück, um Tempo aufzubauen.',
    'leg.tow': '<span class="sw sw-tow"></span><b>Windschatten:</b> Beende deinen Zug ein oder zwei Felder direkt hinter einem anderen Auto, mit Tempo 2 oder mehr, und du wirst gezogen: +1 Tempo in deine Richtung.',
    'leg.bump': '<span class="sw sw-bump"></span><b>Rempeln:</b> Du darfst auf einem anderen Auto landen. Es wird ein Feld weitergeschoben und bekommt dieses Tempo; du verlierst eins. Wird es von der Strecke geschoben, zählt das als Unfall.',
    'leg.lives': '<span class="sw sw-heart"></span><b>3 Leben</b> (eine Unfallregel): Ein Unfall kostet ein Leben und zwei Züge; ein Rempler kostet <em>beide</em> Autos ein Leben. Sind alle drei weg, scheidest du aus.',
    'items.intro': 'Fahr mit leeren Händen durch eine <b>?</b>-Box, um ein Item zu bekommen. Setz es vor deinem Zug mit <kbd>U</kbd> ein.',
    'leg.nitro': '<span class="ico">⚡</span><b>Nitro:</b> In diesem Zug kannst du um bis zu 2 Felder in jede Richtung lenken.',
    'leg.oildrop': '<span class="ico">🛢️</span><b>Öllache:</b> hinterlässt für 12 Spielrunden einen Ölfleck, wo du stehst.',
    'leg.mine': '<span class="ico">💣</span><b>Mine:</b> bleibt liegen, wo du stehst. Jedes Auto, das darüber oder höchstens ein Feld daran vorbeifährt (im roten Kreis), verunglückt.',
    'leg.jammer': '<span class="ico">📡</span><b>Störsender:</b> Der nächstgelegene Gegner vor dir (oder hinter dir) kann im nächsten Zug nicht lenken.',
    'leg.shield': '<span class="ico">🛡️</span><b>Schild:</b> wirkt von selbst: Dein nächster Unfall kostet dich keine Züge und keine Leben.',
    'leg.rocket': '<span class="ico">🚀</span><b>Rakete:</b> fliegt in deine Fahrtrichtung (du musst also in Fahrt sein), bis sie die Strecke verlassen würde. Wähle einen Punkt höchstens ein Feld neben ihrer Linie, an dem sie explodiert: Jedes Auto auf diesem Punkt oder den 8 drumherum verunglückt, als wäre es gegen eine Mauer gefahren.',
    'hazards.intro': 'Sie bewegen sich zwischen den Spielrunden, nie währenddessen. Was du beim Planen siehst, gilt auch.',
    'leg.train': '<span class="ico">🚂</span><b>Bahnübergang:</b> schließt nach Fahrplan. Das Schild zählt die Spielrunden; rote Lichter und rotes Leuchten heißen: Er schließt in der nächsten Spielrunde. In den Zug zu fahren ist ein Unfall, und ein Auto, das auf dem Übergang steht, wird erfasst.',
    'leg.boulder': '<span class="ico">🪨</span><b>Felsbrocken:</b> rollt die Straße herunter auf dich zu, ein paar Felder pro Spielrunde. Der gestrichelte Ring zeigt, wo er in der nächsten Spielrunde ist. Er walzt jedes Auto platt, das im Weg steht.',
    'leg.sheep': '<span class="ico">🐑</span><b>Schafe:</b> laufen zufällig umher, ein Feld pro Spielrunde. In eins hineinzufahren ist ein Unfall.',
    'rules.aids': 'Unfallmarkierungen und der <b>Tipp</b>-Knopf sind Fahrhilfen; du kannst sie in den Rennregeln abschalten. Computerfahrer gibt es in drei Stufen. <b>Schwer</b> fährt die mathematisch schnellste Linie: Wer sie schlägt, ist ein perfektes Rennen gefahren. <b>Par</b> ist für jede Strecke die kleinste Zahl Züge, die eine perfekte Runde braucht.',

    // --------------------------------------------------------------- tracks
    'Sunday Oval': 'Sonntagsoval',
    'Two long straights and two wide bends. Learn to brake before the turn.': 'Zwei lange Geraden und zwei weite Kurven. Lerne, vor der Kurve zu bremsen.',
    'Kidney Bean': 'Kidneybohne',
    'A roomy loop with a cheeky inward kink on the back straight.': 'Eine geräumige Runde mit einem frechen Knick nach innen auf der Gegengeraden.',
    'Riverside GP': 'Großer Preis am Fluss',
    'A proper circuit: tight hairpin, a quick chicane and a long back straight.': 'Eine richtige Rennstrecke: enge Haarnadel, schnelle Schikane und eine lange Gegengerade.',
    'Serpentine': 'Serpentine',
    'Snake through three switchbacks, then let it fly on the sweeping return.': 'Schlängle dich durch drei Kehren und gib dann auf dem weiten Rückweg Gas.',
    "Needle's Eye": 'Nadelöhr',
    'Fast and wide until it is not: two squeezes barely three squares across.': 'Schnell und breit, bis es das nicht mehr ist: zwei Engstellen, kaum drei Felder breit.',
    'Alpine Pass': 'Alpenpass',
    'Three stacked hairpins down the mountain, then a long climb back up.': 'Drei Haarnadeln übereinander den Berg hinab, dann ein langer Anstieg zurück.',
    "Devil's Teeth": 'Teufelszähne',
    'A narrow meander of square bends. Patience wins; speed puts you in the wall.': 'Ein schmaler Mäander aus eckigen Kurven. Geduld gewinnt, Tempo landet in der Mauer.',
    'Harbour Slick': 'Ölhafen',
    'Boost pads along the quay, and oil spilt right where you want to brake.': 'Boost-Felder am Kai und Öl genau dort, wo du bremsen willst.',
    'Frozen Lake': 'Zugefrorener See',
    'The big bend is sheet ice: no diagonal steering. Gravel traps catch the brave.': 'Die große Kurve ist spiegelglatt: kein diagonales Lenken. Kiesbetten fangen die Mutigen.',
    'Bridge Out': 'Brücke weg',
    'The bridge is down: hit the ramp fast enough to fly the gap, then slalom the tyre stacks.': 'Die Brücke ist eingestürzt: Nimm die Rampe schnell genug, um über die Lücke zu fliegen, dann Slalom um die Reifenstapel.',
    'Pinball Park': 'Flipperpark',
    'A wide arena full of bumpers. Pick a lane, grab a boost, mind the posts.': 'Eine weite Arena voller Bumper. Such dir eine Spur, schnapp dir einen Boost, pass auf die Pfosten auf.',
    'Sheep Meadow': 'Schafweide',
    'A gentle country loop, if the sheep would only stay off the road.': 'Eine gemütliche Landpartie, wenn die Schafe nur von der Straße blieben.',
    'Level Crossing': 'Bahnübergang',
    'The railway cuts the track twice. Watch the lights: the train waits for nobody.': 'Die Bahn kreuzt die Strecke zweimal. Achte auf die Lichter: Der Zug wartet auf niemanden.',
    'Rockfall Pass': 'Steinschlagpass',
    'A narrow mountain road where boulders roll down at you. Read their line and dodge.': 'Eine schmale Bergstraße, auf der dir Felsbrocken entgegenrollen. Lies ihre Linie und weich aus.',
    'Easy': 'Leicht',
    'Medium': 'Mittel',
    'Hard': 'Schwer',
    'Expert': 'Experte',
    'boost pads': 'Boost-Felder',
    'oil': 'Öl',
    'ice': 'Eis',
    'gravel': 'Kies',
    'tyre stacks': 'Reifenstapel',
    'jump': 'Sprung',
    'trains': 'Eisenbahn',
    'boulders': 'Felsbrocken',
    'sheep': 'Schafe',

    // ---------------------------------------------------------------- setup
    'Not racing': 'Fährt nicht mit',
    'Human': 'Mensch',
    'CPU: Easy': 'CPU: leicht',
    'CPU: Medium': 'CPU: mittel',
    'CPU: Hard': 'CPU: schwer',
    'CPU easy': 'CPU leicht',
    'CPU medium': 'CPU mittel',
    'CPU hard': 'CPU schwer',
    'Player {n}': 'Spieler {n}',
    'Name of driver {n}': 'Name von Fahrer {n}',
    'Driver {n}': 'Fahrer {n}',
    'Par <b class="par">…</b> moves/lap': 'Par <b class="par">…</b> Züge/Runde',
    'Best ({laps}) <b>{time}</b> by {name}': 'Bestzeit ({laps}) <b>{time}</b> von {name}',
    '1 lap': '1 Runde',
    '{n} laps': '{n} Runden',
    '1 driver': '1 Fahrer',
    '{n} drivers': '{n} Fahrer',
    'rule:soft': '2 Züge aussetzen',
    'rule:hard': '4 Züge aussetzen',
    'rule:out': 'Ausscheiden',
    'rule:damage': '3 Leben (eins weg pro Unfall oder Rempler)',
    'Add at least one driver.': 'Mindestens ein Fahrer muss mitfahren.',

    // ----------------------------------------------------------------- race
    'Lights out on <b>{track}</b>! {laps}, par {par} moves a lap.': 'Start frei auf <b>{track}</b>! {laps}, Par {par} Züge pro Runde.',
    '{p} sits out a turn.': '{p} setzt einen Zug aus.',
    'Show the side panel (P)': 'Seitenleiste zeigen (P)',
    'Hide the side panel (P)': 'Seitenleiste ausblenden (P)',
    'Sure?': 'Sicher?',
    ', but the shield takes it. 🛡️': ', aber der Schild fängt es ab. 🛡️',
    ' and is out of the race.': ' und scheidet aus.',
    ': {lives} left, misses {turns}.': ': noch {lives}, setzt {turns} aus.',
    ' and misses {turns}.': ' und setzt {turns} aus.',
    '1 life': '1 Leben',
    '{n} lives': '{n} Leben',
    'a turn': 'einen Zug',
    '{n} turns': '{n} Züge',
    '{p} is hit by the train 🚂': '{p} wird vom Zug erfasst 🚂',
    '{p} is flattened by a boulder 🪨': '{p} wird von einem Felsbrocken plattgewalzt 🪨',
    '{p} fires up the nitro! ⚡': '{p} zündet das Nitro! ⚡',
    '{p} drops an oil slick. 🛢️': '{p} hinterlässt einen Ölfleck. 🛢️',
    '{p} lays a mine. 💣': '{p} legt eine Mine. 💣',
    '{p} jams {q}: no steering next move! 📡': '{p} stört {q}: im nächsten Zug kein Lenken! 📡',
    '{p} fires a rocket 🚀 … and hits nothing.': '{p} feuert eine Rakete ab 🚀 … und trifft nichts.',
    "{q} is hit by {p}'s rocket 🚀": '{q} wird von der Rakete von {p} getroffen 🚀',
    'Nothing to aim at: the track ends right in front of you.': 'Kein Ziel: Direkt vor dir endet die Strecke.',
    'Tap a highlighted point to see the blast, tap it again to fire.': 'Tippe auf einen markierten Punkt, um die Explosion zu sehen, und noch einmal, um zu feuern.',
    '{p} picks up {item} {icon}': '{p} schnappt sich {item} {icon}',
    'a nitro': 'ein Nitro',
    'an oil drop': 'eine Öllache',
    'a mine': 'eine Mine',
    'a jammer': 'einen Störsender',
    'a shield': 'einen Schild',
    'a rocket': 'eine Rakete',
    '{p} drives over a mine! 💣': '{p} fährt auf eine Mine! 💣',
    "{p}'s shield takes the hit. 🛡️": 'Der Schild von {p} fängt den Treffer ab. 🛡️',
    '{p} flies over the gap!': '{p} fliegt über die Lücke!',
    "{p} catches {q}'s slipstream: +1 speed.": '{p} nutzt den Windschatten von {q}: +1 Tempo.',
    '{p} shoves {q} {where}!': '{p} schubst {q} {where}!',
    'onto a mine 💣': 'auf eine Mine 💣',
    'into the train 🚂': 'vor den Zug 🚂',
    'into the boulder 🪨': 'gegen den Felsbrocken 🪨',
    'into the sheep 🐑': 'gegen ein Schaf 🐑',
    'off the track': 'von der Strecke',
    ' {q} is out.': ' {q} scheidet aus.',
    '{q} is shoved over the line and takes the chequered flag! 🏁': '{q} wird über die Linie geschubst und sieht die Zielflagge! 🏁',
    '{p} bumps {q}.': '{p} rempelt {q} an.',
    '{p} bumps {q}, who is out of lives.': '{p} rempelt {q} an. {q} hat keine Leben mehr.',
    '{p} is out of lives too.': 'Auch {p} hat keine Leben mehr.',
    '{q} is shoved into the gravel.': '{q} wird ins Kiesbett geschubst.',
    '{p} hits a boost pad.': '{p} erwischt ein Boost-Feld.',
    '{p} beaches it in the gravel.': '{p} landet im Kiesbett.',
    '{p} slides onto oil.': '{p} rutscht aufs Öl.',
    '{p} takes the chequered flag after {t} moves!': '{p} sieht nach {t} Zügen die Zielflagge!',
    '{p} completes lap {l} of {n}.': '{p} beendet Runde {l} von {n}.',
    '{p} drives into the passing train! 🚂': '{p} fährt in den vorbeifahrenden Zug! 🚂',
    '{p} runs into a boulder! 🪨': '{p} kracht in einen Felsbrocken! 🪨',
    '{p} hits a sheep! 🐑 It trots off, unharmed.': '{p} rammt ein Schaf! 🐑 Es trottet unverletzt davon.',
    '{p} crashes at speed {s} and is out of the race.': '{p} verunglückt mit Tempo {s} und scheidet aus.',
    '{p} hits the wall at speed {s} and is out of the race.': '{p} knallt mit Tempo {s} in die Mauer und scheidet aus.',
    '{p} crashes at speed {s}: {lives} left, misses {turns}.': '{p} verunglückt mit Tempo {s}: noch {lives}, setzt {turns} aus.',
    '{p} crashes at speed {s} and misses {turns}.': '{p} verunglückt mit Tempo {s} und setzt {turns} aus.',
    '{name} wins!': '{name} gewinnt!',
    'Race over': 'Rennen vorbei',
    'Race over.': 'Rennen vorbei.',
    'Nobody made it to the finish.': 'Niemand hat das Ziel erreicht.',
    'lap {l}/{n} · speed ({vx}, {vy})': 'Runde {l}/{n} · Tempo ({vx}, {vy})',
    '{name}, your move': '{name}, du bist dran',
    '⚡ nitro on': '⚡ Nitro an',
    "You've been jammed: no steering this turn!": 'Du wurdest gestört: diesmal kein Lenken!',
    "You're on oil: no steering this turn!": 'Du stehst auf Öl: diesmal kein Lenken!',
    "You're on ice: no diagonal steering.": 'Du stehst auf Eis: kein diagonales Lenken.',
    "You're on the ramp: fast enough and you fly over the gap.": 'Du stehst auf der Rampe: Mit genug Tempo fliegst du über die Lücke.',
    'Train passing: the crossing opens in 1 round.': 'Der Zug fährt durch: Der Übergang öffnet in 1 Spielrunde.',
    'Train passing: the crossing opens in {n} rounds.': 'Der Zug fährt durch: Der Übergang öffnet in {n} Spielrunden.',
    'Train coming! The crossing closes next round.': 'Achtung, Bahn! Der Übergang schließt in der nächsten Spielrunde.',
    'Train coming! The crossing closes in 2 rounds.': 'Achtung, Bahn! Der Übergang schließt in 2 Spielrunden.',
    'Boulder rolling your way: the dashed ring shows where it will be next round.': 'Ein Felsbrocken rollt auf dich zu: Der gestrichelte Ring zeigt, wo er in der nächsten Spielrunde ist.',
    'Finished in {t}': 'Im Ziel nach {t}',
    '1 crash': '1 Unfall',
    '{n} crashes': '{n} Unfälle',
    'Out of the race': 'Ausgeschieden',
    'Lap {l}/{n}': 'Runde {l}/{n}',
    'speed {s}': 'Tempo {s}',
    '1 move': '1 Zug',
    '{n} moves': '{n} Züge',
    'misses 1 turn': 'setzt 1 Zug aus',
    'misses {n} turns': 'setzt {n} Züge aus',
    'Lap {l} of {n}': 'Runde {l} von {n}',
    'speed ({vx}, {vy})': 'Tempo ({vx}, {vy})',
    '{type} is thinking… · {lap}': '{type} überlegt … · {lap}',
    'Nitro on!': 'Nitro an!',
    'This move you can steer by up to 2 squares.': 'In diesem Zug kannst du um bis zu 2 Felder lenken.',
    'No item': 'Kein Item',
    'Drive through a ? box to get one.': 'Fahr durch eine ?-Box, um eins zu bekommen.',
    'Use': 'Einsetzen',
    'Cancel': 'Abbrechen',
    'Click a highlighted point to fire. Every car on it or next to it crashes.': 'Klick auf einen markierten Punkt, um zu feuern. Jedes Auto darauf oder daneben verunglückt.',
    'Fires along your direction of travel, so get moving first.': 'Feuert in Fahrtrichtung, also fahr erst einmal los.',
    'Keep speed': 'Tempo halten',
    'Steer {a}': 'Lenken {a}',
    'Nitro': 'Nitro',
    'Oil drop': 'Öllache',
    'Mine': 'Mine',
    'Jammer': 'Störsender',
    'Shield': 'Schild',
    'Rocket': 'Rakete',
    'Steer by up to 2 squares this move.': 'Lenke in diesem Zug um bis zu 2 Felder.',
    'Leave an oil slick where you are.': 'Hinterlasse einen Ölfleck, wo du stehst.',
    'Leave a mine where you are. Driving over it, or within a square of it, is a crash.': 'Leg eine Mine, wo du stehst. Wer darüber oder höchstens ein Feld daran vorbeifährt, verunglückt.',
    "The nearest rival can't steer on their next move.": 'Der nächstgelegene Gegner kann im nächsten Zug nicht lenken.',
    'Works by itself: your next crash costs you nothing.': 'Wirkt von selbst: Dein nächster Unfall kostet dich nichts.',
    'Fire it along your direction of travel and pick where it blows up: every car on that point or next to it crashes.': 'Feuere sie in Fahrtrichtung ab und wähle, wo sie explodiert: Jedes Auto auf dem Punkt oder daneben verunglückt.',

    // -------------------------------------------------------------- results
    '{track} · {laps} · par {par} moves': '{track} · {laps} · Par {par} Züge',
    '{t} moves': '{t} Züge',
    'DNF': 'Aus',
    '🏆 New best human time: {t} by {name} (old: {o} by {oname}).': '🏆 Neue Bestzeit: {t} von {name} (alt: {o} von {oname}).',
    '🏆 {name} sets the first best human time on this track: {t}.': '🏆 {name} stellt die erste Bestzeit auf dieser Strecke auf: {t}.',
    'Best human time on this track: {o} by {oname}.': 'Bestzeit auf dieser Strecke: {o} von {oname}.',
  };

  const LANGS = { en: 'English', de: 'Deutsch' };
  const TABLES = { de: DE };

  function detect() {
    try {
      const chosen = JSON.parse(localStorage.getItem('racetrack.lang'));
      if (LANGS[chosen]) return chosen;
    } catch (e) { /* none stored */ }
    const asked = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || 'en'];
    for (const l of asked) {
      const base = String(l).toLowerCase().split(/[-_;]/)[0];
      if (LANGS[base]) return base;
    }
    return 'en';
  }

  let lang = detect();
  const missing = new Set();

  /** Look up text by its English template (or a key) and fill in {placeholders}. */
  function t(text, vars) {
    const table = TABLES[lang];
    let out = text;
    if (table && text) {
      if (Object.prototype.hasOwnProperty.call(table, text)) out = table[text];
      else missing.add(text);
    }
    if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
    return out;
  }

  /** A key whose English text lives elsewhere (e.g. in the page): the English is the fallback. */
  function tk(key, english) {
    const table = TABLES[lang];
    if (table && Object.prototype.hasOwnProperty.call(table, key)) return table[key];
    if (table) missing.add(key);
    return english;
  }

  /** Translate the static page: data-i18n and data-i18n-attr elements, title, description. */
  function apply(doc = document) {
    doc.documentElement.lang = lang;
    for (const el of doc.querySelectorAll('[data-i18n]')) {
      if (el.dataset.en == null) el.dataset.en = el.innerHTML;
      el.innerHTML = tk(el.dataset.i18n, el.dataset.en);
    }
    for (const el of doc.querySelectorAll('[data-i18n-attr]')) {
      for (const pair of el.dataset.i18nAttr.split(';')) {
        const [attr, key] = pair.split(':');
        const store = 'en' + attr.replace(/-(\w)/g, (m, c) => c.toUpperCase()).replace(/^\w/, (c) => c.toUpperCase());
        if (el.dataset[store] == null) el.dataset[store] = el.getAttribute(attr);
        el.setAttribute(attr, tk(key, el.dataset[store]));
      }
    }
    const meta = doc.querySelector('meta[name="description"]');
    if (meta) {
      if (meta.dataset.en == null) meta.dataset.en = meta.content;
      meta.content = tk('doc.description', meta.dataset.en);
    }
    if (doc.documentElement.dataset.title == null) doc.documentElement.dataset.title = doc.title;
    doc.title = tk('doc.title', doc.documentElement.dataset.title);
  }

  const listeners = [];
  function setLang(l) {
    if (!LANGS[l] || l === lang) return;
    lang = l;
    try { localStorage.setItem('racetrack.lang', JSON.stringify(l)); } catch (e) { /* private mode */ }
    apply();
    for (const f of listeners) f(lang);
  }

  root.RTI18N = {
    t, tk, apply, setLang, LANGS, missing,
    get lang() { return lang; },
    onChange(f) { listeners.push(f); },
  };
})(typeof self !== 'undefined' ? self : this);
