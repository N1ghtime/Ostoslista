import 'dart:convert';
import 'dart:io';
import 'package:crypto/crypto.dart';
import 'dart:typed_data';
import 'package:sqlite3/sqlite3.dart';

part 'snapshot.dart';
part 'countries.dart';

typedef Product = ({String name,String pack,String id});
const products=<Product>[
(name:'Kevytmaito',pack:'Xtra UHT · 1 l',id:'110880850'),
(name:'Banaani',pack:'Coop · kappaleittain',id:'110854467'),
(name:'Jauheliha',pack:'Kotimaista nauta 17 % · 400 g',id:'100717437'),
(name:'Tomaattimurska',pack:'Coop Polpa fine · 400 g',id:'111210842'),
(name:'Makaroni',pack:'Myllyn Paras · 400 g',id:'100000646'),
];

// Additional offline defaults. Keep the five-item demo independent.
const additionalProducts = [
  (id: '100000779', name: 'Chiquita banaani', pack: 'kappaleittain', ean: '2000503600002'),
  (id: '100011021', name: 'Coop tumma siemenetön viinirypäle', pack: '500 g', ean: '6414894500401'),
  (id: '100010202', name: 'Kotimaista jääsalaatti', pack: '100 g · Suomi', ean: '6414894500135'),
  (id: '100000952', name: 'Kotimaista kurkku', pack: 'kappaleittain', ean: '2000604700007'),
  (id: '100000158', name: 'Paprika punainen', pack: 'kappaleittain', ean: '2000631800008'),
  (id: '100000917', name: 'Tomaatti Suomi', pack: 'kappaleittain', ean: '2000614400003'),
  (id: '100007255', name: 'Xtra mozzarellajuusto', pack: '210/125 g · 17 %', ean: '7340011404811'),
  (id: '110916724', name: 'Coop leivinarkki', pack: '24 kpl', ean: '7340191163492'),
  (id: '110595183', name: 'LOTUS Emilia talouspaperi', pack: 'valkoinen 1/2 arkki · 4 rll', ean: '7310361137622'),
  (id: '100004124', name: 'LOTUS Soft Embo WC-paperi', pack: '16 rll', ean: '6413200330404'),
  (id: '110955368', name: 'LIBERO Up&Go housuvaippa', pack: 'koko 6 · 50 kpl · 12–17 kg', ean: '7322542422564'),
  (id: '102001795', name: 'Muuti luomu puolukka-mustikka-ruispuuro', pack: '110 g · 8 kk', ean: '4740073075357'),
  (id: '110513912', name: 'Rainbow maissinaksut luomu', pack: '30 g · 7 kk', ean: '7340191133853'),
  (id: '111139803', name: 'Semper Lasagne lastenateria', pack: '120 g · 6 kk', ean: '7310100974693'),
  (id: '110204626', name: 'Pågen Hönö Saaristolaisrieska', pack: '630 g', ean: '7311070014631'),
  (id: '100578948', name: 'Kotimaista kanan fileesuikale hunaja', pack: '800 g', ean: '6414891801204'),
  (id: '110130440', name: 'Snellman Kunnon naudan jauheliha', pack: '10 % · 700 g', ean: '6409620012372'),
  (id: '100014674', name: 'Keiju laktoositon kasvirasvalevite', pack: '70 % · 600 g', ean: '6438207011620'),
  (id: '100812882', name: 'Kotimaista rasvaton maito', pack: '1 l', ean: '6415712506032'),
  (id: '100019272', name: 'Oatly iKaffe kaurajuoma', pack: '1 l', ean: '7394376616037'),
  (id: '100805721', name: 'Valio pehmeä maitorahka maustamaton', pack: '250 g', ean: '6408430042081'),
  (id: '110565975', name: 'Coop Omena Royal Gala', pack: 'kappaleittain', ean: '2003505600001'),
  (id: '100000180', name: 'Coop klementiini', pack: 'kappaleittain', ean: '2000507500001'),
  (id: '100019973', name: 'Coop valkosipuli yksikyntinen', pack: '100 g', ean: '6414893387997'),
  (id: '100010168', name: 'Kotimaista punasipuli', pack: '500 g', ean: '6414894500104'),
  (id: '111188626', name: 'Coop Ruodoton lohifilee pakaste ASC', pack: 'n. 1 kg', ean: '2396012200001'),
  (id: '110955393', name: 'LIBERO Comfort teippivaippa koko 6', pack: '64 kpl · 13–20 kg', ean: '7310361148819'),
  (id: '110955386', name: 'LIBERO Comfort teippivaippa koko 7', pack: '28 kpl · 16–26 kg', ean: '7322542276839'),
  (id: '100035072', name: 'PILTTI Pohjoisen maut perunamuusia, lihapullia ja puolukkaa', pack: 'lastenateria · 190 g · 8 kk', ean: '7613036575270'),
  (id: '102014946', name: 'Arla Aamu+ AB laktoositon vadelma jogurtti', pack: '1 kg', ean: '6413300024807'),
  (id: '100036478', name: 'Kotimaista kaurajuoma UHT', pack: '1 l', ean: '6414891802126'),
  (id: '100865596', name: 'Kotimaista rasvaton piimä', pack: '1 l', ean: '6414893386204'),
  (id: '100001743', name: 'Pakkasmarja 100 % suomalainen mustikka', pack: '1 kg', ean: '6411810002100'),
  (id: '100011166', name: 'Xtra mansikkavalmiste', pack: '800 g', ean: '7340011423201'),
  (id: '111291704', name: 'Coop mansikkahillo', pack: '400 g', ean: '7340191188846'),
  (id: '110817820', name: 'Coop mansikkahillo pullossa', pack: '400 g', ean: '7340191154414'),
  (id: '100005513', name: 'Dronningholm Mansikka marjavalmiste', pack: '1 kg', ean: '6412000016907'),
  (id: '110857643', name: 'Coop viikuna-omenahillo', pack: '85 g', ean: '7340191161603'),
];

