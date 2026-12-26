import 'dart:convert';
import 'dart:io';
import 'package:crypto/crypto.dart';
import 'lists.dart';

class BackupOptions {
  const BackupOptions({this.history = false, this.photos = false});
  final bool history;
  final bool photos;
}

// One JSON record per line keeps memory proportional to one photo.
Stream<List<int>> _records(Lists lists, BackupOptions options) async* {
  final db = lists.db;
  List<int> line(Map<String, Object?> data) => utf8.encode('${jsonEncode(data)}\n');
  db.execute('BEGIN');
  try {
    final templates = lists.templates;
    final preferences = lists.preferences;
    final spellings = lists.spellings;
    final history = options.history ? lists.all : null;
    final photos = options.photos
        ? db.select('SELECT id FROM lists WHERE photo IS NOT NULL ORDER BY id')
        : null;
    yield line({
      'format': 'ostoslista', 'version': 1,
      'createdUtc': DateTime.now().toUtc().toIso8601String(),
      'history': options.history, 'photos': options.photos,
      'counts': {
        'templates': templates.length, 'preferences': preferences.length,
        'spellings': spellings.length, 'lists': history?.length ?? 0,
        'photos': photos?.length ?? 0,
      },
    });
    yield line({
      'type': 'settings',
      'values': {
        'store': ?lists.getSetting('store'),
        'packs': lists.getSetting('packs') ?? '1',
        if (options.history) 'current': lists.current,
      },
    });
    yield line({'type': 'preferences', 'values': preferences});
    yield line({'type': 'spellings', 'values': spellings});
    for (final template in templates.entries) {
      yield line({'type': 'template', 'id': template.key, 'group': template.value});
    }
    if (history != null) {
      for (final row in history) {
        final int id = row['id'];
        final items = db.select('SELECT items FROM lists WHERE id=?', [id]).single;
        yield line({
          'type': 'list', 'id': id, 'title': row['title'],
          'updatedMicros': row['updated'], 'items': jsonDecode(items['items']),
          'groups': lists.groups(id),
        });
      }
    }
    if (photos != null) {
      for (final row in photos) {
        final int id = row['id'];
        final photo = db.select('SELECT photo FROM lists WHERE id=?', [id]).single;
        yield line({'type': 'photo', 'listId': id, 'base64': base64Encode(photo['photo'])});
      }
    }
    yield line({'type': 'end'});
  } finally {
    db.execute('ROLLBACK');
  }
}

class BackupExists implements Exception {}

// Do not replace a previous backup, an open database or another user file.
Future<void> exportBackup(Lists lists, File target, BackupOptions options) async {
  if (await FileSystemEntity.type(target.path, followLinks: false) != FileSystemEntityType.notFound) {
    throw BackupExists();
  }
  final scratch = await target.parent.createTemp('.ostoslista-');
  final temp = File('${scratch.path}/snapshot.tmp');
  try {
    final output = await temp.open(mode: FileMode.write);
    late Digest expected;
    try {
      final source = _records(lists, options).transform(gzip.encoder);
      expected = await sha256.bind(source.asyncMap((chunk) async {
        await output.writeFrom(chunk);
        return chunk;
      })).single;
      await output.flush();
    } finally {
      await output.close();
    }
    if (await sha256.bind(temp.openRead()).single != expected) {
      throw const FormatException('Varmuuskopion tarkistus epäonnistui.');
    }
    // Reserve the name exclusively so an intervening save cannot be overwritten.
    await target.create(exclusive: true);
    try {
      await temp.rename(target.path);
    } catch (_) {
      if (await target.exists() && await target.length() == 0) await target.delete();
      rethrow;
    }
  } finally {
    if (await temp.exists()) await temp.delete();
    await scratch.delete();
  }
}
