import 'dart:io';
import 'dart:isolate';
import 'dart:async';
import 'package:flutter/services.dart';
import 'package:file_selector_platform_interface/file_selector_platform_interface.dart';
import 'package:material_ui/material_ui.dart';
import 'lists.dart';
import 'product_ui.dart';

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


// Apply one change at a time so Back never discards confirmed additions.
class AddSession {
  AddSession(this.entries, this.save, {this.multiplier = 1, this.category = false, this.preferred});
  final List<Entry> Function() entries;
  final void Function(List<Entry>) save;
  final int multiplier;
  final bool category;
  final Product? Function(String)? preferred;
  List<Entry>? before;
  String? latest;

  int quantity(Product p) => entries().where((e) => e.id == p.id)
      .fold(0, (total, e) => total + e.count);

  void add(Product product, int amount) {
    final old = [...entries()];
    final next = [...old];
    final index = next.indexWhere((e) => e.id == product.id);
    if (index >= 0 && next[index].used != null) {
      throw const FormatException('Muuta ainesosan määrää ryhmässä.');
    }
    final total = quantity(product) + amount;
    if (total * multiplier > 999) throw const FormatException('Enintään 999 kappaletta.');
    if (index < 0) {
      next.add(Entry.product(product, amount));
    } else {
      next[index] = Entry(next[index].name, total, product.id);
    }
    save(next);
    before = old;
    latest = '+$amount · ${product.name}';
  }

  void undo() {
    if (before == null) return;
    save(before!);
    before = null;
    latest = null;
  }
}

Future<void> addProducts(BuildContext context, Catalogue catalogue, AddSession session) =>
    showDialog<void>(context: context, barrierDismissible: false, builder: (_) =>
      _Picker(catalogue, '', null, 1, null, false, false, session));

