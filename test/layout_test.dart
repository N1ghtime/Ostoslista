import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/catalogue_ui.dart';
import 'package:ostoslista/lists.dart';
import 'package:ostoslista/main.dart';

void main() {
  testWidgets('phone filters reset and camera cancellation leave the list intact', (tester) async {
    tester.view.devicePixelRatio = 1;
    tester.view.physicalSize = const Size(320,568);
    addTearDown(tester.view.reset);
    final db = Lists(':memory:');
    addTearDown(db.close);
    db.save(db.current,'Test',[Entry.product(products.first,4)]);
    await tester.pumpWidget(MainApp(lists:db));
    Future<void> tap(Finder f) async {
      await tester.ensureVisible(f);
      await tester.pumpAndSettle();
      await tester.tap(f);
      await tester.pumpAndSettle();
    }
    await tap(find.byTooltip('Ostoslistan kuva'));
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    await tap(find.byKey(const Key('browse')));
    await tap(find.byTooltip('Suodattimet'));
    await tap(find.text('Luomu'));
    await tap(find.text('Näytä tuotteet'));
    await tap(find.text('Poista suodattimet'));
    expect(db.catalogue.filters.active,isFalse);
    await tap(find.text('Valmis'));
    await tap(find.byKey(const Key('change-0')));
    await tap(find.byTooltip('Tyhjennä haku'));
    await tester.enterText(find.byKey(const Key('catalogue-search')), '110854467');
    await tester.pump(const Duration(milliseconds: 220));
    await tap(find.byKey(const Key('product-110854467')));
    await tap(find.byKey(const Key('confirm-product')));
    expect(db.read(db.current).items.single.count,4);
    expect(db.read(db.current).items.single.id,products[1].id);
    expect(tester.takeException(),isNull);
  });

  for (final size in [const Size(320, 568), const Size(640, 360),
      const Size(768, 1024), const Size(1280, 800)]) {
    testWidgets('catalogue selection at $size with keyboard', (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = size;
      addTearDown(tester.view.reset);
      final db = Lists(':memory:');
      addTearDown(db.close);
      db.catalogue.apply(ImportBatch.parse(
        '{"version":1,"products":[{"sokId":"900000009","name":"Pitkä tuotenimi testikäyttöön ja rivittymiseen","pack":"100 g"}]}'));
      await tester.pumpWidget(MainApp(lists: db));
      await tester.pumpAndSettle();
      final field = find.byKey(const Key('catalogue-search'));
      final result = chooseProduct(tester.element(find.text('Ostoslista').first), db.catalogue);
      await tester.pumpAndSettle();
      tester.view.viewInsets = const FakeViewPadding(bottom: 165);
      await tester.pumpAndSettle();
      await tester.enterText(field, '900000009');
      await tester.pump(const Duration(milliseconds: 220));
      await tester.pumpAndSettle();
      final match = find.byKey(const Key('product-900000009'));
      await tester.ensureVisible(match);
      await tester.pumpAndSettle();
      await tester.tap(match);
      tester.view.resetViewInsets();
      await tester.pumpAndSettle();
      final confirm = find.byKey(const Key('confirm-product'));
      await tester.ensureVisible(confirm);
      await tester.pumpAndSettle();
      await tester.tap(confirm);
      await tester.pumpAndSettle();
      expect(field, findsNothing);
      expect((await result)?.product.id, '900000009');
      expect(tester.takeException(), isNull);
    });
  }
}
