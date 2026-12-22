import 'dart:convert';
import 'dart:io';
import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/lists.dart';

const sample = {'sokId':'900000001','name':'Testituote','pack':'500 g','ean':'0012345678901'};
ImportBatch batch(List<Object> rows) =>
    ImportBatch.parse(jsonEncode({'version':1,'products':rows}));

void main() {
  test('portable catalogue round trip keeps images and retired rows, excludes personal data', () {
    final db = Lists(':memory:');
    final target = Lists(':memory:');
    addTearDown(db.close);
    addTearDown(target.close);
    db.rememberProduct('private term', products.first.id);
    db.catalogue.apply(batch([
      {...sample,'imageRef':'data:image/png;base64,AQID','brand':'Talvi','category':'Juomat'},
      {...sample,'sokId':products.last.id,'active':false},
      {...sample,'sokId':'900000002','unit':'KGM'},
    ]));
    final json = db.catalogue.exportJson();
    expect(json, isNot(contains('private term')));
    target.catalogue.apply(batch([{...sample,'sokId':'900000003'}]));
    target.rememberProduct('oma', products.first.id);
    target.catalogue.apply(ImportBatch.parse(json));
    expect(target.catalogue.resolve(products.last.id), isNull);
    expect(target.catalogue.resolve('900000002'), isNull);
    expect(target.catalogue.resolve('900000003'), isNotNull);
    expect(target.catalogue.thumbnail('900000001'), [1,2,3]);
    expect(target.catalogue.search('talvi juomat', 0, 10).single.id, '900000001');
    expect(target.preferred('oma'), products.first);
    db.catalogue.apply(batch([{...sample,'sokId':'900000003'}]));
    expect(target.catalogue.exportJson(), db.catalogue.exportJson());
  });

  test('default catalogue resolves screenshot items by barcode and keeps overrides', () {
    final folder = Directory.systemTemp.createTempSync('defaults');
    addTearDown(() => folder.deleteSync(recursive: true));
    final path = '${folder.path}/catalogue.db';
    final cat = Catalogue(path);
    expect(cat.count, defaultProductCount);
    for (final p in additionalProducts) {
      expect(cat.search(p.ean, 0, 10).single.id, p.id);
      expect(cat.resolve(p.id)!.name, p.name);
    }
    expect(cat.search('teippivaippa', 0, 100).map((p) => p.id),
        containsAll(['110955393', '110955386']));
    expect(cat.search('coop mansikkahillo', 0, 100).map((p) => p.id),
        containsAll(['111291704', '110817820']));
    expect(cat.search('chiquita', 0, 10).single.id, '100000779');
    cat.apply(batch([
      {...sample,'sokId':'100000779'},
      {...sample,'sokId':'100000952','active':false},
    ]));
    cat.close();
    final reopened = Catalogue(path);
    addTearDown(reopened.close);
    expect(reopened.resolve('100000779')!.name, 'Testituote');
    expect(reopened.resolve('100000952'), isNull);
    expect(reopened.count, defaultProductCount - 1);
  });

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
    cat.apply(batch([
      {...sample,'sokId':'900000005','name':'Testirasva','pack':'20 %'},
      {...sample,'sokId':'900000006','name':'Testirasva','pack':'200 g'},
    ]));
    expect(cat.search('Testirasva %', 0, 20).single.id, '900000005');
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
    expect(cat.count, defaultProductCount + 1);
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
      expect(cat.count, defaultProductCount);
    }
    expect(() => ImportBatch.parse('{"version":2,"products":[]}'), throwsFormatException);
  });
}
