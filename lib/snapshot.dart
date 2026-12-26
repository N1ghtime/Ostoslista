part of 'catalogue.dart';

typedef Data = Map<String, dynamic>;
const maxFile = 2048 * 1024 * 1024;
const nutrients = ['kcal','kJ','protein','carbohydrate','sugars','fat','saturates','fibre','salt'];
const claims = {'G':'Gluteeniton','L':'Laktoositon','M':'Maidoton','V':'Vegaaninen'};

void _require(bool ok, [String field = 'tiedosto']) {
  if (!ok) throw FormatException('Tarkista $field.');
}

bool _positive(dynamic n) => n is num && n.isFinite && n > 0 && n <= 100000000;
bool _label(dynamic s) => s is String && s.trim().isNotEmpty && s.length <= 512 &&
    !RegExp(r'[\x00-\x1f]').hasMatch(s);

int _time(dynamic s) {
  _require(_label(s) && RegExp(r'^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?Z$').hasMatch(s), 'UTC-aika');
  final d = DateTime.parse(s);
  _require(d.toIso8601String().substring(0,19) == s.substring(0,19), 'aika');
  return d.millisecondsSinceEpoch;
}

void _fields(Data data, Set<String> keys) {
  _require(data.keys.every(keys.contains), 'kentät');
}

String originType(Data data) {
  final list = data['origins'] as List? ?? [];
  if (data['variable'] == true || list.length > 1) return 'mixed';
  if (list.isEmpty) return 'unknown';
  return list.single == 'FI' ? 'fi' : 'foreign';
}

void _metadata(Data m) {
  _fields(m, {'origins','variable','manufactured','ingredientOrigins','organic','claims',
    'declarationSource','net','measure','nutrition','food'});
  for (final k in ['origins','manufactured','ingredientOrigins','claims']) {
    final values = m[k];
    if (values == null && !m.containsKey(k)) continue;
    _require(values is List && values.length <= 64 && values.toSet().length == values.length &&
        values.every((v) => v is String && (k == 'claims' ? claims.containsKey(v) :
            countries.containsKey(v))), k);
  }
  for (final k in ['organic','variable','food']) {
    if (m.containsKey(k)) _require(m[k] is bool, k);
  }
  if (m.containsKey('declarationSource') || m.containsKey('claims') || m.containsKey('organic')) {
    _require(_label(m['declarationSource']), 'ilmoituksen lähde');
  }
  if (m.containsKey('net') || m.containsKey('measure')) {
    _require(_positive(m['net']) && m['net']>=0.001 && ['g','ml'].contains(m['measure']), 'nettomäärä');
  }
  if (m.containsKey('nutrition')) {
    final Data n = m['nutrition'];
    _fields(n, {'basis','state',...nutrients});
    _require(m['food'] != false && ['g','ml'].contains(n['basis']) &&
        ['asSold','prepared'].contains(n['state']), 'ravintoarvot');
    for (final k in nutrients.where(n.containsKey)) {
      final v = n[k];
      _require(v is num && v.isFinite && v >= 0 && v <= (k.startsWith('k') ? 10000 : 100), k);
    }
  }
}

void _price(Data p) {
  _fields(p, {'store','currency','cents','basis','unitCents','observed','from','until','terms','available'});
  _require(_label(p['store']) && p['currency'] == 'EUR' && p['cents'] is int &&
      _positive(p['cents']), 'hinta');
  if (p.containsKey('available')) _require(p['available'] is bool);
  _time(p['observed']);
  if (p.containsKey('unitCents') || p.containsKey('basis')) {
    _require(p['unitCents'] is int && _positive(p['unitCents']) &&
        ['kg','l','kpl'].contains(p['basis']), 'vertailuhinta');
  }
  if (p.containsKey('from') || p.containsKey('until') || p.containsKey('terms')) {
    _require(_time(p['from']) < _time(p['until']) && _label(p['terms']), 'tarjous');
  }
}

class _Checksum implements Sink<Digest> {
  late Digest value;
  late final bytes = sha256.startChunkedConversion(this);
  void line(String s) => bytes.add(utf8.encode('$s\n'));
  String finish() {
    bytes.close();
    return value.toString();
  }
  @override
  void add(Digest data) => value = data;
  @override
  void close() {}
}

const _prefix = '{"version":2,';
const _suffix = ',"products":[';

