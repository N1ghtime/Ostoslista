import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;
import 'backup.dart';
import 'lists.dart';

typedef _Map = Map<String, dynamic>;

void _check(bool ok) {
  if (!ok) throw const FormatException('Virheellinen tai puutteellinen varmuuskopio.');
}

String _text(dynamic value) {
  _check(value is String && value.trim().isNotEmpty && value.length <= 4096);
  return value;
}

int _id(dynamic value) {
  _check(value is int && value > 0 && value <= 0x7fffffffffffffff);
  return value;
}

String _product(dynamic value) {
  _check(RegExp(r'^[0-9]{1,18}$').hasMatch(_text(value)));
  return value;
}

void _entries(dynamic rows,{bool recipe=false}) {
  _check(rows is List && rows.length <= 100000);
  for (final row in rows) {
    _text(row['name']);
    _check(_id(row['count']) <= 999);
    if (row['id'] != null) _product(row['id']);
    if (row['used'] != null || row['measure'] != null) {
      _check(recipe && row['id'] != null && _id(row['used']) <= 100000000 &&
        ['g','ml'].contains(row['measure']));
    }
  }
}

ShoppingGroup _group(dynamic row) {
  _text(row['icon']);
  _text(row['name']);
  _entries(row['parts'],recipe:true);
  if(row['servings']!=null) _check(_id(row['servings'])<=999);
  if (row['recipeV1'] != null) {
    final String snapshot = row['recipeV1'];
    _check(snapshot.length <= 1024 * 1024);
    final _Map recipe = jsonDecode(snapshot);
    _check(recipe['name'] == row['name'] && recipe['parts'] is List);
  }
  return ShoppingGroup.fromJson(row);
}

String _key(String term) => term.trim().toLowerCase().replaceAll(RegExp(r'\s+'), ' ');

class RestorePlan {
  RestorePlan._(this._scratch);
  final Directory _scratch;
  final templates = <int, ShoppingGroup>{};
  final lists = <int, _Map>{};
  final photos = <int, File>{};
  final preferences = <String,String>{};
  final spellings = <String,String>{};
  late final String packs;
  String? store;
  int? current;
  bool get history => current != null;

  Future<void> dispose() => _scratch.delete(recursive: true);

  static Future<RestorePlan> read(File file) async {
    final plan = RestorePlan._(await Directory.systemTemp.createTemp('ostos-restore-'));
    try {
      await plan._parse(file);
      return plan;
    } catch (e) {
      await plan.dispose();
      if (e is FileSystemException || e is FormatException) rethrow;
      throw const FormatException('Varmuuskopion lukeminen epäonnistui.');
    }
  }

  Future<void> _parse(File file) async {
    _check(await file.length() <= 512 * 1024 * 1024);
    var total = 0;
    var line = 0;
    final stream = file.openRead().transform(gzip.decoder).map((chunk) {
      total += chunk.length;
      _check(total <= 768 * 1024 * 1024);
      for (final byte in chunk) {
        line = byte == 10 ? 0 : line + 1;
        if (line > 48 * 1024 * 1024) throw const FormatException('Liian suuri tietue.');
      }
      return chunk;
    });
    _Map? header;
    final seen = <String>{};
    await for (final text in stream.transform(utf8.decoder).transform(const LineSplitter())) {
      final _Map row = jsonDecode(text);
      if (header == null) {
        _check(row['format'] == 'ostoslista' && row['version'] == 1 &&
            row['history'] is bool && row['photos'] is bool &&
            DateTime.tryParse(_text(row['createdUtc'])) != null);
        header = row;
        continue;
      }
      _check(!seen.contains('end'));
      final String type = row['type'];
      if (!const ['list','photo','template'].contains(type)) _check(seen.add(type));
      switch (type) {
        case 'settings':
          final _Map values = row['values'];
          store = values['store'];
          _check(store == null || store!.length <= 512);
          packs = values['packs'];
          _check(packs == '0' || packs == '1');
          if (header['history']) current = _id(values['current']);
        case 'preferences':
        case 'spellings':
          final _Map values = row['values'];
          final dest = type == 'preferences' ? preferences : spellings;
          for (final pair in values.entries) {
            final key = _key(_text(pair.key));
            _check(!dest.containsKey(key));
            dest[key] = type == 'preferences' ? _product(pair.value) : _text(pair.value);
          }
        case 'template':
          final id = _id(row['id']);
          _check(!templates.containsKey(id));
          templates[id] = _group(row['group']);
          _check(templates[id]!.batches == 1);
        case 'list':
          final id = _id(row['id']);
          _check(header['history'] && !lists.containsKey(id));
          _text(row['title']);
          _check(_id(row['updatedMicros']) <= 8640000000000000000);
          _entries(row['items']);
          for (final g in row['groups'] as List) {
            _group(g);
          }
          lists[id] = row;
        case 'photo':
          final id = _id(row['listId']);
          _check(header['photos'] && !photos.containsKey(id));
          final bytes = base64Decode(row['base64']);
          _check(bytes.isNotEmpty);
          final buffer = await ui.ImmutableBuffer.fromUint8List(bytes);
          try {
            final image = await ui.ImageDescriptor.encoded(buffer);
            final pixels = image.width * image.height;
            image.dispose();
            _check(pixels > 0 && pixels <= 64000000);
          } finally {
            buffer.dispose();
          }
          photos[id] = await File('${_scratch.path}/$id.bin').writeAsBytes(bytes);
        case 'end':
          break;
        default:
          throw const FormatException('Tuntematon tietue.');
      }
    }
    _check(header != null && seen.containsAll(['settings','preferences','spellings','end']));
    final _Map counts = header!['counts'];
    _check(counts['templates'] == templates.length && counts['preferences'] == preferences.length &&
        counts['spellings'] == spellings.length && counts['photos'] == photos.length &&
        counts['lists'] == lists.length);
    if (history) _check(lists.containsKey(current) && photos.keys.every(lists.containsKey));
  }


