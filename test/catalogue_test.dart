import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/lists.dart';

const sample = {'sokId':'900000001','name':'Testituote','pack':'500 g','ean':'0012345678901'};
ImportBatch batch(List<Object> rows) =>
    ImportBatch.parse(jsonEncode({'version':1,'products':rows}));

void main() {
  test('offline search handles Finnish, identifiers, ranking and inline images', () {
    final cat = Catalogue(':memory:');
    addTearDown(cat.close);
    cat.apply(batch([
      {...sample,'name':'PÄÄRYNÄ','brand':'Talvi','category':'Hedelmä',
        'imageRef':'data:image/png;base64,AQID'},
      {...sample,'sokId':'900000002','name':'A Päärynähillo'},
      {...sample,'sokId':'900000003','name':'Päärynä', 'active':false},
      {...sample,'sokId':'900000004','name':'Päärynä', 'unit':'KG'},
    ]));
    expect(cat.search('päärynä', 0, 20).map((p) => p.id), ['900000001','900000002']);
    expect(cat.search('TALVI hedelMÄ 500', 0, 20).single.name, 'PÄÄRYNÄ');
    expect(cat.search('900000002', 0, 20).single.name, 'A Päärynähillo');
    expect(cat.search('0012345678901', 1, 1), hasLength(1));
    expect(cat.search('%', 0, 20).single.name, 'Jauheliha');
    expect(cat.thumbnail('900000001'), [1,2,3]);
    expect(cat.thumbnail('900000002'), isNull);
  });

  test('catalogue persists separately, updates by SOK ID and respects inactive and weight flags', () {
    final folder = Directory.systemTemp.createTempSync('products');
    addTearDown(() => folder.deleteSync(recursive: true));
    final file = '${folder.path}/user.db';
    final db = Lists(file);
    final first = batch([sample]);
    expect(db.catalogue.existing(first), 0);
    db.catalogue.apply(first);
    final entry = Entry.product(db.catalogue.resolve('900000001')!, 3);
    db.save(db.current, 'Test', [entry]);
    db.setSetting('packs','0');
    db.close();
    expect(File('${folder.path}/catalogue.db').existsSync(), isTrue);
    final next = Lists(file);
    addTearDown(next.close);
    final cat = next.catalogue;
    expect(cat.existing(first), 1);
    cat.apply(batch([{...sample,'name':'Uusi'}]));
    expect(cat.count, 6);
    expect(cat.resolve(entry.id)!.name, 'Uusi');
    final items = next.read(next.current).items;
    final link = shoppingLink(items, cat);
    final data = ZLibDecoder(raw:true).convert(base64Decode(link.pathSegments.last));
    expect(utf8.decode(data), 'id=900000001_3_KPL');
    for (final fields in [{'active':false}, {'unit':'KGM'}]) {
      cat.apply(batch([{...sample,...fields}]));
      expect(cat.resolve(entry.id), isNull);
      expect(() => shoppingLink(items, cat), throwsArgumentError);
    }
    expect(next.getSetting('packs'), '0');
    expect(next.read(next.current).items.single.count, 3);
  });

  test('invalid records and duplicate IDs reject the whole file', () {
    final cat = Catalogue(':memory:');
    addTearDown(cat.close);
    for (final row in [sample, {...sample,'sokId':'1&2'}, {'sokId':'3'}, 42]) {
      expect(() => cat.apply(batch([sample,row])), throwsFormatException);
      expect(cat.count, 5);
    }
    expect(() => ImportBatch.parse('{"version":2,"products":[]}'), throwsFormatException);
  });
}