final defaultProductCount = products.length + additionalProducts.length;

class ImportBatch {
  final List<Map<String, dynamic>> _rows;
  int get length => _rows.length;
  ImportBatch._(this._rows);

  factory ImportBatch.parse(String text) {
    final data = jsonDecode(text);
    if (data is! Map || data['version'] != 1 || data['products'] is! List) {
      throw const FormatException('Odottamaton tiedostomuoto tai versio.');
    }
    final rows = data['products'] as List;
    if (rows.isEmpty || rows.length > 100000) {
      throw const FormatException('Sallittu määrä on 1–100 000 tuotetta.');
    }
    final ids = <String>{};
    final valid = <Map<String, dynamic>>[];
    for (final row in rows) {
      final index = valid.length + 1;
      Never fail(String field) => throw FormatException('Tuote $index – tarkista $field.');
      if (row is! Map<String, dynamic>) fail('tietue');
      const fields = {'sokId','name','pack','ean','brand','category','imageRef','unit','active'};
      for (final key in row.keys) {
        if (!fields.contains(key)) fail(key);
        if (key == 'active') {
          if (row[key] is! bool) fail(key);
        } else {
          final value = row[key];
          if (value is! String || value.trim().isEmpty || value.length > (key == 'imageRef' ? 131072 : 512) ||
              RegExp(r'[\x00-\x1f]').hasMatch(value)) {
            fail(key);
          }
          row[key] = value.trim();
        }
      }
      for (final key in ['sokId','name','pack']) {
        if (!row.containsKey(key)) fail(key);
      }
      final String id = row['sokId'];
      if (!RegExp(r'^[0-9]{1,18}$').hasMatch(id) || !ids.add(id)) fail('sokId');
      if (row.containsKey('ean') &&
          !RegExp(r'^(?:[0-9]{8}|[0-9]{12,14})$').hasMatch(row['ean'])) {
        fail('ean');
      }
      if (!const ['KPL','KG','KGM'].contains(row['unit'] ?? 'KPL')) fail('unit');
      valid.add(row);
    }
    return ImportBatch._(valid);
  }
}

