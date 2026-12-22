import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/mobile_ocr.dart';

void main() {
  test('Android filters headers and joins only nearby quantities on the same row', () {
    Map box(int x, int y, String text) => {
      'variants': [text], 'height': 40, 'x': x, 'right': x + 120, 'y': y,
    };
    final result = mobileRows({
      'words': ['maito', 'banaani', 'piimä', 'kurkku', 'konetiskitbl'],
      'rows': [
        box(0,0,'MAITO'), box(0,50,'maito'), box(135,50,'3'),
        box(0,100,'Banaani 2x'), box(0,150,'piimä'), box(400,150,'7'),
        box(0,200,'kurku'), box(0,250,'Oma ateria 4'), box(0,300,'konetiskitbl'),
      ],
    });
    expect(result.map((r) => r['name']), ['maito','banaani','piimä','kurkku','Oma ateria','konetiskitabletit']);
    expect(result.map((r) => r['count']), ['3','2','1','1','4','1']);
    expect(result.map((r) => r['selected']), [true,true,true,false,false,true]);
  });
}
