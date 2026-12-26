import 'dart:convert';
import 'dart:io';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'lists.dart';
import 'mobile_ocr.dart';
import 'catalogue_ui.dart';

typedef Reviewed = ({List<ShoppingGroup> groups, List<Entry> entries, Map<String, String> corrections, Map<String, String> choices});

String spellingKey(String raw) => raw.toLowerCase()
    .replaceFirst(RegExp(r'^[•.·\s]+'), '')
    .replaceFirst(RegExp(r'\s*\d+\s*[x×]?\s*$'), '')
    .replaceAll(RegExp(r'\s+'), ' ').trim();

String groupKey(String name) => name.toLowerCase().replaceAll(RegExp(r'[\s.·•-]'), '');

final _prefix = RegExp(r'^\s*(?:[•·-]\s*)?(\d+)\s*[x×]\s*', caseSensitive: false);
final _suffix = RegExp(r'\s*[x×]?\s*(\d+)\s*[x×]?\s*$', caseSensitive: false);

// Near matches are offered for review and never silently substituted.
bool _near(String a, String b) {
  if (b.length < 6 || (a.length - b.length).abs() > 2) return false;
  var prev = List.generate(b.length + 1, (i) => i);
  for (var i = 0; i < a.length; i++) {
    final next = [i + 1];
    for (var j = 0; j < b.length; j++) {
      final cost = prev[j] + (a[i] == b[j] ? 0 : 1);
      final gap = (prev[j + 1] < next[j] ? prev[j + 1] : next[j]) + 1;
      next.add(cost < gap ? cost : gap);
    }
    prev = next;
  }
  return prev.last <= (b.length >= 12 ? 2 : 1);
}

class Suggestion {
  ShoppingGroup? group;
  List<ShoppingGroup> candidates = [];
  bool skipped = false;
  bool ready(Catalogue catalogue) => include && valid &&
      (group?.linked(catalogue) ?? (catalogue.resolve(product?.id) != null));
  bool get valid => entry != null && (group == null ||
      group!.parts.every((e) => e.count * entry!.count <= 999));

  void matchGroups(List<ShoppingGroup> templates, List<String> variants) {
    if (templates.isEmpty) return;
    final texts = learned ? [name] : [raw, ...variants];
    final keys = {
      for (final text in texts)
        groupKey(text.replaceFirst(_prefix, '').replaceFirst(_suffix, '')),
    }..remove('');
    final exact = templates.where((g) => keys.contains(groupKey(g.name))).toList();
    candidates = exact.isNotEmpty ? exact : templates.where((g) =>
        keys.any((key) => _near(key, groupKey(g.name)))).toList();
    if (exact.length == 1 && product == null) {
      group = exact.single;
      include = true;
      final prefix = _prefix.firstMatch(raw);
      if (prefix != null) amount = prefix[1]!;
    } else if (exact.isNotEmpty || (candidates.isNotEmpty && !include)) {
      include = false;
    }
  }

  Suggestion(this.raw, this.name, this.amount, this.include) : initial = name;
  String initial;
  int countRevision = 0;
  String? rememberTerm;
  bool remember = false;
  bool learned = false;
  bool get canLearn => product == null && include && entry != null &&
      name.trim() != initial && spellingKey(raw).isNotEmpty;

  void apply(Map<String, String> corrections) {
    final saved = corrections[spellingKey(raw)];
    if (saved == null) return;
    initial = saved;
    name = saved;
    include = true;
    learned = true;
  }
  final String raw;
  String name;
  String amount;
  bool include;
  Product? product;

  Entry? get entry {
    final n = int.tryParse(amount);
    if ((group == null && product == null && name.trim().isEmpty) || n == null || n < 1 || n > 999) return null;
    return Entry(group?.name ?? (name.trim().isEmpty ? product!.name : name.trim()), n, product?.id);
  }
}

Future<List<Suggestion>> recognize(Uint8List bytes, Map<String, String> corrections,
    [Product? Function(String)? preferred, List<ShoppingGroup> templates = const []]) async {
  final List rows;
  if (Platform.isAndroid) {
    const channel = MethodChannel('ostoslista/recognition');
    final data = await channel.invokeMapMethod<Object?, Object?>('scan', bytes);
    if (data == null) throw const FormatException();
    rows = mobileRows(data);
  } else {
    rows = await _windowsRows(bytes);
  }
  final suggestions = <Suggestion>[];
  for (final row in rows) {
    final suggestion = Suggestion(row['raw'], row['name'], row['count'].toString(), row['selected'])..apply(corrections);
    suggestion.product = preferred?.call(suggestion.name);
    suggestion.matchGroups(templates, (row['variants'] as List?)?.cast<String>() ?? []);
    suggestions.add(suggestion);
  }
  return suggestions;
}

