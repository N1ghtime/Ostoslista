import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/lists.dart';
import 'package:ostoslista/review.dart';

void main() {
  test('confirmed spelling survives reopen, keeps new count and can be forgotten', () {
    final folder = Directory.systemTemp.createTempSync('spellings');
    addTearDown(() => folder.deleteSync(recursive: true));
    final path = '${folder.path}/test.db';
    final first = Lists(path);
    first.saveReview(first.current, 'Test', [const Entry('Papu', 2)],
        {spellingKey('• PapuU 2x'): 'Papu'});
    first.close();
    final db = Lists(path);
    addTearDown(db.close);
    final row = Suggestion('papuu 4', 'papuu', '4', false)..apply(db.spellings);
    expect(row.entry!.name, 'Papu');
    expect(row.entry!.count, 4);
    expect(row.include, isTrue);
    expect(row.canLearn, isFalse);
    row.name = 'Pavut';
    expect(row.canLearn, isTrue);
    row.product = products.first;
    expect(row.canLearn, isFalse);
    db.forget('papuu');
    expect(db.spellings, isEmpty);
    expect(db.read(db.current).items.single.count, 2);
  });
}