const saleWindow = Duration(hours:48);

bool currentSale(Data? p, DateTime now) {
  if (p == null || p['from']==null || p['available']==false) return false;
  final t = now.millisecondsSinceEpoch;
  final age = t - _time(p['observed']);
  return age >= 0 && age <= saleWindow.inMilliseconds &&
      _time(p['from']) <= t && t < _time(p['until']);
}

class Filters {
  String? origin;
  bool organic = false;
  bool sale = false;
  final requiredClaims = <String>{};
  bool get active => origin != null || organic || sale || requiredClaims.isNotEmpty;
  void clear() {
    origin = null;
    organic = false;
    sale = false;
    requiredClaims.clear();
  }
}

class Catalogue {
  String? store;
  void Function(String)? onStore;
  void selectStore(String? value) {
    store = value;
    onStore?.call(value ?? '');
  }
  final Database _db;
  final String path;
  Catalogue(this.path) : _db = sqlite3.open(path) {
    _db.execute('''CREATE TABLE IF NOT EXISTS products(
      sok_id TEXT PRIMARY KEY, name TEXT NOT NULL, pack TEXT NOT NULL,
      ean TEXT, brand TEXT, category TEXT, image_ref TEXT, unit TEXT NOT NULL,
      active INTEGER NOT NULL, updated TEXT NOT NULL)''');
    _db.execute('CREATE INDEX IF NOT EXISTS by_name ON products(active,name,sok_id)');
    _db.execute('CREATE INDEX IF NOT EXISTS by_ean ON products(ean)');
    _upgrade();
    if (marker('replaced') != null) return;
    final seed = _db.prepare('''INSERT OR IGNORE INTO products(sok_id,name,pack,ean,unit,active,updated)
      VALUES(?,?,?,?,'KPL',1,CURRENT_TIMESTAMP)''');
    try {
      _db.execute('BEGIN');
      for (final p in products) {
        seed.execute([p.id,p.name,p.pack,null]);
      }
      for (final p in additionalProducts) {
        seed.execute([p.id,p.name,p.pack,p.ean]);
      }
      _db.execute('COMMIT');
    } catch (_) {
      _db.execute('ROLLBACK');
      rethrow;
    } finally {
      seed.close();
    }
  }

  int get count => _db.select('SELECT count(*) AS n FROM products WHERE active=1').single['n'];
  Product _product(Row row) => (id: row['sok_id'] as String,
      name: row['name'] as String, pack: row['pack'] as String);

  Product? resolve(String? id) {
    if (id == null) return null;
    final row = _db.select(
        "SELECT sok_id,name,pack FROM products WHERE sok_id=? AND active=1 AND unit='KPL'", [id]).firstOrNull;
    return row == null ? null : _product(row);
  }

  List<Product> page(int offset, int limit) => _db.select(
      "SELECT sok_id,name,pack FROM products WHERE active=1 AND unit='KPL' ORDER BY name,sok_id LIMIT ? OFFSET ?",
      [limit,offset]).map(_product).toList();

  Uint8List? thumbnail(String id) {
    final row = _db.select('SELECT coalesce(i.data,p.image_ref) AS image_ref FROM products p LEFT JOIN details d ON p.sok_id=d.id LEFT JOIN pictures i ON d.picture=i.hash WHERE p.sok_id=?', [id]).firstOrNull;
    final ref = row?['image_ref'] as String?;
    if (ref == null || !RegExp(r'^data:image/(png|jpeg|webp);base64,').hasMatch(ref)) {
      return null;
    }
    try {
      return base64Decode(ref.substring(ref.indexOf(',') + 1));
    } on FormatException {
      return null;
    }
  }

  final filters = Filters();

