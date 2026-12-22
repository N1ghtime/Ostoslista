import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/backup.dart';
import 'package:ostoslista/lists.dart';

void main() {
  for (final history in [false, true]) {
    for (final photos in [false, true]) {
      test('backup history=$history photos=$photos', () async {
        final dir = Directory.systemTemp.createTempSync('export');
        addTearDown(() => dir.deleteSync(recursive: true));
        final db = Lists(':memory:');
        addTearDown(db.close);
        final id = db.current;
        final group = ShoppingGroup('🍎', 'Eväät', [Entry.product(products.first, 2)]);
        db.saveTemplate(group);
        db.saveGroups(id, [group.multiply(3)]);
        db.saveReview(id, 'PRIVATE TITLE', [const Entry('PRIVATE ITEM', 5)],
            {'pima':'piimä'}, {'juoma':products.first.id});
        final bytes = Uint8List.fromList(List.generate(120000, (i) => i % 251));
        db.photo(id, bytes);
        final second = db.create('Other');
        db.select(second);
        db.setSetting('packs', '0');
        db.setSetting('unrelated', 'NOT EXPORTED');
        final file = File('${dir.path}/test.ostoslista');
        await exportBackup(db, file, BackupOptions(history: history, photos: photos));
        final text = utf8.decode(gzip.decode(await file.readAsBytes()));
        final records = const LineSplitter().convert(text).map(jsonDecode).toList();
        dynamic record(String kind) => records.singleWhere((r) => r['type'] == kind);
        expect(records.first['format'], 'ostoslista');
        expect(records.first['version'], 1);
        expect(records.first['counts']['lists'], history ? 2 : 0);
        expect(records.first['counts']['photos'], photos ? 1 : 0);
        expect(records.last['type'], 'end');
        expect(record('settings')['values']['packs'], '0');
        expect(record('settings')['values']['current'], history ? second : null);
        expect(record('preferences')['values']['juoma'], products.first.id);
        expect(record('spellings')['values']['pima'], 'piimä');
        expect(record('template')['group']['name'], 'Eväät');
        expect(record('template')['group']['icon'], '🍎');
        expect(record('template')['group']['parts'][0]['count'], 2);
        expect(text.contains('NOT EXPORTED'), isFalse);
        expect(text.contains('PRIVATE TITLE'), history);
        expect(text.contains('PRIVATE ITEM'), history);
        expect(text.contains(base64Encode(bytes)), photos);
        expect(records.where((r) => r['type'] == 'photo'), hasLength(photos ? 1 : 0));
        if (history) {
          final list = records.singleWhere((r) => r['type'] == 'list' && r['id'] == id);
          expect(list['groups'][0]['batches'], 3);
          expect(list['items'][0]['count'], 5);
        }
        if (photos) {
          expect(record('photo')['listId'], id);
          expect(base64Decode(record('photo')['base64']), bytes);
        }
        expect(db.current, second);
        expect(db.read(id).photo, bytes);
        final original = await file.readAsBytes();
        await expectLater(exportBackup(db, file, const BackupOptions()), throwsA(isA<BackupExists>()));
        expect(await file.readAsBytes(), original);
        expect(dir.listSync(), hasLength(1));
      });
    }
  }
}
