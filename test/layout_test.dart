import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/catalogue_ui.dart';
import 'package:ostoslista/lists.dart';
import 'package:ostoslista/main.dart';

void main() {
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
