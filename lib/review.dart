import 'dart:convert';
import 'dart:io';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'lists.dart';
import 'catalogue_ui.dart';

typedef Reviewed = ({List<Entry> entries, Map<String, String> corrections, Map<String, String> choices});

String spellingKey(String raw) => raw.toLowerCase()
    .replaceFirst(RegExp(r'^[•.·\s]+'), '')
    .replaceFirst(RegExp(r'\s*\d+\s*[x×]?\s*$'), '')
    .replaceAll(RegExp(r'\s+'), ' ').trim();

class Suggestion {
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
    if ((product == null && name.trim().isEmpty) || n == null || n < 1 || n > 999) return null;
    return Entry(name.trim().isEmpty ? product!.name : name.trim(), n, product?.id);
  }
}

Future<List<Suggestion>> recognize(Uint8List bytes, Map<String, String> corrections,
    [Product? Function(String)? preferred]) async {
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
    final suggestions = <Suggestion>[];
    for (final row in jsonDecode(result) as List) {
      final suggestion = Suggestion(row['raw'], row['name'], row['count'].toString(), row['selected'])..apply(corrections);
      suggestion.product = preferred?.call(suggestion.name);
      suggestions.add(suggestion);
    }
    return suggestions;
  } finally {
    process.kill();
  }
}

class Review extends StatefulWidget {
  final Catalogue catalogue;
  final Product? Function(String) preferred;
  const Review({super.key, required this.preferred, required this.catalogue, required this.photo, required this.results});
  final Uint8List photo;
  final Future<List<Suggestion>> results;

  @override
  State<Review> createState() => _ReviewState();
}

class _ReviewState extends State<Review> {
  Widget tile(Suggestion row) {
    final product = row.product;
    return Card(key: ObjectKey(row), child: Padding(
      padding: const EdgeInsets.all(10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Checkbox(value: row.include, onChanged: (v) => setState(() => row.include = v!)),
          Expanded(child: TextFormField(
            key: ValueKey(product?.id),
            initialValue: product?.name ?? row.name,
            decoration: const InputDecoration(labelText: 'Tuote'),
            readOnly: product != null,
            onChanged: (v) => setState(() {
              row.name = v;
              row.include = true;
            }),
          )),
          const SizedBox(width: 12),
          SizedBox(width: 68, child: TextFormField(
            key: ValueKey(row.countRevision),
            initialValue: row.amount,
            decoration: const InputDecoration(labelText: 'Kpl'),
            keyboardType: TextInputType.number,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            onChanged: (v) => setState(() => row.amount = v),
          )),
        ]),
        if (row.include && row.entry == null)
          const Text('Anna nimi ja määrä 1–999.'),
        if (product != null && (row.rememberTerm != null || widget.preferred(row.name)?.id == product.id))
          Text('★ ${row.name} → ${product.name}'),
        if (row.learned && row.name == row.initial && product == null)
          const Text('Muistettu korjaus'),
        if (row.canLearn)
          CheckboxListTile(
            title: const Text('Muista kirjoitusasu'),
            subtitle: Text('${spellingKey(row.raw)} → ${row.name.trim()}'),
            value: row.remember,
            onChanged: (v) => setState(() => row.remember = v!),
          ),
        Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 12, children: [
          Text('Kuvasta luettu  ·  ${row.raw}'),
          TextButton(
              onPressed: () async {
                final n = int.tryParse(row.amount);
                if (n == null || n < 1 || n > 999) return;
                final p = await chooseProduct(context, widget.catalogue,
                    term: row.name, preferred: widget.preferred(row.name), current: product, count: n);
                if (p == null || !mounted) return;
                setState(() {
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
        final valid = chosen.isNotEmpty && chosen.every((r) => r.entry != null);
        return Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 760),
          child: Column(children: [
            Expanded(child: ListView(padding: const EdgeInsets.all(12), children: [
              SizedBox(height: 180, child: InteractiveViewer(maxScale: 10,
                child: Image.memory(widget.photo, fit: BoxFit.contain))),
              const Text('Tarkista nimet ja määrät. Epävarmat rivit voivat jäädä valitsematta. '
                'Vain linkitetyt kauppatuotteet siirtyvät S-kauppoihin.'),
              for (final row in rows) tile(row),
            ])),
            SafeArea(child: Padding(padding: const EdgeInsets.all(12), child: FilledButton(
              onPressed: valid ? () => Navigator.pop<Reviewed>(context, (
                entries: [for (final r in chosen) r.entry!],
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