Data _manifest(String line) {
  _require(line.startsWith(_prefix) && line.endsWith(_suffix));
  final Data h = jsonDecode('${line.substring(0,line.length-_suffix.length)}}');
  _fields(h, {'version','snapshot','source','scope','date','count','base','mode'});
  _require(h['version'] == 2 && h['count'] is int && h['count'] > 0 && h['count'] <= 1000000);
  for (final k in ['snapshot','source','scope']) {
    _require(_label(h[k]), k);
  }
  _time(h['date']);
  _require((h['mode'] == 'full' && !h.containsKey('base')) ||
      (h['mode'] == 'delta' && _label(h['base']) && h['base'] != h['snapshot']), 'versio');
  return h;
}

// Bound memory even for a malformed file without line breaks.
Stream<String> _lines(File file) async* {
  final b = BytesBuilder(copy: false);
  var total = 0;
  await for (final block in file.openRead()) {
    total += block.length;
    _require(total <= maxFile, 'tiedoston koko');
    var start = 0;
    while (start < block.length) {
      final nl = block.indexOf(10, start);
      b.add(block.sublist(start, nl < 0 ? block.length : nl));
      _require(b.length <= 512 * 1024, 'rivin pituus');
      if (nl < 0) break;
      yield utf8.decode(b.takeBytes()).replaceFirst(RegExp(r'\r$'), '');
      start = nl + 1;
    }
  }
  if (b.isNotEmpty) yield utf8.decode(b.takeBytes());
}

Future<Data?> inspectFile(File file) async {
  _require(await file.length() <= maxFile, 'tiedoston koko (2 GiB)');
  final prefix = await file.openRead(0, _prefix.length).expand((e) => e).toList();
  if (ascii.decode(prefix,allowInvalid:true) == _prefix) return _manifest(await _lines(file).first);
  _require(await file.length() <= 32*1024*1024, 'v1-tiedoston koko (32 MiB)');
  return null;
}

extension Snapshots on Catalogue {
  void _upgrade() {
    _db.execute('''
      CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS changes(id TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS pictures(hash TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS details(id TEXT PRIMARY KEY, data TEXT NOT NULL,
        origin TEXT, organic INTEGER, claims TEXT, picture TEXT);
      CREATE TABLE IF NOT EXISTS prices(id TEXT, store TEXT, observed INTEGER,
        starts INTEGER, ends INTEGER, available INTEGER, data TEXT, PRIMARY KEY(id,store));
      CREATE INDEX IF NOT EXISTS by_store ON prices(store,starts,ends);
      CREATE TABLE IF NOT EXISTS terms(id TEXT PRIMARY KEY, title TEXT, words TEXT);
    ''');
    const title = "lower(replace(replace(replace(new.name,'Ä','ä'),'Ö','ö'),'Å','å'))";
    for (final event in ['INSERT','UPDATE']) {
      _db.execute('''CREATE TRIGGER IF NOT EXISTS terms_$event AFTER $event ON products BEGIN
        INSERT OR REPLACE INTO terms VALUES(new.sok_id,$title,
          lower(replace(replace(replace(new.name||' '||new.pack||' '||coalesce(new.ean,'')||
            ' '||coalesce(new.brand,'')||' '||coalesce(new.category,'')||' '||new.sok_id,
            'Ä','ä'),'Ö','ö'),'Å','å')));
        END''');
    }
    if (marker('indexed') == null) {
      _db.execute('UPDATE products SET name=name');
      mark('indexed','1');
    }
  }

  String? marker(String key) =>
      _db.select('SELECT value FROM meta WHERE key=?',[key]).firstOrNull?['value'];
  void mark(String key,String value) =>
      _db.execute('INSERT OR REPLACE INTO meta VALUES(?,?)',[key,value]);
  Data? get manifest {
    final text = marker('header');
    return text == null ? null : jsonDecode(text);
  }
  Data info(String id) {
    final row = _db.select('SELECT data FROM details WHERE id=?',[id]).firstOrNull;
    return row == null ? {} : jsonDecode(row['data']);
  }
  List<String> get stores => _db.select('SELECT DISTINCT store FROM prices ORDER BY store')
      .map((r) => r['store'] as String).toList();
  Data? price(String id, String? store) {
    if (store == null) return null;
    final row = _db.select('SELECT data FROM prices WHERE id=? AND store=?',[id,store]).firstOrNull;
    return row == null ? null : jsonDecode(row['data']);
  }

