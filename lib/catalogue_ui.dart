import 'dart:io';
import 'dart:async';
import 'package:flutter/services.dart';
import 'package:file_selector_platform_interface/file_selector_platform_interface.dart';
import 'package:material_ui/material_ui.dart';
import 'catalogue.dart';

typedef Choice = ({Product product, int count, String? rememberTerm});

class ProductImage extends StatelessWidget {
  const ProductImage(this.catalogue, this.product, {super.key});
  final Catalogue catalogue;
  final Product product;

  @override
  Widget build(BuildContext context) {
    final bytes = catalogue.thumbnail(product.id);
    final fallback = Center(child: Text(const {
      '110880850':'🥛', '110854467':'🍌', '100717437':'🥩',
      '111210842':'🍅', '100000646':'🍝',
    }[product.id] ?? '🛒', style: const TextStyle(fontSize: 26)));
    return Container(width: 48, height: 48, padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(color: const Color(0xfff3f6f1), borderRadius: BorderRadius.circular(10)),
      child: bytes == null ? fallback : Image.memory(bytes, fit: BoxFit.contain,
        cacheWidth: 128, errorBuilder: (_, _, _) => fallback));
  }
}

Future<Choice?> chooseProduct(BuildContext context, Catalogue catalogue,
    {String term = '', Product? current, Product? preferred, int count = 1, bool editing = false, bool allowRemember = true}) =>
    showDialog<Choice>(context: context, builder: (_) =>
      _Picker(catalogue, term, current, count, preferred, editing, allowRemember));

class _Picker extends StatefulWidget {
  const _Picker(this.catalogue, this.term, this.current, this.count, this.preferred, this.editing, this.allowRemember);
  final bool allowRemember;
  final Product? preferred;
  final bool editing;
  final Catalogue catalogue;
  final String term;
  final Product? current;
  final int count;
  @override
  State<_Picker> createState() => _PickerState();
}

class _PickerState extends State<_Picker> {
  late final query = TextEditingController(text: widget.term);
  late Product? selected = widget.current;
  late int count = widget.count;
  bool remember = false;
  String get original => widget.term.trim().isNotEmpty ? widget.term.trim()
      : query.text.trim().isNotEmpty ? query.text.trim() : selected?.name ?? '';
  static const size = 20;
  int offset = 0;
  late List<Product> rows;
  Timer? timer;

  @override
  void initState() {
    super.initState();
    load(0);
  }

  void load(int start) {
    timer?.cancel();
    offset = start;
    final pin = query.text.trim() == widget.term.trim() ? widget.preferred?.id : null;
    rows = widget.catalogue.search(query.text, start, size + 1, preferredId: pin);
  }

  void refresh([String? value]) {
    timer?.cancel();
    timer = Timer(const Duration(milliseconds: 180), () => setState(() => load(0)));
  }

  @override
  void dispose() {
    timer?.cancel();
    query.dispose();
    super.dispose();
  }

  Widget option(Product p) {
    final active = selected?.id == p.id;
    return Material(
      key: ValueKey('product-${p.id}'),
      color: active ? const Color(0xffe6f4ea) : Colors.white,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        onTap: () {
          FocusScope.of(context).unfocus();
          setState(() => selected = p);
        },
        child: Padding(padding: const EdgeInsets.all(10), child: Row(children: [
          ProductImage(widget.catalogue, p),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (widget.preferred?.id == p.id) const Text('★ Oma valinta'),
            Text(p.name, style: const TextStyle(fontWeight: FontWeight.w600)),
            Text(p.pack),
          ])),
          Icon(active ? Icons.check_circle : Icons.radio_button_unchecked,
            color: active ? const Color(0xff145745) : Colors.grey),
        ])),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => Dialog(
    insetPadding: const EdgeInsets.all(12),
    child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 570, maxHeight: 660),
      child: LayoutBuilder(builder: (context, bounds) => SingleChildScrollView(
        child: SizedBox(height: bounds.maxHeight < 540 ? 540 : bounds.maxHeight,
          child: Padding(padding: const EdgeInsets.all(16), child: Column(children: [
        Row(children: [
          const Expanded(child: Text('Valitse kauppatuote',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold))),
          const CloseButton(key: Key('close-picker')),
        ]),
        TextField(key: const Key('catalogue-search'), controller: query,
          autofocus: true, onChanged: refresh,
          inputFormatters: [LengthLimitingTextInputFormatter(128)],
          decoration: InputDecoration(
            labelText: 'Hae tuotteita', prefixIcon: const Icon(Icons.search),
            suffixIcon: IconButton(tooltip: 'Tyhjennä haku', icon: const Icon(Icons.clear),
              onPressed: () => setState(() { query.clear(); load(0); })),
          )),
        const SizedBox(height: 10),
        Expanded(child: rows.isEmpty
            ? const Center(child: Text('Ei osumia. Kokeile toista hakusanaa.'))
            : ListView(key: ValueKey((query.text, offset)), children: [
                for (final p in rows.take(size))
                  Padding(padding: const EdgeInsets.only(bottom: 6), child: option(p)),
              ])),
        if (offset > 0 || rows.length > size)
          Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            IconButton(tooltip: 'Edellinen', icon: const Icon(Icons.chevron_left),
              onPressed: offset == 0 ? null : () => setState(() => load(offset - size))),
            Text('Sivu ${1 + offset ~/ size}'),
            IconButton(tooltip: 'Seuraava', icon: const Icon(Icons.chevron_right),
              onPressed: rows.length <= size ? null : () => setState(() => load(offset + size))),
          ]),
        const Divider(),
        if (selected != null)
          Text('${selected!.name} · ${selected!.pack}', maxLines: 2, overflow: TextOverflow.ellipsis),
        if (selected != null && !widget.editing && widget.allowRemember)
          CheckboxListTile(
            dense: true,
            title: const Text('Muista valinta'),
            subtitle: Text(original, maxLines: 1, overflow: TextOverflow.ellipsis),
            value: remember,
            onChanged: (v) => setState(() => remember = v!),
          ),
        if (!widget.editing)
        Wrap(alignment: WrapAlignment.center, crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 12, children: [
            Row(mainAxisSize: MainAxisSize.min, children: [
              IconButton(tooltip: 'Vähennä määrää', icon: const Icon(Icons.remove),
                onPressed: count <= 1 ? null : () => setState(() => count--)),
              Text('$count kpl'),
              IconButton(tooltip: 'Kasvata määrää', icon: const Icon(Icons.add),
                onPressed: count >= 999 ? null : () => setState(() => count++)),
            ]),
            FilledButton(key: const Key('confirm-product'), onPressed: selected == null ? null : () =>
              Navigator.pop<Choice>(context, (product: selected!, count: count, rememberTerm: remember ? original : null)),
              child: const Text('Vahvista valinta')),
          ]),
        if (widget.editing)
          FilledButton(onPressed: selected == null ? null : () =>
            Navigator.pop<Choice>(context, (product: selected!, count: 1, rememberTerm: widget.term)),
            child: const Text('Tallenna valinta')),
      ])),
        ),
      )),
    ),
  );
}