class _Picker extends StatefulWidget {
  const _Picker(this.catalogue, this.term, this.current, this.count, this.preferred, this.editing, this.allowRemember, [this.session]);
  final AddSession? session;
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
    if (excluded) reset();
  }

  void load(int start) {
    timer?.cancel();
    offset = start;
    pin = session?.preferred?.call(query.text) ??
        (query.text.trim() == widget.term.trim() ? widget.preferred : null);
    rows = widget.catalogue.search(query.text, start, size + 1, preferredId: pin?.id);
  }

  void refresh([String? value]) {
    timer?.cancel();
    if (session != null) setState(reset);
    timer = Timer(const Duration(milliseconds: 180), () => setState(() => load(0)));
  }

  @override
  void dispose() {
    timer?.cancel();
    focus.dispose();
    query.dispose();
    super.dispose();
  }


  AddSession? get session => widget.session;
  final focus = FocusNode();
  double distance = 0;
  String? error;
  Product? pin;

  void reset() {
    selected = null;
    count = session == null ? widget.count : 1;
    error = null;
    remember = false;
  }

  void act({bool undo = false, bool cancel = false}) {
    try {
      if (undo) {
        session!.undo();
      } else if (!cancel) {
        if (selected == null) return;
        session!.add(selected!, count);
      }
      setState(reset);
      focus.requestFocus();
    } catch (e) {
      setState(() => error = e is FormatException ? e.message : 'Tallennus epäonnistui.');
    }
  }

  void leave() {
    if (selected != null) {
      act(cancel: true);
    } else {
      Navigator.pop(context);
    }
  }

  Widget controls() => GestureDetector(
    key: const Key('pending'), behavior: HitTestBehavior.opaque,
    onHorizontalDragStart: (_) => distance = 0,
    onHorizontalDragUpdate: (event) => distance += event.delta.dx,
    onHorizontalDragEnd: (_) {
      if (distance.abs() >= 55 && selected != null) act(cancel: distance < 0);
    },
    child: Padding(padding: const EdgeInsets.symmetric(vertical: 6),
      child: Wrap(alignment: WrapAlignment.spaceEvenly, crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          IconButton.filled(tooltip: 'Peruuta', style: IconButton.styleFrom(backgroundColor: const Color(0xffad3535)),
            onPressed: () => act(cancel: true), icon: const Icon(Icons.close)),
          IconButton(tooltip: 'Vähennä määrää', icon: const Icon(Icons.remove),
            onPressed: count <= 1 ? null : () => setState(() => count--)),
          Text('$count', style: const TextStyle(fontWeight: FontWeight.bold)),
          IconButton(tooltip: 'Kasvata määrää', icon: const Icon(Icons.add),
            onPressed: count >= 999 ? null : () => setState(() => count++)),
          FilledButton(key: const Key('confirm-product'),
            style: FilledButton.styleFrom(backgroundColor: const Color(0xff147442),
                padding: const EdgeInsets.symmetric(horizontal: 12)),
            onPressed: () => act(), child: const Text('Lisää')),
        ])));

  Widget continuous() {
    final active = selected != null;
    return PopScope(
      canPop: !active,
      onPopInvokedWithResult: (popped, _) {
        if (!popped && selected != null) act(cancel: true);
      },
      child: CallbackShortcuts(bindings: {
        const SingleActivator(LogicalKeyboardKey.escape): leave,
        const SingleActivator(LogicalKeyboardKey.enter): () {
          if (selected != null) act();
        },
      }, child: Dialog.fullscreen(child: Scaffold(
        body: SafeArea(child: Center(child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720),
          child: LayoutBuilder(builder: (_, bounds) => SingleChildScrollView(
            child: SizedBox(height: bounds.maxHeight.clamp(290.0, double.infinity).toDouble(),
              child: Padding(padding: const EdgeInsets.symmetric(horizontal: 10), child: Column(children: [
                Row(children: [
                  Expanded(child: searchField()),
                  TextButton(key: const Key('close-picker'), onPressed: leave,
                    child: Text(active ? 'Peruuta' : 'Valmis')),
                ]),
                if (error != null) Text(error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
                Expanded(child: results()),
                if (offset > 0 || rows.length > size) pages(),
                if (active) ...[
                  Text(selected!.name, maxLines: 1, overflow: TextOverflow.ellipsis),
                  controls(),
                ] else Row(children: [
                  Expanded(child: Text(session!.latest ?? (session!.category ? 'Lisää ryhmään' : 'Lisää ostoslistalle'),
                    maxLines: 1, overflow: TextOverflow.ellipsis)),
                  if (session!.before != null)
                    TextButton(onPressed: () => act(undo: true), child: const Text('Kumoa')),
                ]),
              ]))),
          )),
        ))),
      ))));
  }

  Catalogue get cat => widget.catalogue;
  bool get excluded => pin != null && cat.filters.active && offset == 0 &&
      (rows.isEmpty || rows.first.id != pin!.id);

  void reload() {
    setState(() {
      reset();
      load(0);
    });
  }

  Future<void> filterMenu() async {
    final f = cat.filters;
    final stores = cat.stores;
    await showDialog<void>(context:context,builder:(ctx) => StatefulBuilder(
      builder:(_, update) => AlertDialog(
        title: const Text('Suodattimet'),scrollable:true,
        content:SizedBox(width:430,child:Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
          const Text('Alkuperä ja luomu'),
          Wrap(spacing:6,children:[
            for(final item in const <String?,String>{null:'Kaikki','fi':'🇫🇮 Suomi','foreign':'Ulkomaat',
                'mixed':'Vaihtelee / useita','unknown':'Tuntematon'}.entries)
              ChoiceChip(label:Text(item.value),selected:f.origin==item.key,
                onSelected:(_)=>update(()=>f.origin=item.key)),
            FilterChip(label:const Text('Luomu'),selected:f.organic,
              onSelected:(on)=>update(()=>f.organic=on)),
          ]),
          const Divider(),
          const Text('Ruokarajoitteet · kaikki valitut'),
          Wrap(spacing:6,children:[
            for(final c in claims.entries)
              FilterChip(label:Text('${c.key} · ${c.value}'),selected:f.requiredClaims.contains(c.key),
                onSelected:(on)=>update((){
                  if (on) { f.requiredClaims.add(c.key); } else { f.requiredClaims.remove(c.key); }
                })),
          ]),
          const Text('Tarkista myös pakkaus.'),
          const Divider(),
          if (stores.isNotEmpty)
            DropdownButton<String>(isExpanded:true,value:cat.store,hint:const Text('Valitse myymälä'),
              items:[for(final store in stores) DropdownMenuItem(value:store,child:Text(store))],
              onChanged:(s)=>update(()=>cat.selectStore(s))),
          SwitchListTile(contentPadding:EdgeInsets.zero,title:const Text('Vain tarjoukset'),
            value:f.sale,onChanged:(on)=>update(()=>f.sale=on)),
          Text(cat.store==null?'Valitse myymälä tai tuo hinnat sisältävä luettelo.':
            'Voimassa olevat tarjoukset · enintään 48 tuntia vanhat tiedot.'),
        ])),
        actions:[
          TextButton(onPressed:()=>update(f.clear),child:const Text('Tyhjennä')),
          FilledButton(onPressed:()=>Navigator.pop(ctx),child:const Text('Näytä tuotteet')),
        ],
      )));
    if (mounted) reload();
  }

  Widget searchField() => Column(mainAxisSize:MainAxisSize.min,children:[
    Row(children:[
      Expanded(child:input()),
      IconButton(tooltip:'Suodattimet',onPressed:filterMenu,icon:Badge(
        isLabelVisible:cat.filters.active, child:const Icon(Icons.tune))),
    ]),
    if (excluded) const Text('Oma valinta ei täytä suodattimia.',style:TextStyle(fontSize:12)),
  ]);

  Widget empty() => Center(child: SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
    const Text('Ei osumia. Kokeile toista hakusanaa tai päivitä tuoteluettelo asetuksissa.'),
    if (cat.filters.active) TextButton(onPressed:(){
      cat.filters.clear();
      reload();
    },child:const Text('Poista suodattimet')),
  ])));

  Widget input() => TextField(key: const Key('catalogue-search'), controller: query, focusNode: focus,
          onEditingComplete: () { if (session != null && selected != null) act(); },
          autofocus: true, onChanged: refresh,
          inputFormatters: [LengthLimitingTextInputFormatter(128)],
          decoration: InputDecoration(
            labelText: 'Hae tuotteita', prefixIcon: const Icon(Icons.search),
            suffixIcon: IconButton(tooltip: 'Tyhjennä haku', icon: const Icon(Icons.clear),
              onPressed: () => setState(() { reset(); query.clear(); load(0); })),
          ));

  Widget results() => rows.isEmpty
            ? empty()
            : ListView(key: ValueKey((query.text, offset)), children: [
                for (final p in rows.take(size))
                  Padding(padding: const EdgeInsets.only(bottom: 6), child: option(p)),
              ]);

  Widget pages() => Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            IconButton(tooltip: 'Edellinen', icon: const Icon(Icons.chevron_left),
              onPressed: offset == 0 ? null : () => setState(()  { reset(); load(offset - size); })),
            Text('Sivu ${1 + offset ~/ size}'),
            IconButton(tooltip: 'Seuraava', icon: const Icon(Icons.chevron_right),
              onPressed: rows.length <= size ? null : () => setState(()  { reset(); load(offset + size); })),
          ]);

  Widget option(Product p) {
    final active = selected?.id == p.id;
    final quantity = session?.quantity(p) ?? 0;
    return GestureDetector(
      onHorizontalDragStart: active && session != null ? (_) => distance = 0 : null,
      onHorizontalDragUpdate: active && session != null ? (d) => distance += d.delta.dx : null,
      onHorizontalDragEnd: active && session != null ? (_) {
        if (distance.abs() >= 55 && selected?.id == p.id) act(cancel: distance < 0);
      } : null,
      child: Material(
      key: ValueKey('product-${p.id}'),
      color: active ? const Color(0xffe6f4ea) : Colors.white,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        onTap: () {
          if (session == null) FocusScope.of(context).unfocus();
          setState(() {
            if (session != null && !active) reset();
            selected = p;
          });
        },
        child: Padding(padding: const EdgeInsets.all(10), child: Row(children: [
          ProductImage(widget.catalogue, p),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (pin?.id == p.id) const Text('★ Oma valinta'),
            Text(p.name, style: const TextStyle(fontWeight: FontWeight.w600)),
            Text(p.pack),
            Facts(widget.catalogue,p),
            if (quantity > 0) Text('Lisätty $quantity kpl', style: const TextStyle(color: Color(0xff145745))),
          ])),
          DetailsButton(widget.catalogue,p),
        ])),
      ),
    ));
  }

  @override
  Widget build(BuildContext context) => session != null ? continuous() : Dialog(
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
        searchField(),
        const SizedBox(height: 10),
        Expanded(child: results()),
        if (offset > 0 || rows.length > size) pages(),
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

Future<void> _transfer(String database, String file, bool inbound, bool delta) =>
    Isolate.run(() async {
      final worker = Catalogue(database);
      try {
        if (inbound) {
          await worker.importFile(File(file));
        } else {
          await worker.exportFile(File(file), delta: delta);
        }
      } finally {
        worker.close();
      }
    });

Future<T> _busy<T>(BuildContext context, Future<T> Function() work) async {
  final nav = Navigator.of(context,rootNavigator:true);
  final route = DialogRoute<void>(context:context, barrierDismissible:false,
    builder: (_) => const PopScope(canPop:false, child: AlertDialog(
      title: Text('Käsitellään tuoteluetteloa…'), content: LinearProgressIndicator())));
  unawaited(nav.push(route));
  try {
    return await work();
  } finally {
    if (route.isActive) nav.removeRoute(route);
  }
}

Future<String?> exportCatalogue(BuildContext context, Catalogue catalogue, {bool delta=false}) async {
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
  if (!context.mounted) return null;
  await _busy(context, () => _transfer(catalogue.path,path,false,delta));
  if (android) {
    await _files.invokeMethod<void>('share', path);
    return 'Tuoteluettelon jako avattu.';
  }
  return 'Tuoteluettelo tallennettu: $path';
}

Future<bool> pickCatalogue(BuildContext context, Catalogue catalogue) async {
  try {
    final android = Platform.isAndroid;
    final path = android
        ? await _files.invokeMethod<String>('pickCatalogue')
        : (await FileSelectorPlatform.instance.openFile(acceptedTypeGroups: _jsonFiles))?.path;
    if (path == null) return false;
    final file = File(path);
    try {
      final h = await inspectFile(file);
      if (h == null) {
        final text = await file.readAsString();
        if (!context.mounted) return false;
        return await confirmImport(context, catalogue, text);
      }
      if (!context.mounted) return false;
      final ok = await showDialog<bool>(context: context, builder: (ctx) => AlertDialog(
        title: Text(h['mode']=='delta' ? 'Päivitä tuoteluettelo' : 'Korvaa tuoteluettelo'),
        scrollable: true,
        content: Text("${h['source']} · ${h['scope']}\n${h['date']}\n${h['count']} tuotetta. "
          "Tuo vain luotettavia tietoja. Koko luettelon tuonti poistaa puuttuvat tuotteet hausta. "
          "Listat ja omat valinnat säilyvät."),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx,false), child: const Text('Peruuta')),
          FilledButton(onPressed: () => Navigator.pop(ctx,true), child: const Text('Tuo tuotteet')),
        ]));
      if (ok != true || !context.mounted) return false;
      await _busy(context, () => _transfer(catalogue.path,path,true,false));
      return true;
    } finally {
      if (android) await file.delete();
    }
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