  Future<void> importFile(File file) async {
    final head = await inspectFile(file);
    if (head == null) {
      apply(ImportBatch.parse(await file.readAsString()));
      return;
    }
    final delta = head['mode'] == 'delta';
    final checksum = _Checksum();
    var n = 0;
    var finished = false;
    var started = false;
    _db.execute('BEGIN IMMEDIATE');
    try {
      final old = manifest;
      if (delta) {
        _require(old != null && head['base'] == old['snapshot'] &&
            head['source'] == old['source'] && head['scope'] == old['scope'] &&
            _time(head['date']) >= _time(old['date']), 'päivityksen pohjaversio');
      }
      _db.execute('DELETE FROM changes');
      _db.execute('CREATE TEMP TABLE incoming(hash TEXT PRIMARY KEY)');
      await for (final line in _lines(file)) {
        _require(!finished);
        if (!started) {
          _require(jsonEncode(_manifest(line)) == jsonEncode(head));
          started = true;
        } else if (line.startsWith('],"sha256":')) {
          _require(line == '],"sha256":"${checksum.finish()}"}' && n == head['count'], 'tarkistussumma tai tuotemäärä');
          finished = true;
          continue;
        } else {
          _require(n < head['count'] && (n == 0 ? line.startsWith('{') : line.startsWith(',{')));
          final Data row = jsonDecode(n == 0 ? line : line.substring(1));
          _upsert(row,delta);
          n++;
        }
        checksum.line(line);
      }
      _require(finished);
      if (!delta) {
        _db.execute('''DELETE FROM products
          WHERE sok_id NOT IN (SELECT id FROM changes)''');
        _db.execute('DELETE FROM details WHERE id NOT IN (SELECT id FROM changes)');
        _db.execute('DELETE FROM prices WHERE id NOT IN (SELECT id FROM changes)');
      }
      _db.execute('DROP TABLE incoming');
      _db.execute('DELETE FROM pictures WHERE hash NOT IN (SELECT picture FROM details WHERE picture IS NOT NULL)');
      mark('replaced','1');
      mark('header', jsonEncode(head));
      _db.execute('COMMIT');
    } catch (_) {
      _db.execute('ROLLBACK');
      rethrow;
    }
  }

  void _upsert(Data row, bool delta) {
    final Data m = row.remove('details') ?? <String,dynamic>{};
    _metadata(m);
    final List offers = row.remove('prices') ?? [];
    final String? digest = row.remove('picture');
    final String? ref = row['imageRef'];
    final r = ImportBatch.parse(jsonEncode({'version':1,'products':[row]}))._rows.single;
    final String id = r['sokId'];
    _require(_db.select('SELECT 1 FROM changes WHERE id=?',[id]).isEmpty,'sokId');
    _db.execute('INSERT INTO changes VALUES(?)',[id]);

    if (digest != null) {
      if (ref != null) {
        _require(RegExp(r'^data:image/(png|jpeg|webp);base64,').hasMatch(ref) &&
            base64Decode(ref.split(',').last).isNotEmpty &&
            sha256.convert(utf8.encode(ref)).toString() == digest, 'kuva');
        _db.execute('INSERT OR IGNORE INTO pictures VALUES(?,?)',[digest,ref]);
        _db.execute('INSERT OR IGNORE INTO incoming VALUES(?)',[digest]);
      }
      _require(_db.select('SELECT 1 FROM incoming WHERE hash=?',[digest]).isNotEmpty,'kuvaviite');
    } else {
      _require(ref == null, 'kuvaviite');
    }
    _db.execute('''INSERT OR REPLACE INTO products
      (sok_id,name,pack,ean,brand,category,image_ref,unit,active,updated)
      VALUES(?,?,?,?,?,?,NULL,?,?,CURRENT_TIMESTAMP)''',
        [id,r['name'],r['pack'],r['ean'],r['brand'],r['category'],r['unit'] ?? 'KPL',r['active']==false?0:1]);
    _db.execute('INSERT OR REPLACE INTO details VALUES(?,?,?,?,?,?)',
      [id,jsonEncode(m),originType(m),m['organic']==true?1:0,(m['claims'] as List? ?? []).join(),digest]);

    final seen = <String>{};
    final prior = {for(final v in _db.select('SELECT store,observed FROM prices WHERE id=?',[id]))
      v['store']: v['observed'] as int};
    if (!delta) _db.execute('DELETE FROM prices WHERE id=?',[id]);
    for (final Data offer in offers) {
      _price(offer);
      final String store = offer['store'];
      final observed = _time(offer['observed']);
      _require(seen.add(store) && observed >= (prior[store] ?? 0),'hintatiedon aika tai myymälä');
      _db.execute('INSERT OR REPLACE INTO prices VALUES(?,?,?,?,?,?,?)',
        [id,store,observed,offer['from']==null?null:_time(offer['from']),
          offer['until']==null?null:_time(offer['until']),offer['available']==false?0:1,jsonEncode(offer)]);
    }
  }

