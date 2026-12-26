import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/lists.dart';

void main() {
  test('copies are independent across lists and survive template changes and deletion', () {
    final folder = Directory.systemTemp.createTempSync('groups');
    addTearDown(() => folder.deleteSync(recursive: true));
    final path = '${folder.path}/user.db';
    final db = Lists(path);
    final first = db.current;
    final second = db.create('Other');
    final milk = Entry.product(products.first, 2);
    final original = ShoppingGroup('🍝', 'Dinner', [milk, const Entry('Note', 1)]);
    db.saveTemplate(original);
    final key = db.templates.keys.single;
    db.saveGroups(first, [original.multiply(3), original]);
    db.saveGroups(second, [original]);
    db.saveTemplate(ShoppingGroup('⭐', 'Changed', [Entry.product(products.last)]), key);
    expect(db.templates[key]!.name, 'Changed');
    db.deleteTemplate(key);
    db.save(first, 'New title', [milk]);
    db.close();

    final reopened = Lists(path);
    addTearDown(reopened.close);
    expect(reopened.templates, isEmpty);
    final copies = reopened.groups(first);
    expect(copies.first.name, 'Dinner');
    expect(copies.first.icon, '🍝');
    expect(copies.first.totals.first.count, 6);
    expect(copies.last.totals.first.count, 2);
    expect(reopened.groups(second).single.batches, 1);
    final combined = checkoutItems(reopened.read(first).items, copies);
    expect(combined.first.count, 10);
    expect(combined.where((e) => e.id == null).length, 2);
    expect(() => shoppingLink(combined, reopened.catalogue), throwsArgumentError);
    expect(shoppingLink([combined.first], reopened.catalogue),
        shoppingLink([Entry.product(products.first, 10)]));
    expect(() => original.multiply(500), throwsArgumentError);
    expect(() => original.multiply(0), throwsArgumentError);
    expect(() => original.parts.clear(), throwsUnsupportedError);
  });
}
