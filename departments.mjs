// Finnish shop departments. A catalogue may supply a department, a path,
// a leaf category, or just a product name. Prefer explicit metadata.
const rules = [
  [
    "Lemmikit",
    /koiran|kissan|lemmik|ulkolintu|purulu|treeninami|kuivikke|jyrsij|tassu|valjaa|talutushih|turkinhoito|heittolelu|pehmolelu|kakkapussi|ruokakup|pissa-alust|makuualust|hampaidenhoi|punkkikark|juoksuhous/,
  ],
  [
    "Lapset",
    /vaip[pa]|lasten(ruo|ater|vaunu| juomat| puuro| velli| kylpy| matkus| tossu| turva)|vauv|tutti|tutit|korvik|välipalasose|leikki- ja koulu|piltti|muuti |maissinaksu|naksut ja patukat|^harsot|kantorepu|itkuhäly|muut hoitotarvik/,
  ],
  [
    "Keittiö ja kattaus",
    /leivin(ark|paper)|folio|vuoa|kattila|paist(in|o)(p|kas|mitt)|pakast(usras|epuss)|kertakäyttö|kelmu|grill(ihiil|ausvälin|in puhd)|lautas|servet|aterim|aterin|^muut ruoanvalmistustuot|mehukannu|esiliin|juustohöyl|ruoanlaittotar|muut astiat|ruoanvalmistus(?!jog|tuot)|pöytäliin|pöytätable|lasten astiat|kauhat|mukit ja kup|istuintyyn|viinilas|kylmävaraa|keittiö(veit|sak|pyy)|siivil|termos|säilöntätar|talousvaa|mittakup|leivontavälin|leikkuula|patakint|patalap|ruoanlaittokul|säilytysras|raastim|vesipull|tarjoilu|pullon- ja|sytytys/,
  ],
  [
    "Kodinhoito ja taloustarvikkeet",
    /wc[- ]|talouspaper|nenäliin|kumihansk|tiski|latti|ikkuna|siivou|puhdistusaine|vaatehuol|tahranpoist|huuhteluaine|ilmanraik|erikoiskäsittely|jätesä|roskapuss|pyykin|tekstiilivär|tuholaisten|pölypuss/,
  ],
  [
    "Urheiluravinteet, terveys ja itsehoito",
    /kotitesti|kuumemitt|intiimihoito|koronatesti|kasvomaski|vitamiin|(?<!puoli|pasta|kuitu)valmisteet$|urheilurav|laastari|käsides|ovulaatio|maitohappo|itsehoito|lc[d]-tuot|hiilihydraattijau|melatoni|kuivat marjat|proteiinijauh|teipit ja side|haava|ubikin|juomat ja jauheet|happotasaa/,
  ],
  [
    "Vapaa-aika",
    /ken[gk]|pohjallis|^pallot|virkku|ompelu|käsityö|^langat|kalenter|sadevar|lehdet|juomapull|henkar|keräilykort|pelit|kynät ja kir|toimisto|askart|lahjapaket|^liimat|autohaj|tuulilasi|ajoneuv|kopio-|pyöräil|mustekase|hiekkalel|säämisk|pysäköinti|kuntoilu|^suka|^sukk|pihalelu|ristikot|pelikirj|uima|kansio|tarrat|roosa nauha|heijast|retki|lego/,
  ],
  [
    "Kukat ja koti",
    /puutarha|kukka(?!öljy|kaali)|kukat|kasviravin|kasvien siem|tuholaistor|kynttil|lamppu|lamput|paristo|lakana|säilytyslaatik|peseytym|kastelukann|verho|sauna|juhla|^teipit|kalustetar|pyyhkeet|tyyny|ensiapulauk|hengityssuo|paloturva|sulakk|nippusit|^akut|jatkojohto|johdot|huonetuoks/,
  ],
  [
    "Kosmetiikka ja hygienia",
    /kosmetiik|itserusk|jalkanaam|intiimituotte|suuhygienia|optiset tuotte|kondomi|aurinkolas|ihokarva|irtorips|irtokynn|lahjapakkaukset (nais|mieh|laps)|suuve|korut|tuoksut|inkontinens|silmälas|hammas|hampai|saippu|shampoo|hoitoaine|hilseshamp|suihku|parta|parran|vanup|siteet|pikkuhous|tampon|hius|hiuks|meik|meikk|ripsi|luomi|kynsi|huuli|kasvo|voite|vartalo|deodor|hajuves|kylpy|puhdistusgeel|puuter|rajaus|poskipuna|kulma|silmien|ihon|iholle|aurinko(suo|voi)|hammashar/,
  ],
  ["Ideat ja sesongit", /säästöpakkauk|prismatukku/],
  ["Ruokatori", /^ruokatori|^antipastot|^porsas$|^nauta$|^lohi ja kirjolohi$/],
  [
    "Texmex ja maailman makuja",
    /tex[- ]?mex|tortilla|salsa|fajita|nacho|taco|guacamole|sushitar|juustokastik|dippimauste|maust(e(tut|tu)|amattomat) lastut/,
  ],
  [
    "Pakasteet",
    /pakaste|jäätelö|mehujää|pakkasmarja|taikinat|ranskalaiset perun|kasvissekoitu|yksittäiset kasvi|perunasuikal|kana, kalkkuna|kala ja äyriäiset|kakut, pullat|leivät ja patongit|liha ja riista|pikkusuolai|monipakkaukset|kalapuik/,
  ],
  [
    "Snacksit",
    /snack|sipsi|popcorn|perunalastu|rusina|dippijauhe|kuiva(liha|tut (luum|hedel|taatel))|kuorrutetut|pähkinäsekoit|juustonaks|^pähkinät ja mantelit$/,
  ],
  [
    "Hillot ja säilykkeet",
    /hillo|säilyk|pikkel(s|it)|hedelmäsalaat|maustekurk|suolakurk|säilötyt|oliivit|linssit|makrillit|marmelad(?!iras)|soseet ja hyyt|suklaalevit|tomaatti(murs|py)|kookos(kerma|mai)|pähkinävoi|marjavalm|mansikkavalm/,
  ],
  [
    "Karkit, suklaat ja keksit",
    /lakut|lakrit|suklaa|keks|piparkak|toffee|pastill|makeis|purukumi|salmiak|kark|tikkari|digestive|marmeladiras|välipalapatu|marengi/,
  ],
  [
    "Alkoholi- ja virvoitusjuomat",
    /virvoitus|olue|olut|lonkero|kalja|viini(t|$)|siider|energiajuo|sitrusjuo|kivennäisve|lähdeve|vichy|hyvinvointi(ve|juo)|glögi|juomasekoit|juomatiivist|cola|appelsiinijuom|urheilujuo|alkoholit/,
  ],
  [
    "Kahvit, teet ja mehut",
    /kahvi(?!maito|mai[dt]|kerma)|espresso|kaakao|mehu|marjakeit|pussitee|irtotee|jäätee|teejuoma|^tee$|smoothie|suodatinpap|terveysvaikutteiset juo/,
  ],
  [
    "Kuivatuotteet ja leivonta",
    /suurimo|kuorrutteet|kuituvalmiste|leivontaan|jauho|leivinjauhe|murot|hiutale(?!et$)|^(?!peruna).*hiutaleet|sokeri|makeutusaine|leseet|mysli|granola|siirappi|siirapit|hunaja$|hunajat|maltaat|rouheet|alkiot|tärkkely|säilöntäaine/,
  ],
  [
    "Öljyt, maustaminen ja kastikkeet",
    /öljy|maust(e(?!tut|ttu)|ami)|suola(t|$|myl)|pippur|majoneesi|sinap|ketsup|(?<!pasta|jogurtti|jälkiruoka)kastik(e|k)(?!.*humm)|liemi|liemet|etikka|etikat|kurkuma|curry|muskoti|pesto|kuivatut kasvik/,
  ],
  [
    "Valmisruoka",
    /valmisruo|piirakat ja pasteijat|ateriaratk|keitto|keitot|pata-aine|ateria-aine|hampuril|panini|pastakastik|tuorepasta|puurot ja vell|hummu|ohukai|pyöryk|lisäkesalaa|mikroater|pastat ja las|salaattiater|pizza|^pihvit|kiisseli|laatikot|kiusauk|lasagneaine|valmiit ater/,
  ],
  [
    "Pastat, riisit ja nuudelit",
    /makaron|past(a|at)|riisi(?!kak)|nuudeli|perunamuusijau|lasagne|spaget|kvinoa|couscous/,
  ],
  [
    "Juustot, tofut ja kasvipohjaiset",
    /juusto|mozzarella|tofu|halloumi|cheddar|parmesan|feta|kasvipohjaiset (levit|palat|viipale)|muut kasvipohjaiset$|lahjapakkaukset/,
  ],
  [
    "Maito, munat ja rasvat",
    /jälkiruokakastik|paistorasva|kasvipohjaiset ruoanvalmistus|maito|maidot|kerma|jogurt|jugurt|rahka|piim|viili|smetana|vanuk|kasvijuoma|(kaura|soija|manteli)juoma|munat|kananmun|^voi| voi |margariini|hiiva|rasva(levit|seok)|välipalat ja jälkiruo/,
  ],
  ["Kala ja merenelävät", /kala|lohi|silli|silak|mäti|ravut|katkarap|äyriäis/],
  [
    "Liha ja kasviproteiinit",
    /liha|(?<!pork)kana(n| |$)|kananu|broiler|kalkkuna|leikke|kinkku|makkar|nakki|nakit|possu|porsaan|naudan|meetvurs|salami|pekoni|karjalanpaist|elimet|kasviproteii|kasvipohjaiset|maksatuot/,
  ],
  [
    "Leivät ja leivonnaiset",
    /leiv|leipä|riisikak|sesonkituot|kotona paist|donits|leipur|munkit|rieska|sämpyl|pulla|kak[ku]|korpu|konditor|rinkeli|muffin|halvat|välipalatuot|tortut|piirak|paton|pitko|wiener|kotipaisto|krutong/,
  ],
  [
    "Hedelmät ja vihannekset",
    /hedelm|vihanne|juure|marja|tomaatt|kurk[kut]|avokado|porkkana|sipuli|salaat|omena|banaan|kiivi|paprika|chili|sien[iet]|peruna|rypäle|klementiini|kaali|kasvik|melon|pääryn|selleri|luumu|yrtit|mandariini|punajuuri|punajuuret|kurpitsa|lantut|palsternak|siemenet|limet|appelsiini|greip|sitruuna|idut|ananak|ananas|pähkinät|sekoitukset/,
  ],
];
export const departments = rules
  .map(([name]) => name)
  .sort((a, b) => a.localeCompare(b, "fi"));
const named = new Map(departments.map((d) => [d.toLowerCase(), d]));
function match(value) {
  if (!value) return;
  const text = value.trim().toLowerCase();
  return (
    named.get(text) || rules.find(([, pattern]) => pattern.test(text))?.[0]
  );
}
const labels = new Map();
export function aisle(p) {
  if (!p) return "Tarkistettavat";
  const category = p.category?.trim().split(/\s*[>/]\s*/, 1)[0];
  if (category) {
    const group = labels.has(category) ? labels.get(category) : match(category);
    if (labels.size < 4096) labels.set(category, group);
    if (group) return group;
  }
  const name = p.name?.toLowerCase() || "";
  if (/lohifilee|kirjolohifilee/.test(name)) return "Kala ja merenelävät";
  if (/kanan filee|broilerin filee/.test(name))
    return "Liha ja kasviproteiinit";
  return match(p.name) || "Muut";
}
