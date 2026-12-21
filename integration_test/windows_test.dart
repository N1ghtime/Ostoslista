import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:ostoslista/lists.dart';
import 'package:ostoslista/main.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('create, edit and reopen a list on desktop', (tester) async {
    final db = Lists(':memory:');
    addTearDown(db.close);
    await tester.pumpWidget(MainApp(lists: db));
    await tester.pumpAndSettle();

    Future<void> tap(Finder target) async {
      await tester.ensureVisible(target);
      await tester.tap(target);
      await tester.pumpAndSettle();
    }

    await tap(find.byTooltip('Uusi ostoslista'));
    await tester.enterText(find.byType(EditableText).last, 'Lauantai');
    await tap(find.text('Tallenna'));
    await tap(find.text('Lisää viisi esimerkkituotetta'));
    await tap(find.byTooltip('Lisää yksi').first);
    await tap(find.byTooltip('Poista tuote').last);
    await tap(find.byTooltip('Aiemmat ostoslistat'));
    await tap(find.text('Ostoslista').last);
    expect(find.text('Tuotteet (0)'), findsOneWidget);
    await tap(find.byTooltip('Aiemmat ostoslistat'));
    await tap(find.text('Lauantai'));
    expect(find.text('Tuotteet (4)'), findsOneWidget);
    expect(db.read(db.current).items.first.count, 2);
    await tap(find.text('Siirry S-kauppaan'));
    expect(find.text('Avaa S-kaupat'), findsOneWidget);
  });
}