  List<Product> search(String query, int offset, int limit, {String? preferredId, DateTime? now}) {
    final term = query.toLowerCase().trim();
    if (term.isEmpty && !filters.active && preferredId == null) return page(offset,limit);
    final words = term.isEmpty ? <String>[] : term.split(RegExp(r'\s+')).toSet().toList();
    final where = ["p.active=1","p.unit='KPL'"];
    final args = <Object?>[];
    if (words.isNotEmpty) {
      final match = List.filled(words.length,'instr(t.words,?)>0').join(' AND ');
      where.add('(p.sok_id=? OR ($match))');
      args.addAll([preferredId,...words]);
    }
    if (filters.origin != null) {
      where.add("coalesce(d.origin,'unknown')=?");
      args.add(filters.origin);
    }
    if (filters.organic) where.add('d.organic=1');
    for (final c in filters.requiredClaims) {
      where.add('instr(d.claims,?)>0');
      args.add(c);
    }
    if (filters.sale) {
      if (store == null) return [];
      final t = (now ?? DateTime.now()).millisecondsSinceEpoch;
      where.add('''EXISTS (SELECT 1 FROM prices s WHERE s.id=p.sok_id AND s.store=?
          AND s.available=1 AND s.starts<=? AND s.ends>? AND s.observed BETWEEN ? AND ?)''');
      args.addAll([store,t,t,t-saleWindow.inMilliseconds,t]);
    }
    return _db.select('''
      SELECT p.sok_id,p.name,p.pack FROM terms t JOIN products p ON p.sok_id=t.id
      LEFT JOIN details d ON d.id=p.sok_id
      WHERE ${where.join(' AND ')}
      ORDER BY p.sok_id=? DESC,t.title=? DESC,instr(t.title,?)=1 DESC,t.title,p.sok_id LIMIT ? OFFSET ?
    ''',[...args,preferredId,term,term,limit,offset]).map(_product).toList();
  }

  int existing(ImportBatch batch) {
    final ids = _db.select('SELECT sok_id FROM products').map((r) => r['sok_id']).toSet();
    return batch._rows.where((r) => ids.contains(r['sokId'])).length;
  }

  // The same versioned schema supports full exports and partial updates.
  String exportJson() {
    final rows = <Map<String, Object?>>[];
    var bytes = 0;
    for (final row in _db.select('SELECT * FROM products ORDER BY sok_id')) {
      final item = <String, Object?>{
        'sokId': row['sok_id'], 'name': row['name'], 'pack': row['pack'],
        'unit': row['unit'], 'active': row['active'] == 1,
        for (final key in ['ean', 'brand', 'category'])
          if (row[key] != null) key: row[key],
        if (row['image_ref'] != null) 'imageRef': row['image_ref'],
      };
      bytes += utf8.encode(jsonEncode(item)).length + 1;
      if (rows.length >= 100000 || bytes + 26 > 32 * 1024 * 1024) {
        throw const FormatException('Tuoteluettelo ylittää tuontirajan (32 Mt tai 100 000 tuotetta).');
      }
      rows.add(item);
    }
    return jsonEncode({'version': 1, 'products': rows});
  }

  void apply(ImportBatch batch) {
    _db.execute('BEGIN IMMEDIATE');
    try {
      _db.execute("DELETE FROM meta WHERE key='header'");
      final insert = _db.prepare('''INSERT OR REPLACE INTO products
        (sok_id,name,pack,ean,brand,category,image_ref,unit,active,updated)
        VALUES(?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)''');
      try {
        for (final r in batch._rows) {
          _db.execute('DELETE FROM prices WHERE id=?',[r['sokId']]);
          _db.execute('DELETE FROM details WHERE id=?',[r['sokId']]);
          insert.execute([r['sokId'],r['name'],r['pack'],r['ean'],r['brand'],
            r['category'],r['imageRef'],r['unit'] ?? 'KPL',r['active'] == false ? 0 : 1]);
        }
      } finally {
        insert.close();
      }
      _db.execute('COMMIT');
    } catch (_) {
      _db.execute('ROLLBACK');
      rethrow;
    }
  }

  void close() => _db.close();
}
