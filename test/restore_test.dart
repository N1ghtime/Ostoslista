import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/backup.dart';
import 'package:ostoslista/lists.dart';
import 'package:ostoslista/restore.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Lists source, local;
  late Directory dir;
  late File file;
  final png = base64Decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=');
  setUp(() {
    dir = Directory.systemTemp.createTempSync('restore-test');
    file = File('${dir.path}/test.ostoslista');
    source = Lists(':memory:');
    local = Lists(':memory:');
    final group = ShoppingGroup('🍎','Meal',[Entry.product(products.first,2)]);
    source.saveTemplate(group);
    source.saveGroups(source.current,[group.multiply(3)]);
    source.saveReview(source.current,'Imported',[const Entry('Apple',4)],
        {'term':'new'}, {'drink':products.first.id});
    source.setSetting('packs','0');
    source.photo(source.current,png);
    local.setSetting('packs','1');
    local.saveReview(local.current,'Local',[],{'term':'old'},{'drink':products.last.id});
    local.saveTemplate(ShoppingGroup('A','meal',[const Entry('Tea',1)]));
  });
  tearDown(() {
    local.close();
    source.close();
    dir.deleteSync(recursive:true);
  });
  Future<RestorePlan> snapshot({bool history=false,bool photos=false}) async {
    await exportBackup(source,file,BackupOptions(history:history,photos:photos));
    final plan = await RestorePlan.read(file);
    addTearDown(plan.dispose);
    return plan;
  }
  test('merge protects local choices or resolves collisions with incoming values',() async {
    final plan = await snapshot(history:true,photos:true);
    expect(plan.conflicts(local),hasLength(4));
    await plan.apply(local,replace:false,recovery:dir);
    expect(local.read(local.current).title,'Local');
    expect(local.preferences['drink'],products.last.id);
    expect(local.templates.values.single.icon,'A');
    expect(local.spellings['term'],'old');
    expect(local.read(2).photo,png);
    expect(local.groups(2).single.batches,3);
    await plan.apply(local,replace:false,incoming:true,recovery:dir);
    expect(local.preferences['drink'],products.first.id);
    expect(local.templates.values.single.icon,'🍎');
    expect(local.spellings['term'],'new');
    expect(local.getSetting('packs'),'0');
  });
  test('replacement with recovery and selected list',() async {
    final plan = await snapshot(history:true,photos:true);
    final safety = await plan.apply(local,replace:true,recovery:dir);
    expect(local.read(local.current).items.single.count,4);
    expect(local.read(local.current).photo,png);
    final previous = await RestorePlan.read(safety!);
    addTearDown(previous.dispose);
    await previous.apply(local,replace:true,recovery:dir);
    expect(local.read(local.current).title,'Local');
    expect(local.spellings['term'],'old');
  });
  test('settings transfer to a new phone preserves its current list',() async {
    final plan = await snapshot();
    final phone = Lists(':memory:');
    addTearDown(phone.close);
    await plan.apply(phone,replace:false,recovery:dir);
    expect(phone.getSetting('packs'),'0');
    expect(phone.all,hasLength(1));
    expect(phone.templates.values.single.parts.single.count,2);
    expect(phone.spellings,source.spellings);
    expect(phone.preferences,source.preferences);
  });
  test('photos without history never attach to matching local IDs',() async {
    final plan = await snapshot(photos:true);
    await plan.apply(local,replace:true,recovery:dir);
    expect(local.read(local.current).photo,isNull);
    expect(local.read(2).photo,png);
  });
  test('safety copy failure and database error leave local state untouched',() async {
    final plan = await snapshot();
    await expectLater(plan.apply(local,replace:true,recovery:Directory(file.path)),throwsA(isA<FileSystemException>()));
    local.db.execute("CREATE TRIGGER stop BEFORE INSERT ON spellings BEGIN SELECT RAISE(ABORT,'fail'); END");
    await expectLater(plan.apply(local,replace:true,recovery:dir),throwsA(anything));
    expect(local.spellings['term'],'old');
    expect(local.preferences['drink'],products.last.id);
    expect(local.templates.values.single.icon,'A');
  });
  test('reject incomplete, inconsistent or incompatible backups',() async {
    await snapshot(history:true);
    final text = utf8.decode(gzip.decode(file.readAsBytesSync()));
    for (final bad in [
      text.replaceFirst('"version":1','"version":2'),
      text.replaceFirst('"lists":1','"lists":2'),
      text.replaceFirst('"count":4','"count":0'),
      text.substring(0,text.lastIndexOf('{')),
      text.replaceFirst('"current":1','"current":99'),
    ]) {
      file.writeAsBytesSync(gzip.encode(utf8.encode(bad)));
      await expectLater(RestorePlan.read(file),throwsFormatException);
    }
  });
}