Future<List> _windowsRows(Uint8List bytes) async {
  const testDir = String.fromEnvironment('OCR_TEST_DIR');
  final dir = testDir.isNotEmpty ? testDir : '${File(Platform.resolvedExecutable).parent.path}/ocr';
  final process = await Process.start('$dir/python.exe', ['-X', 'utf8', '$dir/engine.py'],
      workingDirectory: dir, includeParentEnvironment: true);
  try {
    final output = process.stdout.transform(utf8.decoder).join();
    final errors = process.stderr.drain<void>();
    process.stdin.add(bytes);
    await process.stdin.close().timeout(const Duration(seconds: 15));
    final code = await process.exitCode.timeout(const Duration(seconds: 100));
    await errors;
    final result = await output;
    if (code != 0) throw const FormatException();
    return jsonDecode(result) as List;
  } finally {
    process.kill();
  }
}

class Review extends StatefulWidget {
  final Catalogue catalogue;
  final Product? Function(String) preferred;
  final List<ShoppingGroup> templates;
  const Review({super.key, required this.templates, required this.preferred, required this.catalogue, required this.photo, required this.results});
  final Uint8List photo;
  final Future<List<Suggestion>> results;

  @override
  State<Review> createState() => _ReviewState();
}

class _ReviewState extends State<Review> {
  Widget tile(Suggestion row) {
    final product = row.product;
    final group = row.group;
    final multiplier = int.tryParse(row.amount) ?? 0;
    void selectGroup(ShoppingGroup value) {
      setState(() {
        row.skipped = false;
        row.group = value;
        row.product = null;
        row.rememberTerm = null;
        row.remember = false;
        row.include = true;
      });
    }
    return Card(key: ObjectKey(row), child: Padding(
      padding: const EdgeInsets.all(10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Checkbox(value: row.include, onChanged: (v) => setState(() { row.include = v!; row.skipped = !v; })),
          Expanded(child: TextFormField(
            key: ValueKey((product?.id, group)),
            initialValue: group?.name ?? product?.name ?? row.name,
            decoration: InputDecoration(labelText: group == null ? 'Tuote' : 'Ryhmä'),
            readOnly: product != null || group != null,
            onChanged: (v) => setState(() {
              row.skipped = false;
              row.name = v;
              row.candidates = widget.templates.where((g) =>
                  groupKey(g.name) == groupKey(v)).toList();
              row.include = true;
            }),
          )),
          const SizedBox(width: 12),
          SizedBox(width: 68, child: TextFormField(
            key: ValueKey(row.countRevision),
            initialValue: row.amount,
            decoration: InputDecoration(labelText: group == null ? 'Kpl' : 'Kertaa'),
            keyboardType: TextInputType.number,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            onChanged: (v) => setState(() => row.amount = v),
          )),
        ]),
        if (group != null) ...[
          Text('${group.icon}  ${group.name} × $multiplier',
            style: const TextStyle(fontWeight: FontWeight.bold)),
          if (row.valid)
            for (final part in checkoutItems([], [group.multiply(multiplier)], widget.catalogue))
              Text('${part.count} × ${widget.catalogue.resolve(part.id)?.name ?? part.name}'
                  '${widget.catalogue.resolve(part.id) == null ? " · Korjaa ryhmäpohja" : ""}'),
          if (!row.valid) const Text('Tarkista kerroin. Tuotemäärän on oltava 1–999.'),
          TextButton(onPressed: () => setState(() {
            row.group = null;
            row.product = widget.preferred(row.name);
          }), child: const Text('Käsittele tuotteena')),
        ] else ...[
          if (row.candidates.isNotEmpty)
            const Text('Mahdollinen ryhmä – valitse ryhmä tai hyväksy tavallisena tuotteena.'),
          for (final candidate in row.candidates)
            TextButton(onPressed: () => selectGroup(candidate),
              child: Text('${candidate.icon} ${candidate.name} · '
                  '${candidate.parts.map((e) => "${e.count} × ${e.name}").join(", ")}')),
          if (widget.templates.isNotEmpty)
            PopupMenuButton<ShoppingGroup>(
              onSelected: selectGroup,
              itemBuilder: (_) => [
                for (final template in widget.templates)
                  PopupMenuItem(value: template, child: Text('${template.icon} ${template.name}')),
              ],
              child: const Padding(padding: EdgeInsets.all(8), child: Text('Valitse ryhmä ▾')),
            ),
        ],
        if (!row.ready(widget.catalogue) && !row.skipped)
          Wrap(crossAxisAlignment: WrapCrossAlignment.center, children: [
            Text(group != null ? 'Tarkista ryhmän tuotteet ja määrä.' :
              product == null ? 'Valitse tuote tai ohita rivi.' : 'Vahvista valinta.'),
            TextButton(onPressed: () => setState(() {
              row.include = false;
              row.skipped = true;
            }), child: const Text('Ohita')),
          ]),
        if (row.skipped) const Text('Ohitettu'),
        if (group == null && row.include && row.entry == null)
          const Text('Anna nimi ja määrä 1–999.'),
        if (product != null && (row.rememberTerm != null || widget.preferred(row.name)?.id == product.id))
          Text('★ ${row.name} → ${product.name}'),
        if (row.learned && row.name == row.initial && product == null)
          const Text('Muistettu korjaus'),
        if (group == null && row.canLearn)
          CheckboxListTile(
            title: const Text('Muista kirjoitusasu'),
            subtitle: Text('${spellingKey(row.raw)} → ${row.name.trim()}'),
            value: row.remember,
            onChanged: (v) => setState(() => row.remember = v!),
          ),
        Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 12, children: [
          Text('Kuvasta luettu  ·  ${row.raw}'),
          if (group == null) TextButton(
              onPressed: () async {
                final n = int.tryParse(row.amount);
                if (n == null || n < 1 || n > 999) return;
                final p = await chooseProduct(context, widget.catalogue,
                    term: row.name, preferred: widget.preferred(row.name), current: product, count: n);
                if (p == null || !mounted) return;
                setState(() {
                  row.skipped = false;
                  row.product = p.product;
                  row.rememberTerm = p.rememberTerm;
                  row.amount = p.count.toString();
                  row.countRevision++;
                  row.include = true;
                });
              },
              child: Text(product == null ? 'Valitse kauppatuote ▾' : 'Vaihda tuotetta'),
            ),
          if (product != null)
            TextButton(onPressed: () => setState(() { row.product = null; row.rememberTerm = null; }),
              child: Text('${product.pack}  × Poista linkitys')),
        ]),
      ]),
    ));
  }

  @override
  Widget build(BuildContext context) => Dialog.fullscreen(child: Scaffold(
    appBar: AppBar(title: const Text('Tarkista ehdotukset'), leading: const CloseButton()),
    body: FutureBuilder<List<Suggestion>>(
      future: widget.results,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          debugPrint('OstoslistaOCR: ${snapshot.error.runtimeType}');
          return const Center(child: Text('Tunnistus epäonnistui. Tarkista asennus tai lisää tuotteet käsin.'));
        }
        final rows = snapshot.data;
        if (rows == null) {
          return const Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
            CircularProgressIndicator(), Text('Luetaan kuvaa tällä laitteella…'),
          ]));
        }
        if (rows.isEmpty) return const Center(child: Text('Tuotteita ei löytynyt. Kokeile lähempää kuvaa.'));
        final chosen = rows.where((r) => r.include);
        final valid = chosen.isNotEmpty && rows.every((r) => r.skipped || r.ready(widget.catalogue));
        return Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 760),
          child: Column(children: [
            Expanded(child: ListView(padding: const EdgeInsets.all(12), children: [
              SizedBox(height: 180, child: InteractiveViewer(maxScale: 10,
                child: Image.memory(widget.photo, fit: BoxFit.contain))),
              const Text('Tarkista nimet ja määrät. '
                'Valitse kauppatuote tai ryhmä jokaiselle riville tai ohita rivi.'),
              for (final row in rows) tile(row),
            ])),
            SafeArea(child: Padding(padding: const EdgeInsets.all(12), child: FilledButton(
              onPressed: valid ? () => Navigator.pop<Reviewed>(context, (
                groups: [for (final r in chosen)
                  if (r.group != null) r.group!.multiply(r.entry!.count)],
                entries: [for (final r in chosen) if (r.group == null) r.entry!],
                choices: {
                  for (final r in chosen)
                    if (r.rememberTerm != null && r.product != null) r.rememberTerm!: r.product!.id,
                },
                corrections: {
                  for (final r in chosen)
                    if (r.remember && r.name.trim() != r.initial && r.name.trim().isNotEmpty) spellingKey(r.raw): r.name.trim(),
                },
              )) : null,
              child: Text('Lisää listalle (${chosen.length})'),
            ))),
          ]),
        ));
      },
    ),
  ));
}