  List<String> conflicts(Lists target) {
    final local = target.preferences;
    final corrections = target.spellings;
    final groups = target.templates.values.map((g) => _key(g.name)).toSet();
    return [
      if (store != null && target.getSetting('store') != null && target.getSetting('store') != store) 'Myymälä',
      if (target.getSetting('packs') != null && target.getSetting('packs') != packs) 'Pakkaustiedot',
      for (final p in preferences.entries)
        if (local.containsKey(p.key) && local[p.key] != p.value) 'Tuote: ${p.key}',
      for (final p in spellings.entries)
        if (corrections.containsKey(p.key) && corrections[p.key] != p.value) 'Kirjoitusasu: ${p.key}',
      for (final g in templates.values)
        if (groups.contains(_key(g.name))) 'Ryhmä: ${g.name}',
    ];
  }

  // Safety copies are verified before any destructive transaction begins.
  Future<File?> apply(Lists target, {required bool replace, bool incoming = false,
      required Directory recovery}) async {
    File? safety;
    if (replace || incoming) {
      await recovery.create(recursive: true);
      safety = File('${recovery.path}/Ostoslista-${DateTime.now().microsecondsSinceEpoch}.ostoslista');
      await exportBackup(target, safety, const BackupOptions(history: true, photos: true));
      final verified = await RestorePlan.read(safety);
      await verified.dispose();
    }
    final db = target.db;
    db.execute('BEGIN IMMEDIATE');
    try {
      if (replace) {
        db.execute("DELETE FROM settings WHERE key='store'");
        db.execute('DELETE FROM preferences');
        db.execute('DELETE FROM spellings');
        db.execute('DELETE FROM group_templates');
        if (history) {
          db.execute('DELETE FROM list_groups');
          db.execute('DELETE FROM lists');
        }
      }
      if (store != null && (replace || incoming || target.getSetting('store') == null)) {
        target.setSetting('store', store!);
      }
      if (replace || incoming || target.getSetting('packs') == null) {
        target.setSetting('packs', packs);
      }
      final operation = incoming ? 'REPLACE' : 'IGNORE';
      for (final p in preferences.entries) {
        // Keep unresolved references so a later catalogue import can resolve them.
        db.execute('INSERT OR $operation INTO preferences VALUES(?,?)', [p.key,p.value]);
      }
      for (final p in spellings.entries) {
        db.execute('INSERT OR $operation INTO spellings VALUES(?,?)', [p.key,p.value]);
      }
      final names = templates.values.map((g) => _key(g.name)).toSet();
      final existing = <String>{};
      for (final pair in target.templates.entries) {
        final key = _key(pair.value.name);
        existing.add(key);
        if (incoming && names.contains(key)) target.deleteTemplate(pair.key);
      }
      for (final g in templates.values) {
        if (incoming || !existing.contains(_key(g.name))) target.saveTemplate(g);
      }
      final previous = replace && history ? null : target.current;
      final remap = <int,int>{};
      for (final pair in lists.entries) {
        final row = pair.value;
        final local = target.create(row['title']);
        remap[pair.key] = local;
        db.execute('UPDATE lists SET items=?,updated=? WHERE id=?',
            [jsonEncode(row['items']), row['updatedMicros'], local]);
        db.execute('INSERT INTO list_groups VALUES(?,?)', [local,jsonEncode(row['groups'])]);
      }
      for (final photo in photos.entries) {
        final local = remap[photo.key] ?? target.create('Tuotu kuva ${photo.key}');
        db.execute('UPDATE lists SET photo=? WHERE id=?', [photo.value.readAsBytesSync(), local]);
      }
      target.select(previous ?? remap[current]!);
      db.execute('COMMIT');
      return safety;
    } catch (_) {
      db.execute('ROLLBACK');
      rethrow;
    }
  }
}