  Future<void> exportFile(File file, {bool delta=false}) async {
    await file.create(exclusive:true);
    try {
      await file.openWrite().addStreamAndClose(_export(delta));
    } catch (_) {
      await file.delete();
      rethrow;
    }
  }

  Stream<List<int>> _export(bool delta) async* {
    _db.execute('BEGIN');
    try {
      final h = manifest;
      _require(!delta || h?['mode']=='delta','päivitys');
      final now = DateTime.now().toUtc().toIso8601String();
      final filter = delta ? 'WHERE sok_id IN (SELECT id FROM changes)' : '';
      final count = _db.select('SELECT count(*) AS n FROM products $filter').single['n'];
      final header = {
        'version':2, 'mode':delta?'delta':'full', 'snapshot':h?['snapshot'] ?? now,
        'date':h?['date'] ?? now, 'source':h?['source'] ?? 'Local', 'scope':h?['scope'] ?? 'Local',
        if (delta) 'base':h!['base'], 'count':count,
      };
      final raw = jsonEncode(header);
      final line = raw.substring(0,raw.length-1)+_suffix;
      final checksum = _Checksum()..line(line);
      yield utf8.encode('$line\n');
      var written = line.length+1;
      var n = 0;
      _db.execute('CREATE TEMP TABLE sent(hash TEXT PRIMARY KEY)');
      final stmt = _db.prepare('''SELECT p.*,d.data,d.picture,coalesce(i.data,p.image_ref) AS image
        FROM products p LEFT JOIN details d ON d.id=p.sok_id
        LEFT JOIN pictures i ON d.picture=i.hash $filter ORDER BY p.sok_id''');
      try {
        final cursor = stmt.selectCursor();
        while(cursor.moveNext()) {
          final row = cursor.current;
          final id = row['sok_id'];
          final String? ref = row['image'];
          String? hash;
          var first = false;
          if (ref != null && RegExp(r'^data:image/(png|jpeg|webp);base64,').hasMatch(ref)) {
            hash = row['picture'] ?? sha256.convert(utf8.encode(ref)).toString();
            first = _db.select('SELECT 1 FROM sent WHERE hash=?',[hash]).isEmpty;
            if (first) _db.execute('INSERT INTO sent VALUES(?)',[hash]);
          }
          final item = {
            'sokId':id,'name':row['name'],'pack':row['pack'],'unit':row['unit'],'active':row['active']==1,
            for(final k in ['ean','brand','category']) if(row[k]!=null) k:row[k],
            'picture':?hash,
            if(first) 'imageRef':ref,
            if(row['data']!=null) 'details':jsonDecode(row['data']),
            'prices':[for(final p in _db.select('SELECT data FROM prices WHERE id=? ORDER BY store',[id]))
              jsonDecode(p['data'])],
          };
          final record = (n++ == 0 ? '' : ',')+jsonEncode(item);
          final block = utf8.encode('$record\n');
          written += block.length;
          _require(block.length <= 512*1024 && written+96 <= maxFile, 'vientitiedoston koko');
          checksum.bytes.add(block);
          yield block;
        }
      } finally {
        stmt.close();
      }
      _db.execute('DROP TABLE sent');
      yield utf8.encode('],"sha256":"${checksum.finish()}"}\n');
    } finally {
      _db.execute('ROLLBACK');
    }
  }
}

extension on IOSink {
  Future<void> addStreamAndClose(Stream<List<int>> blocks) async {
    try {
      await addStream(blocks);
      await flush();
    } finally {
      await close();
    }
  }
}
