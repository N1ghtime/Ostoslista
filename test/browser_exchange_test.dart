import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/backup.dart';
import 'package:ostoslista/lists.dart';
import 'package:ostoslista/restore.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test('restore browser fixture, decode cart and return native backup', () async {
    final local = Lists(':memory:');
    addTearDown(local.close);
    final plan = await RestorePlan.read(File('build/browser.ostoslista'));
    addTearDown(plan.dispose);
    await plan.apply(local, replace: false, recovery: Directory('build'));
    final template = local.templates.values.single;
    expect(template.multiply(2).recipeSnapshot, contains('2 dl test'));
    final entry = local.read(local.all.first['id']).items.single;
    expect(entry.id, products.first.id);
    expect(entry.count, 2);
    String payload(Uri url) => utf8.decode(
      ZLibDecoder(raw: true).convert(base64Decode(url.pathSegments.last)),
    );
    final browser = Uri.parse(await File('build/cart.txt').readAsString());
    expect(payload(browser), payload(shoppingLink([entry])));
    await exportBackup(local, File('build/native.ostoslista'),
        const BackupOptions(history: true));
  }, skip: !File('build/browser.ostoslista').existsSync());
}
