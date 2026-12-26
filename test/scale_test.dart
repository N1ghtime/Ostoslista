import 'dart:io';
import 'package:crypto/crypto.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/catalogue.dart';

// Private files are never CI inputs. Measure generated records on the runner.
void main() {
  if (Platform.environment['CATALOGUE_BENCH'] != 'true') return;
  test('stream, search and export a large generated catalogue', () async {
    const count = 50000;
    final folder = Directory.systemTemp.createTempSync('scale');
    addTearDown(()=>folder.deleteSync(recursive:true));
    final db = Catalogue('${folder.path}/bench.db');
    addTearDown(db.close);
    final src = File('${folder.path}/input');
    final out = src.openWrite();
    out.writeln('{"version":2,"snapshot":"bench","source":"Generated","scope":"Test","date":"2026-01-03T00:00:00Z","count":$count,"mode":"full","products":[');
    for(var i=0;i<count;i++){
      out.writeln('${i==0?"":","}{"sokId":"${9000000+i}","name":"Synthetic $i","pack":"100 g",'
        '"details":{"origins":["FI"],"claims":["G"],"declarationSource":"supplier","net":100,"measure":"g"},'
        '"prices":[{"store":"Test","observed":"2026-01-03T00:00:00Z","currency":"EUR","cents":100}]}');
      if(i%1000==0) await out.flush();
    }
    await out.close();
    final digest = await sha256.bind(src.openRead()).first;
    await src.writeAsString('],"sha256":"$digest"}\n',mode:FileMode.append);
    final watch = Stopwatch()..start();
    final rss = ProcessInfo.currentRss;
    await db.importFile(src);
    final load = watch.elapsedMilliseconds;
    expect(db.count,count);
    db.filters.origin = 'fi';
    db.filters.requiredClaims.add('G');
    final times = <int>[];
    for (final term in ['synthetic','999','49999','none','synthetic 48']) {
      watch.reset();
      final found = db.search(term,0,20);
      times.add(watch.elapsedMilliseconds);
      if(term=='49999') expect(found.single.id,'9049999');
    }
    watch.reset();
    final dest = File('${folder.path}/output');
    await db.exportFile(dest);
    final save = watch.elapsedMilliseconds;
    expect((await inspectFile(dest))!['count'],count);
    final memory = ((ProcessInfo.currentRss-rss)/1048576).round();
    final bytes = await dest.length();
    // ignore: avoid_print
    print('Catalogue benchmark n=$count importMs=$load queryMs=$times exportMs=$save rssDeltaMiB=$memory bytes=$bytes');
  },timeout:const Timeout(Duration(minutes:8)));
}
