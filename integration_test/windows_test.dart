import 'dart:convert';
import 'dart:io';
import 'package:file_selector_platform_interface/file_selector_platform_interface.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:ostoslista/lists.dart';
import 'package:ostoslista/catalogue_ui.dart';
import 'package:ostoslista/main.dart';
import 'package:ostoslista/review.dart';

class _TestDestination extends FileSelectorPlatform {
  String? target;

  @override
  Future<XFile?> openFile({List<XTypeGroup>? acceptedTypeGroups,
      String? initialDirectory, String? confirmButtonText}) async => XFile('$target.ostoslista');

  @override
  Future<FileSaveLocation?> getSaveLocation({
    List<XTypeGroup>? acceptedTypeGroups,
    SaveDialogOptions options = const SaveDialogOptions(),
  }) async => target == null ? null : FileSaveLocation(target!);
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('settings export cancellation and complete local backup', (tester) async {
    final folder = Directory.systemTemp.createTempSync('backup');
    addTearDown(() => folder.deleteSync(recursive: true));
    final previous = FileSelectorPlatform.instance;
    final picker = _TestDestination();
    FileSelectorPlatform.instance = picker;
    addTearDown(() { FileSelectorPlatform.instance = previous; });
    final db = Lists(':memory:');
    addTearDown(db.close);
    await tester.pumpWidget(MainApp(lists: db));
    await tester.pumpAndSettle();
    Future<void> tap(Finder target) async {
      await tester.ensureVisible(target);
      await tester.tap(target);
      await tester.pumpAndSettle();
    }
    await tap(find.byTooltip('Asetukset'));
    await tap(find.text('Varmuuskopiointi'));
    await tap(find.text('Vie tiedot'));
    expect(folder.listSync(), isEmpty);
    picker.target = '${folder.path}/Varmuuskopio';
    await tap(find.byKey(const Key('backup-history')));
    await tap(find.byKey(const Key('backup-photos')));
    await tap(find.text('Vie tiedot'));
    expect(find.textContaining('Varmuuskopio tallennettu'), findsOneWidget);
    final file = File('${picker.target}.ostoslista');
    final header = jsonDecode(utf8.decode(gzip.decode(file.readAsBytesSync())).split('\n').first);
    expect(header['history'], isTrue);
    expect(header['photos'], isTrue);
    expect(header['counts']['lists'], 1);
    await tap(find.text('Tuo tiedosto'));
    await tap(find.text('Peruuta'));
    expect(db.all, hasLength(1));
    await tap(find.text('Tuo tiedosto'));
    await tap(find.text('Yhdistä'));
    expect(db.all, hasLength(2));
  });

  testWidgets('create a group and edit only its shopping list copy', (tester) async {
    final db = Lists(':memory:');
    addTearDown(db.close);
    await tester.pumpWidget(MainApp(lists: db));
    await tester.pumpAndSettle();
    Future<void> tap(Finder target) async {
      await tester.ensureVisible(target);
      await tester.tap(target);
      await tester.pumpAndSettle();
    }

    await tap(find.text('Omat ryhmät'));
    await tap(find.text('Luo ryhmä'));
    await tap(find.text('⭐'));
    await tester.enterText(find.byKey(const Key('group-name')), 'Testiryhmä');
    await tester.pumpAndSettle();
    await tap(find.text('Lisää valikoimasta'));
    await tester.enterText(find.byKey(const Key('catalogue-search')), '110854467');
    await tester.pump(const Duration(milliseconds: 350));
    await tester.pumpAndSettle();
    await tap(find.byKey(const Key('product-110854467')));
    await tap(find.byTooltip('Kasvata määrää'));
    await tap(find.byKey(const Key('confirm-product')));
    await tap(find.text('Valmis'));
    await tap(find.text('Tallenna ryhmäpohja'));
    expect(db.templates.values.single.icon, '⭐');
    await tap(find.text('Lisää listalle'));
    await tap(find.byTooltip('Lisää ryhmiä'));
    expect(db.groups(db.current).single.totals.single.count, 4);
    await tap(find.byTooltip('Muokkaa listan ryhmää'));
    await tap(find.byTooltip('Lisää ryhmän tuotetta'));
    await tap(find.text('Tallenna listalle'));
    expect(db.groups(db.current).single.totals.single.count, 6);
    expect(db.templates.values.single.parts.single.count, 2);
    await tap(find.text('Siirry S-kauppaan'));
    expect(find.textContaining('6 × Banaani'), findsOneWidget);
  });

