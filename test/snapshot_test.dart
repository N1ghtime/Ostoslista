import 'dart:convert';
import 'dart:io';
import 'package:crypto/crypto.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/lists.dart';
import 'package:ostoslista/backup.dart';
import 'package:ostoslista/restore.dart';
import 'package:ostoslista/product_ui.dart';

const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const date = '2026-01-03T00:00:00Z';
const product = {
  'sokId':'90001','name':'Test A','pack':'500 g',
  'details':{'origins':['FI'],'organic':true,'claims':['G','L'],'declarationSource':'supplier',
    'net':500,'measure':'g','nutrition':{'basis':'g','state':'asSold','protein':12,'salt':0}},
  'prices':[{'store':'Demo','currency':'EUR','cents':200,'observed':date}],
};

String snapshot(List<Data> items,{String? base,String id='first'}) {
  final header = jsonEncode({'version':2,'mode':base==null?'full':'delta','snapshot':id,
    'count':items.length,'date':date,'scope':'Test','source':'Generated','base':?base});
  final text = '${header.substring(0,header.length-1)},"products":[\n${items.map(jsonEncode).join('\n,')}\n';
  return '$text],"sha256":"${sha256.convert(utf8.encode(text))}"}\n';
}

void main() {
  test('recipe pooling, missing values, serving totals and local backup', () async {
    final folder = Directory.systemTemp.createTempSync('meal');
    addTearDown(()=>folder.deleteSync(recursive:true));
    final db = Lists(':memory:');
    final other = Lists(':memory:');
    addTearDown(db.close);
    addTearDown(other.close);
    final cat = db.catalogue;
    await cat.importFile(await File('${folder.path}/in').writeAsString(snapshot([
      product,
      {...product,'sokId':'90002','details':{'food':false}},
      {...product,'sokId':'90003','details':{'net':250,'measure':'ml',
        'nutrition':{'basis':'g','state':'asSold','protein':99}}},
    ])));
    final meal = ShoppingGroup('🍝','Test', const [
      Entry('Food',1,'90001',250,'g'), Entry('Paper',1,'90002'),Entry('Drink',1,'90003')
    ],1,2);
    final two = meal.multiply(2);
    final n = Nutrition(two,cat);
    expect(n.values['protein'],60);
    expect(n.values['protein']!/(two.servings*two.batches),15);
    expect(n.coverage['protein'],1);
    expect(n.foods,2);
    expect(n.values['salt'],0);
    expect(n.values['fat'],isNull);
    int buy(List<Entry> individual,List<ShoppingGroup> groups) =>
        checkoutItems(individual,groups,cat).singleWhere((e)=>e.id=='90001').count;
    expect(buy([],[two]),1);
    expect(buy([],[meal,meal]),1);
    expect(buy([const Entry('Food',1,'90001')],[meal,two]),3);
    db.saveTemplate(meal);
    db.saveGroups(db.current,[two]);
    cat.selectStore('Demo');
    final file = File('${folder.path}/backup');
    await exportBackup(db,file,const BackupOptions(history:true));
    final plan = await RestorePlan.read(file);
    addTearDown(plan.dispose);
    await plan.apply(other,replace:false,recovery:folder);
    expect(other.templates.values.single.servings,2);
    expect(other.templates.values.single.parts.first.used,250);
    expect(other.getSetting('store'),'Demo');
    expect(db.templates.values.single.batches,1);
    expect(db.groups(db.current).single.batches,2);
  });

  test('filters intersect with preferences and store-specific valid promotions', () async {
    final folder = Directory.systemTemp.createTempSync('filters');
    addTearDown(() => folder.deleteSync(recursive:true));
    final a = Catalogue(':memory:');
    addTearDown(a.close);
    final input = File('${folder.path}/source');
    const offer = {'store':'A','currency':'EUR','cents':200,'observed':date,
      'from':'2026-01-02T00:00:00Z','until':'2026-01-04T00:00:00Z','terms':'2 kpl'};
    await a.importFile(await input.writeAsString(snapshot([
      {...product,'prices':[offer]},
      {...product,'sokId':'90002','details':{'origins':['SE'],'organic':true,'declarationSource':'supplier'}},
      {...product,'sokId':'90003','details':{'origins':['FI','SE']}},
      {...product,'sokId':'90004','details':{}},
    ])));
    final now = DateTime.parse(date);
    List<String> hits([DateTime? time]) => a.search('test',0,10,preferredId:'90002',
      now:time??now).map((p)=>p.id).toList();
    expect(hits().first,'90002');
    a.filters.origin='unknown';
    expect(hits(),['90004']);
    a.filters.origin='foreign';
    expect(hits(),['90002']);
    a.filters.origin='mixed';
    expect(hits(),['90003']);
    a.filters.origin='fi';
    a.filters.organic=true;
    a.filters.requiredClaims.addAll(['G','L']);
    expect(hits(),['90001']);
    a.filters.requiredClaims.add('M');
    expect(hits(),isEmpty);
    a.filters.requiredClaims.remove('M');
    a.filters.sale=true;
    expect(hits(),isEmpty);
    a.selectStore('A');
    expect(hits(),['90001']);
    expect(hits(now.add(const Duration(days:1))),isEmpty);
    expect(currentSale(offer,now),isTrue);
    expect(currentSale({...offer,'observed':'2025-12-30T00:00:00Z'},now),isFalse);
    expect(unitPrice(a.info('90001'),offer),'4,00 €/kg');
    expect(unitPrice({'measure':'ml','net':250},offer),'8,00 €/l');
    expect(originLabel(a.info('90001')),contains('Suomi'));
    a.filters.clear();
    expect(hits(),hasLength(4));
  });

  test('two offline devices, checksums, retirement and delta exchange', () async {
    final folder = Directory.systemTemp.createTempSync('private-test');
    addTearDown(() => folder.deleteSync(recursive:true));
    final a = Catalogue('${folder.path}/a.db');
    final b = Catalogue('${folder.path}/b.db');
    addTearDown(a.close);
    addTearDown(b.close);
    final input = File('${folder.path}/source');
    final hash = sha256.convert(utf8.encode(image)).toString();
    final data = snapshot([
      {...product,'imageRef':image,'picture':hash},
      {...product,'sokId':'90002','picture':hash},
    ]);
    await a.importFile(await input.writeAsString(data));
    expect(a.count,2);
    final copy = File('${folder.path}/copy');
    await a.exportFile(copy);
    final raw = await copy.readAsString();
    expect(jsonDecode(raw)['count'],2);
    expect(image.allMatches(raw).length,1);
    await b.importFile(copy);
    expect(b.info('90001')['nutrition']['salt'],0);
    expect(b.price('90002','Demo')!['cents'],200);
    expect(b.thumbnail('90002'),a.thumbnail('90001'));
    final retired = {...product,'active':false};
    for(final broken in [
      data.substring(0,data.length-14),data.replaceFirst('Test A','Test B'),
      snapshot([retired,retired]),snapshot([retired],id:'next',base:'wrong'),
      snapshot([{...retired,'details':{'net':-10,'measure':'g'}}]),
      snapshot([{...retired,'prices':[{'store':'Demo','currency':'EUR','cents':1,
        'observed':'2020-01-01T00:00:00Z'}]}]),
    ]) {
      await input.writeAsString(broken);
      await expectLater(a.importFile(input),throwsA(anything));
      expect(a.count,2);
      expect(a.resolve('90001')?.name,'Test A');
    }
    await a.importFile(await input.writeAsString(snapshot([retired],id:'next',base:'first')));
    final delta = File('${folder.path}/delta');
    await a.exportFile(delta,delta:true);
    await b.importFile(delta);
    expect(b.count,1);
    expect(b.resolve('90001'),isNull);
    expect(b.resolve('90002'),isNotNull);
    expect(b.manifest?['snapshot'],'next');
  });
}
