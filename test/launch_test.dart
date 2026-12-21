import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/lists.dart';
import 'package:ostoslista/main.dart';

void main() {
  test('S-kaupat link uses piece counts and only known products', () {
    final link = shoppingLink([
      for (final p in products) Entry.product(p),
      Entry.product(products[3]),
      const Entry('Persimon', 1),
    ]);
    expect(link.host, 'www.s-kaupat.fi');
    expect(link.pathSegments.first, 'ostoskoriin');
    final body = ZLibDecoder(raw: true).convert(base64Decode(link.pathSegments.last));
    expect(utf8.decode(body),
        'id=110880850_1_KPL&id=110854467_1_KPL&id=100717437_1_KPL&'
        'id=111210842_2_KPL&id=100000646_1_KPL');
    expect(() => shoppingLink([const Entry('Fairy', 1)]), throwsArgumentError);
  });

  test('lists, settings and photo survive database reopen', () {
    final dir = Directory.systemTemp.createTempSync('ostoslista-test');
    addTearDown(() => dir.deleteSync(recursive: true));
    final file = '${dir.path}/test.sqlite';
    final first = Lists(file);
    final old = first.current;
    final id = first.create('Viikko 1');
    first.save(id, 'Viikko 1', [Entry.product(products[3], 2)]);
    first.photo(id, Uint8List.fromList([1, 2, 3]));
    first.setSetting('packs', '0');
    first.close();
    final second = Lists(file);
    addTearDown(second.close);
    expect(second.current, id);
    expect(second.read(old).items, isEmpty);
    expect(second.read(id).photo, [1, 2, 3]);
    expect(second.read(id).items.single.count, 2);
    expect(second.read(id).items.single.product, products[3]);
    expect(second.getSetting('packs'), '0');
    second.photo(id, null);
    expect(second.read(id).photo, isNull);
  });

  testWidgets('manual items stay visible during review', (tester) async {
    final lists = Lists(':memory:');
    addTearDown(lists.close);
    await tester.pumpWidget(MainApp(lists: lists));
    await tester.tap(find.text('Lisää viisi esimerkkituotetta'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(EditableText), 'Fairy');
    await tester.tap(find.byTooltip('Lisää oma tuote'));
    await tester.pumpAndSettle();
    expect(lists.read(lists.current).items.length, 6);
    await tester.tap(find.text('Siirry S-kauppaan'));
    await tester.pumpAndSettle();
    expect(find.text('Eivät siirry linkillä'), findsOneWidget);
    expect(find.text('1 × Fairy'), findsOneWidget);
    expect(find.textContaining('Banaanit siirtyvät'), findsOneWidget);
  });
}