  testWidgets('preview, cancel, import and select an offline product', (tester) async {
    final db = Lists(':memory:');
    addTearDown(db.close);
    await tester.pumpWidget(MainApp(lists: db));
    await tester.pumpAndSettle();
    const fixtureDir = String.fromEnvironment('OCR_TEST_DIR');
    final image = fixtureDir.isEmpty ? '' :
        base64Encode(File('$fixtureDir/../fixture.png').readAsBytesSync());
    final data = '{"version":1,"products":[{"sokId":"900000002","name":"A-Testi","pack":"1 l","imageRef":"data:image/png;base64,$image"}]}';
    final browse = find.byKey(const Key('browse'));
    await tester.ensureVisible(browse);
    for (final accept in [false, true]) {
      final result = confirmImport(tester.element(browse), db.catalogue, data);
      await tester.pumpAndSettle();
      await tester.tap(find.text(accept ? 'Tuo tuotteet' : 'Peruuta'));
      await tester.pumpAndSettle();
      expect(await result, accept);
      expect(db.catalogue.count, defaultProductCount + (accept ? 1 : 0));
    }
    await tester.tap(browse);
    await tester.pumpAndSettle();
    if (fixtureDir.isNotEmpty) {
      expect(find.descendant(of: find.byType(ProductImage), matching: find.byType(Image)), findsWidgets);
    }
    await tester.tap(find.byKey(const Key('product-900000002')));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Kasvata määrää'));
    await tester.pumpAndSettle();
    expect(db.read(db.current).items, isEmpty);
    await tester.tap(find.byKey(const Key('confirm-product')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Valmis'));
    await tester.pumpAndSettle();
    expect(db.read(db.current).items.single.id, '900000002');
    expect(db.read(db.current).items.single.count, 2);

    final change = find.byKey(const ValueKey('change-0'));
    await tester.ensureVisible(change);
    await tester.tap(change);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Muista valinta'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Vähennä määrää'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('close-picker')));
    await tester.pumpAndSettle();
    expect(db.read(db.current).items.single.count, 2);
    expect(db.preferences, isEmpty);
    await tester.tap(change);
    await tester.pumpAndSettle();
    final search = find.byKey(const Key('catalogue-search'));
    final field = find.descendant(of: search, matching: find.byType(EditableText));
    expect(tester.widget<EditableText>(field).controller.text, 'A-Testi');
    await tester.enterText(search, 'myLLyn');
    await tester.pump(const Duration(milliseconds: 350));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('product-100000646')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Muista valinta'));
    await tester.pumpAndSettle();
    expect(db.preferences, isEmpty);
    await tester.tap(find.text('Vahvista valinta'));
    await tester.pumpAndSettle();
    final saved = db.read(db.current).items.single;
    expect(saved.name, 'A-Testi');
    expect(saved.id, '100000646');
    expect(saved.count, 2);
    expect(db.preferred('a-testi')?.id, saved.id);
    expect(db.preferred('myLLyn'), isNull);
    await tester.tap(browse);
    await tester.pumpAndSettle();
    await tester.enterText(search, 'myLLyn');
    await tester.pump(const Duration(milliseconds: 350));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('product-100000646')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('confirm-product')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Valmis'));
    await tester.pumpAndSettle();
    expect(db.read(db.current).items.single.count, 3);
    await tester.tap(find.byTooltip('Asetukset'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Unohda valinta'));
    await tester.pumpAndSettle();
    expect(db.preferences, isEmpty);
    expect(db.read(db.current).items.single.id, saved.id);
  });

  const dir = String.fromEnvironment('OCR_TEST_DIR');
  if (dir.isNotEmpty) {
    testWidgets('scan a group, review totals and append independent copy', (tester) async {
      final db = Lists(':memory:');
      addTearDown(db.close);
      db.saveTemplate(ShoppingGroup('🌮', 'Tortillat',
          [Entry.product(products.first, 3), Entry.product(products.last)]));
      db.save(db.current, 'Test', [Entry.product(products.first, 1)]);
      db.photo(db.current, File('$dir/../group.png').readAsBytesSync());
      await tester.pumpWidget(MainApp(lists: db));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Ostoslistan kuva'));
      await tester.pumpAndSettle();
      final scan = find.text('Tunnista tuotteet');
      await tester.ensureVisible(scan);
      await tester.tap(scan);
      await tester.pumpAndSettle(const Duration(milliseconds: 100),
          EnginePhase.sendSemanticsUpdate, const Duration(minutes: 2));
      expect(find.text('6 × Kevytmaito'), findsOneWidget);
      expect(find.textContaining('2 × Makaroni'), findsOneWidget);
      expect(db.groups(db.current), isEmpty);
      await tester.tap(find.text('Lisää listalle (1)'));
      await tester.pumpAndSettle();
      final imported = db.groups(db.current);
      expect(imported.single.batches, 2);
      expect(db.templates.values.single.batches, 1);
      expect(db.read(db.current).items.length, 1);
      expect(checkoutItems(db.read(db.current).items, imported).first.count, 7);
    });

    testWidgets('recognize, edit and confirm a local photo', (tester) async {
      final db = Lists(':memory:');
      addTearDown(db.close);
      db.photo(db.current, File('$dir/../fixture.png').readAsBytesSync());
      await tester.pumpWidget(MainApp(lists: db));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Ostoslistan kuva'));
      await tester.pumpAndSettle();
      final scan = find.text('Tunnista tuotteet');
      await tester.ensureVisible(scan);
      await tester.tap(scan);
      await tester.pumpAndSettle(const Duration(milliseconds: 100),
          EnginePhase.sendSemanticsUpdate, const Duration(minutes: 2));
      expect(find.text('banaani'), findsOneWidget);
      expect(find.text('3'), findsOneWidget);
      expect(db.read(db.current).items, isEmpty);
      await tester.enterText(find.descendant(of: find.byType(Review), matching: find.byType(EditableText)).first, 'Omena');
      await tester.enterText(find.descendant(of: find.byType(Review), matching: find.byType(EditableText)).last, '4');
      await tester.pumpAndSettle();
      final remember = find.text('Muista kirjoitusasu');
      await tester.ensureVisible(remember);
      await tester.tap(remember);
      await tester.pumpAndSettle();
      expect(db.spellings, isEmpty);
      await tester.tap(find.text('Lisää listalle (1)'));
      await tester.pumpAndSettle();
      expect(db.read(db.current).items, isEmpty);
      final match = find.text('Valitse kauppatuote ▾');
      await tester.ensureVisible(match);
      await tester.tap(match);
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('product-110565975')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Muista valinta'));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('confirm-product')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Lisää listalle (1)'));
      await tester.pumpAndSettle();
      final entry = db.read(db.current).items.single;
      expect(entry.name, 'Omena');
      expect(entry.count, 4);
      expect(entry.id, '110565975');
      expect(db.spellings.values.single, 'Omena');
      expect(db.preferred('omena')?.id, entry.id);
      final again = await recognize(db.read(db.current).photo!, db.spellings, db.preferred);
      expect(again.single.product?.id, entry.id);
      expect(again.single.learned, isTrue);
      expect(again.single.name, 'Omena');
      expect(again.single.amount, '3');
    });
  }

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
    await tap(find.byKey(const Key('browse')));
    for (final p in products) {
      await tester.enterText(find.byKey(const Key('catalogue-search')), p.id);
      await tester.pump(const Duration(milliseconds: 350));
      await tester.pumpAndSettle();
      await tap(find.byKey(ValueKey('product-${p.id}')));
      await tap(find.byKey(const Key('confirm-product')));
    }
    await tap(find.text('Valmis'));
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