Future<bool> confirmImport(BuildContext context, Catalogue catalogue, String text) async {
  final batch = ImportBatch.parse(text);
  final updates = catalogue.existing(batch);
  final approved = await showDialog<bool>(context: context, builder: (ctx) => AlertDialog(
    scrollable: true, title: const Text('Tuo tuoteluettelo'),
    content: Text('Uusia tuotteita ${batch.length - updates} · Päivitettäviä $updates. '
      'Sama SOK-tunnus korvaa tuotteen tiedot myös aiemmilla listoilla. '
      'Tuo vain luotettavia tietoja. Vain kappaletuotteet voi siirtää ostoslinkillä.'),
    actions: [
      TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Peruuta')),
      FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Tuo tuotteet')),
    ],
  ));
  if (approved != true || !context.mounted) return false;
  catalogue.apply(batch);
  return true;
}

const _files = MethodChannel('ostoslista/backups');
const _jsonFiles = [XTypeGroup(label: 'JSON', extensions: ['json'])];

Future<String?> _readFile() async {
  final android = Platform.isAndroid;
  final path = android
      ? await _files.invokeMethod<String>('pickCatalogue')
      : (await FileSelectorPlatform.instance.openFile(acceptedTypeGroups: _jsonFiles))?.path;
  if (path == null) return null;
  final file = File(path);
  try {
    if (await file.length() > 32 * 1024 * 1024) {
      throw const FormatException('Tiedosto on yli 32 Mt.');
    }
    return await file.readAsString();
  } finally {
    if (android) await file.delete();
  }
}

Future<String?> exportCatalogue(Catalogue catalogue) async {
  final stamp = DateTime.now().millisecondsSinceEpoch;
  final name = 'Tuoteluettelo-$stamp.json';
  final android = Platform.isAndroid;
  final String path;
  if (android) {
    final dir = await _files.invokeMethod<String>('directory');
    path = '$dir/$name';
  } else {
    final target = await FileSelectorPlatform.instance.getSaveLocation(
      acceptedTypeGroups: _jsonFiles, options: SaveDialogOptions(suggestedName: name));
    if (target == null) return null;
    path = target.path.toLowerCase().endsWith('.json') ? target.path : '${target.path}.json';
  }
  final text = catalogue.exportJson();
  final file = File(path);
  await file.create(exclusive: true);
  try {
    await file.writeAsString(text, flush: true);
  } catch (_) {
    await file.delete();
    rethrow;
  }
  if (android) {
    await _files.invokeMethod<void>('share', path);
    return 'Tuoteluettelon jako avattu.';
  }
  return 'Tuoteluettelo tallennettu: $path';
}

Future<bool> pickCatalogue(BuildContext context, Catalogue catalogue) async {
  try {
    final text = await _readFile();
    if (text == null) return false;
    if (!context.mounted) return false;
    return await confirmImport(context, catalogue, text);
  } catch (error) {
    if (context.mounted) {
      await showDialog<void>(context: context, builder: (ctx) => AlertDialog(
        title: const Text('Tuonti epäonnistui'),
        content: Text(error is FormatException ? error.message : 'Tarkista tiedosto ja levytila.'),
        actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Sulje'))],
      ));
    }
    return false;
  }
}
