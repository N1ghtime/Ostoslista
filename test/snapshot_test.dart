import 'dart:convert';
import 'dart:io';
import 'package:crypto/crypto.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/lists.dart';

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
    'count':items.length,'date':date,'scope':'Test','source':'Generated',if(base!=null)'base':base});
  final text = '${header.substring(0,header.length-1)},"products":[\n${items.map(jsonEncode).join('\n,')}\n';
  return '$text],"sha256":"${sha256.convert(utf8.encode(text))}"}\n';
}

void main() {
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
