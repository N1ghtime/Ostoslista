import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/lists.dart';

void main() {
  test('local choices survive reopen, replacement, retirement and forgetting', () {
    final folder = Directory.systemTemp.createTempSync('preferences');
    addTearDown(() => folder.deleteSync(recursive: true));
    final file = '${folder.path}/user.db';
    final first = Lists(file);
    first.rememberProduct('  AAMU   PUURO  ', products.first.id);
    first.close();
    final db = Lists(file);
    addTearDown(db.close);
    expect(db.preferred('aamu puuro'), products.first);
    expect(db.preferred('puuro'), isNull);
    db.rememberProduct('Aamu puuro', products.last.id);
    expect(db.preferences.length, 1);
    expect(db.catalogue.search('aamu puuro', 0, 20,
        preferredId: db.preferred('aamu puuro')?.id).single, products.last);
    db.catalogue.apply(ImportBatch.parse(
        '{"version":1,"products":[{"sokId":"100000646","name":"Test","pack":"1","active":false}]}'));
    expect(db.preferred('aamu puuro'), isNull);
    expect(db.preferences.length, 1);
    db.forgetProduct('aamu puuro');
    expect(db.preferences, isEmpty);
  });

  test('invalid choice rolls back the list and spelling changes together', () {
    final db = Lists(':memory:');
    addTearDown(db.close);
    expect(() => db.saveReview(db.current, 'Test', [const Entry('Foo', 1)],
        {'foo':'bar'}, {'bar':'missing'}), throwsArgumentError);
    expect(db.read(db.current).items, isEmpty);
    expect(db.spellings, isEmpty);
    expect(db.preferences, isEmpty);
  });
}
