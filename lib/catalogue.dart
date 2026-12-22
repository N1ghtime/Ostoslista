import 'dart:convert';
import 'dart:typed_data';
import 'package:sqlite3/sqlite3.dart';

typedef Product = ({String name,String pack,String id});
const products=<Product>[
(name:'Kevytmaito',pack:'Xtra UHT · 1 l',id:'110880850'),
(name:'Banaani',pack:'Coop · kappaleittain',id:'110854467'),
(name:'Jauheliha',pack:'Kotimaista nauta 17 % · 400 g',id:'100717437'),
(name:'Tomaattimurska',pack:'Coop Polpa fine · 400 g',id:'111210842'),
(name:'Makaroni',pack:'Myllyn Paras · 400 g',id:'100000646'),
];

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

class Catalogue {
  final Database _db;
  Catalogue(String path) : _db = sqlite3.open(path) {
    _db.execute('''CREATE TABLE IF NOT EXISTS products(
      sok_id TEXT PRIMARY KEY, name TEXT NOT NULL, pack TEXT NOT NULL,
      ean TEXT, brand TEXT, category TEXT, image_ref TEXT, unit TEXT NOT NULL,
      active INTEGER NOT NULL, updated TEXT NOT NULL)''');
    _db.execute('CREATE INDEX IF NOT EXISTS by_name ON products(active,name,sok_id)');
    _db.execute('CREATE INDEX IF NOT EXISTS by_ean ON products(ean)');
    for (final p in products) {
      _db.execute('''INSERT OR IGNORE INTO products(sok_id,name,pack,unit,active,updated)
        VALUES(?,?,?,'KPL',1,CURRENT_TIMESTAMP)''', [p.id,p.name,p.pack]);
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
    final row = _db.select('SELECT image_ref FROM products WHERE sok_id=?', [id]).firstOrNull;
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

  List<Product> search(String query, int offset, int limit, {String? preferredId}) {
    final term = query.toLowerCase().trim();
    if (term.isEmpty) return page(offset, limit);
    final words = term.split(RegExp(r'\s+')).toSet().toList();
    // SQLite's built-in lower() only folds ASCII.
    const name = "lower(replace(replace(replace(name,'Ä','ä'),'Ö','ö'),'Å','å'))";
    final filter = List.filled(words.length, 'instr(haystack, ?) > 0').join(' AND ');
    return _db.select('''
      SELECT sok_id,name,pack FROM (
        SELECT sok_id,name,pack,$name AS title,
          lower(replace(replace(replace(
            name || ' ' || pack || ' ' || coalesce(brand,'') || ' ' ||
            coalesce(category,'') || ' ' || coalesce(ean,'') || ' ' || sok_id,
            'Ä','ä'),'Ö','ö'),'Å','å')) AS haystack
        FROM products WHERE active=1 AND unit='KPL'
      ) WHERE sok_id=? OR ($filter)
      ORDER BY sok_id=? DESC, title=? DESC, instr(title,?)=1 DESC, title,sok_id LIMIT ? OFFSET ?
    ''', [preferredId,...words,preferredId,term,term,limit,offset]).map(_product).toList();
  }

  int existing(ImportBatch batch) {
    final ids = _db.select('SELECT sok_id FROM products').map((r) => r['sok_id']).toSet();
    return batch._rows.where((r) => ids.contains(r['sokId'])).length;
  }

  void apply(ImportBatch batch) {
    _db.execute('BEGIN IMMEDIATE');
    try {
      final insert = _db.prepare('''INSERT OR REPLACE INTO products
        (sok_id,name,pack,ean,brand,category,image_ref,unit,active,updated)
        VALUES(?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP)''');
      try {
        for (final r in batch._rows) {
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
