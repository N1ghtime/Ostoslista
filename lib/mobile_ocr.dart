// Convert Android text regions into editable suggestions without sending data off-device.
final _quantity = RegExp(r'\s*(\d{1,3})\s*[xX×]?\s*$');
final _letters = RegExp('[a-zäöå]');
const _headers = {
  'HEVI', 'MAITO', 'LIHA', 'TEOLLINEN', 'LAPSET', 'PAKASTE', 'PAKASTEET',
  'RUOAT', 'RYHMÄT', 'ATERIAT', 'KUIVAT', 'JUOMAT', 'KALA JA LIHA', 'MUUT',
};

String _clean(String line) => line.replaceFirst(_quantity, '').trim()
    .replaceFirst(RegExp(r'^[•.·\s-]+'), '').trim();

String _fold(String s) => s.toLowerCase().replaceAll('ä','a').replaceAll('ö','o')
    .replaceAll('å','a').replaceAllMapped(RegExp(r'(.)\1+'), (m) => m[1]!);

// Unique one-edit candidates only. Ambiguous words remain available for manual review.
bool _oneEdit(String a, String b) {
  if ((a.length - b.length).abs() > 1) return false;
  if (a.length < b.length) return _oneEdit(b, a);
  var edits = 0;
  for (int i = 0, j = 0; i < a.length && j < b.length; i++) {
    if (a[i] != b[j]) {
      if (++edits > 1) return false;
      if (a.length != b.length) continue;
    }
    j++;
  }
  return true;
}

List<Map<String, dynamic>> mobileRows(Map<Object?, Object?> data) {
  final words = (data['words'] as List).cast<String>().toSet();
  final boxes = (data['rows'] as List).cast<Map>();
  final output = <Map<String, dynamic>>[];
  for (final box in boxes) {
    final variants = (box['variants'] as List).cast<String>().where((s) =>
        _letters.allMatches(_clean(s).toLowerCase()).length >= 2).toList();
    if (variants.isEmpty || variants.any(_headers.contains)) continue;
    final raw = variants.first;
    var quantity = variants.map((s) => _quantity.firstMatch(s)?[1]).nonNulls.firstOrNull;
    if (quantity == null) {
      final height = box['height'] as int;
      num best = height * 1.6;
      for (final other in boxes) {
        final gap = (other['x'] as int) - (box['right'] as int);
        if (gap < -height * .3 || gap >= best ||
            ((other['y'] as int) - (box['y'] as int)).abs() > height * .55) {
          continue;
        }
        final digits = (other['variants'] as List).cast<String>()
            .map((s) => RegExp(r'^(\d{1,3})\s*[xX×]?$').firstMatch(s)?[1]).nonNulls.firstOrNull;
        if (digits != null) {
          quantity = digits;
          best = gap;
        }
      }
    }
    final names = variants.map((s) => _clean(s).toLowerCase()).toSet();
    final exact = names.intersection(words);
    final matches = exact.isNotEmpty ? exact : words.where((word) => names.any((s) =>
        s.length >= 4 && (_fold(word) == _fold(s) || _oneEdit(word, s)))).toSet();
    final name = matches.length == 1 ? matches.single : _clean(raw);
    output.add({
      'raw': raw, 'variants': variants,
      'name': name == 'konetiskitbl' ? 'konetiskitabletit' : name,
      'count': quantity ?? '1', 'selected': exact.length == 1,
    });
  }
  return output;
}
