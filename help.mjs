import {
  modal,
  el,
  btn,
  note,
  input,
  div,
  icon,
  bold,
  actions,
} from "./ui.mjs";
const topics = [
  [
    "Aloittaminen",
    "settings",
    "Valitse noutomyymälä ja tarkista hintojen lähde. Voit kokeilla sovellusta heti aloitusvalikoimalla.",
    "Asetukset → Kauppa ja tuoteluettelo",
    "Miksi tuote puuttuu?",
    "Tuo oma luettelo ja tarkista aktiiviset suodattimet sekä ruokarajoitteet.",
    "store",
  ],
  [
    "Ostoslista",
    "list",
    "Napauta hakukenttää kirjoittaaksesi tai suurennuslasia selataksesi ilman näppäimistöä. Hae aterioita -haulla löydät tallennetut ateriat myös ainesosan nimellä. Rajaa hakua kohdasta Osastot ja suodattimet. Napauta tuotetta. Valitse määrä ja paina Lisää tai pyyhkäise oikealle. Palaa listalle painamalla Valmis. Muuta valintaa napauttamalla tuotteen nimeä.",
    "−   2   +   →   Lisää",
    "Miten poistan tuotteen?",
    "Pyyhkäise vasemmalle tai paina rivin rastia. Kumoa palauttaa viimeksi poistetun rivin. Tyhjennä lista poistaa vahvistuksen jälkeen kaikki rivit myös jaetulta listalta. Se ei lisää ostoksia historiaan tai arkistoon.",
  ],
  [
    "Käsialantunnistus",
    "camera",
    "Kuvaa koko paperi suoraan ylhäältä. Siirrä rajauksen kulmia tarvittaessa. Tarkista ensin epävarmat rivit ja vahvista haluamasi tuotteet.",
    "omena 3x   →   3 omenaa",
    "Voinko kuvata monta sivua?",
    "Valitse useita kuvia tai lisää sivu esikatselussa. Käytä vain yhtä kuvaa kustakin sivusta. Tarkista toistuvat tuotteet.",
    "scan",
  ],
  [
    "Tuoteluettelo",
    "cart",
    "Avaa Tuo luettelo ja valitse JSON tai koko ZIP. Pidä välilehti auki, tarkista muutokset ja hyväksy tuonti. Vie luettelo erikseen varmuuskopiosta.",
    "ZIP   →   Esikatselu   →   Yhdistä",
    "Entä jos tuonti epäonnistuu?",
    "Tarkista, että lataus valmistui ja laitteessa on tilaa. Voit tuoda pienemmät lisäykset yksitellen.",
    "store",
  ],
  [
    "Sanakirja ja suosikit",
    "star",
    "Muista kirjoitusasu korjaa käsialan tulkintaa. Muista valinta yhdistää hakusanan tuotteeseen. Tähti lisää tuotteen suosikkeihin.",
    "Tuo luettelo   →   Tuo sanakirja",
    "Miten poistan väärän valinnan?",
    "Avaa muistetut valinnat ja valitse Unohda. Tarkista myös mahdollinen pakkauskoko.",
    "prefs",
  ],
  [
    "Ateriat ja reseptit",
    "groups",
    "Luo ryhmä tai liitä reseptin linkki. Tarkista ainekset ja valitse puuttuvat tuotteet. Muuta annoksia ennen lisäämistä.",
    "4 annosta × 2 erää = 8 annosta",
    "Muuttuuko tallennettu ateria?",
    "Listalla muokkaaminen koskee vain kyseistä kopiota. Alkuperäistä muokataan Ateriat-välilehdellä. Jos linkki ei toimi, liitä ainekset tekstinä.",
  ],
  [
    "Viikkosuunnitelma",
    "calendar",
    "Valitse päivä ja Ateria. Aseta annokset ja aterian ajankohta. Avaa suunniteltu ateria siirtääksesi tai kopioidaksesi sen.",
    "Viikko   →   Esikatsele   →   Luo lista",
    "Miksi määrä poikkeaa reseptistä?",
    "Ostokset pyöristetään kokonaisiin pakkauksiin. Tarkista kotivarasto ja yhdistetyt määrät ennen listan luontia.",
  ],
  [
    "Perheen yhteinen lista",
    "share",
    "Avaa Jaa lista ja luo kutsu. Lähetä linkki vain luotetuille henkilöille. Linkin saaja voi lukea ja muokata listaa.",
    "Jaa lista   →   Kutsulinkki",
    "Miksi en näe muutoksia?",
    "Tarkista verkkoyhteys ja synkronoinnin tila. Kauppatila päivittyy automaattisesti. Keräysmerkinnässä näkyy laitteen nimi. Paikallinen kopio ei synkronoidu.",
    "sharing",
  ],
  [
    "Kauppatila ja S-kaupat",
    "cart",
    "Kauppatilassa napauta kerättyä tuotetta. Muokkaa osastojen järjestystä oman myymäläsi mukaan. Tarkista verkko-ostokset ja avaa ostoskori S-kaupoissa. Vahvista ostokset sovelluksessa vasta tilauksen jälkeen.",
    "Tarkista ostokset → Avaa S-kaupassa → Ostokset tehty",
    "Tekeekö sovellus tilauksen?",
    "Vahvistat itse tuotteet, hinnat, noutoajan ja maksun S-kaupoissa.",
  ],
  [
    "Varmuuskopiot ja laitteet",
    "settings",
    "Vie varmuuskopio sekä tuoteluettelo ennen selaintietojen tyhjennystä. Siirrä tiedostot yksityisesti uudelle laitteelle. Tuo luettelo ja valitse Palauta.",
    "Vie varmuuskopio   +   Vie luettelo",
    "Voinko yhdistää kahden laitteen tiedot?",
    "Voit valita ristiriitojen käsittelytavan esikatselussa. Korvaa kaikki vaihtaa nykyiset tiedot tuodun kopion tietoihin.",
    "backup",
  ],
  [
    "Mitä uutta?",
    "star",
    "Versiossa 34.0 voit valita arkistopohjan tuotteet ja määrät ennen uuden listan luontia. Hae aterioita löytyy tuotehaun vierestä. Tyhjennä lista poistaa sisällön ilman arkistointia tai ostokirjausta. Uuden listan nimessä näkyvät viikon numero ja vuosi. Tyhjän listan oletusnimi päivittyy viikon vaihtuessa. Samannimiset arkistopohjat eivät korvaa toisiaan.",
    "Listan toiminnot → Ostokset tehty → Vahvista ostokset",
    "Miten saan päivityksen?",
    "Avaa sovellus verkossa ja valitse Päivitä sovellus, kun uusi versio on valmis. Tallenna ensin keskeneräiset muutokset.",
  ],
  [
    "Perhe ja synkronointi",
    "cloud",
    "Luo perhe ensin laitteella, jonka luetteloa haluat käyttää. Valitse jaettavat tiedot. Avaa jokaisessa muussa selaimessa oma 15 minuutin kertakutsu. Voit myös lukea QR-koodin kameralla tai liittää koodin kohdassa Liity perheeseen.",
    "Asetukset → Jakaminen → Perhe ja synkronointi",
    "Milloin muutokset näkyvät?",
    "Pidä sovellus auki luettelon siirron ajan. Muutokset tallentuvat myös ilman verkkoa ja siirtyvät yhteyden palatessa. Sulje avoin muokkaus nähdäksesi päivitykset. Pilvipainikkeesta näet laitteet, tilanteen ja palautuspisteet. Älä tyhjennä ylläpitäjän selaimen tietoja.",
    "sharing",
  ],
  [
    "Arkistoidut listat",
    "archive",
    "Palaa tilauksen jälkeen sovellukseen ja valitse Ostokset tehty. Voit nimetä pohjan ennen vahvistamista. Jos avasit ostoskorin Avaa S-kaupassa -linkistä, tarkista ostetut tuotteet ja määrät tilauksesta. Korjatut tuotteet ja määrät tallentuvat sekä listapohjaan että ostohistoriaan. Aterioiden ainekset näkyvät pohjassa ostettuina pakkauksina. Perhetilassa arkisto jaetaan listojen mukana.",
    "Listan toiminnot → Arkistoidut listat → Käytä pohjana",
    "Muuttuuko alkuperäinen pohja?",
    "Valitse tuotteet, säädä määrät painikkeilla − ja + ja valitse Käytä pohjana. Saat oman kopion ilman keräysmerkintöjä. Jos nykyisellä listalla on tuotteita, kopio avautuu erillisenä listana. Arkistointi ei kirjaa kuluja.",
  ],
];
export function helpTopic(context, tab) {
  const rules = [
    [/arkisto/i, 12],
    [/perhe|synkronointi/i, 11],
    [/kuva|tunnist|käsiala|lue ostoslista/i, 2],
    [/sanakirja|valinnat/i, 4],
    [/luettelo|tuotesivu/i, 3],
    [/kutsu|jaa lista|yhteinen/i, 7],
    [/kauppatila|tarkista ostokset/i, 8],
    [/viikko|ateria|päivä/i, 6],
    [/resepti|ryhmä|aines/i, 5],
    [/varmuus|palauta/i, 9],
    [/tuote|haku/i, 1],
  ];
  return rules.find(([re]) => re.test(context))?.[1] ?? [1, 5, 6, 0][tab];
}
export function help(context, tab, go, current = false) {
  const { body, foot, close, d } = modal("Ohjeet");
  const focus = current ? 10 : helpTopic(context, tab),
    q = input("", "Hae ohjeista"),
    area = div("stack tight");
  d.classList.add("help");
  function show() {
    const key = q.value.trim().toLocaleLowerCase("fi");
    area.replaceChildren();
    for (const i of [focus, ...topics.keys()].filter(
      (v, i, a) => a.indexOf(v) === i,
    )) {
      const [name, symbol, info, sample, question, answer, section] = topics[i];
      if (!topics[i].join(" ").toLocaleLowerCase("fi").includes(key)) continue;
      const detail = el(
        "details",
        "box",
        el("summary", "line", icon(symbol), name),
        div(
          "stack tight",
          el("p", "", info),
          div("example line", icon(symbol), bold(sample)),
          el("details", "", el("summary", "", question), note(answer)),
          section &&
            !context &&
            btn(
              "Avaa asetukset",
              () => {
                close();
                go(section);
              },
              "tint",
            ),
        ),
      );
      detail.open = key ? area.childElementCount === 0 : i === focus;
      area.append(detail);
    }
    if (!area.childElementCount)
      area.append(
        note("Ei osumia. Kokeile esimerkiksi sanaa kuva tai luettelo."),
      );
  }
  q.oninput = show;
  body.append(q, area);
  show();
  foot.append(btn("Valmis", close, "primary full"));
}
