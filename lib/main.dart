import 'dart:io';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:image_picker/image_picker.dart';
import 'package:path/path.dart' as path;
import 'package:path_provider/path_provider.dart';
import 'package:url_launcher/url_launcher.dart';
import 'lists.dart';
import 'backup_ui.dart';
import 'groups.dart';
import 'catalogue_ui.dart';
import 'review.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final folder = await getApplicationSupportDirectory();
  final lists = Lists(path.join(folder.path, 'ostoslista.sqlite'));
  runApp(MainApp(lists: lists));
}

const pine = Color(0xff145745);
const paper = Color(0xfff6f7f1);

class MainApp extends StatelessWidget {
  final Lists lists;
  const MainApp({super.key, required this.lists});

  @override
  Widget build(BuildContext context) => MaterialApp(
    debugShowCheckedModeBanner: false,
    title: 'Ostoslista',
    locale: const Locale('fi'),
    supportedLocales: const [Locale('fi')],
    localizationsDelegates: GlobalMaterialLocalizations.delegates,
    theme: ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: pine, primary: pine),
      scaffoldBackgroundColor: paper,
      appBarTheme: const AppBarTheme(backgroundColor: paper, foregroundColor: pine),
    ),
    home: Editor(lists),
  );
}

class Editor extends StatefulWidget {
  final Lists db;
  const Editor(this.db, {super.key});
  @override
  State<Editor> createState() => _EditorState();
}

class _EditorState extends State<Editor> {
  late int id;
  late String title;
  late List<Entry> items;
  late List<ShoppingGroup> groups;
  Uint8List? photo;
  final input = TextEditingController();
  Lists get db => widget.db;
  bool get showPacks => db.getSetting('packs') != '0';

  @override
  void initState() {
    super.initState();
    load(db.current);
    if (Platform.isAndroid) recover();
  }

  @override
  void dispose() {
    input.dispose();
    super.dispose();
  }

  void load(int next) {
    final data = db.read(next);
    db.select(next);
    id = next;
    title = data.title;
    items = data.items;
    groups = db.groups(next);
    photo = data.photo;
    input.clear();
  }

  void message(String text) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..clearSnackBars()
      ..showSnackBar(SnackBar(content: Text(text)));
  }

  void save(List<Entry> updated, [String? name, Map<String,String> choices = const {}]) {
    try {
      db.saveReview(id, name ?? title, updated, const {}, choices);
      setState(() {
        title = name ?? title;
        items = updated;
      });
    } catch (_) {
      message('Tallennus epäonnistui. Tarkista levytila.');
    }
  }

  void add(Entry row, [String? rememberTerm]) {
    final choices = rememberTerm == null ? <String, String>{} : {rememberTerm: row.id!};
    final index = items.indexWhere((e) => row.id != null && e.id == row.id);
    if (index < 0) {
      save([...items, row], null, choices);
    } else {
      if (items[index].count + row.count > 999) {
        message('Yhteismäärä ylittää 999 kappaletta.');
        return;
      }
      final old = items[index];
      save([...items]..[index] = Entry(old.name, old.count + row.count, old.id), null, choices);
    }
  }

  void quantity(int index, int n) {
    final old = items[index];
    if (n < 1 || n > 999) return;
    save([...items]..[index] = Entry(old.name, n, old.id));
  }

  Future<String?> ask(String label, String initial) async {
    var value = initial;
    return showDialog<String>(context: context, builder: (ctx) {
      void submit() {
        if (value.trim().isNotEmpty) Navigator.pop(ctx, value.trim());
      }
      return AlertDialog(
        title: Text(label),
        content: TextFormField(
          initialValue: initial, autofocus: true, maxLength: 80,
          onChanged: (v) => value = v, onFieldSubmitted: (_) => submit(),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Peruuta')),
          FilledButton(onPressed: submit, child: const Text('Tallenna')),
        ],
      );
    });
  }

  Future<void> newList() async {
    final name = await ask('Uusi ostoslista', '');
    if (name != null && mounted) setState(() => load(db.create(name)));
  }

  Future<void> history() async {
    final next = await showModalBottomSheet<int>(
      context: context, showDragHandle: true,
      builder: (ctx) => SafeArea(child: ListView(shrinkWrap: true, children: [
        const ListTile(title: Text('Aiemmat ostoslistat')),
        for (final row in db.all)
          ListTile(
            leading: Icon(row['id'] == id ? Icons.check_circle : Icons.list_alt),
            title: Text(row['title']),
            subtitle: Text(DateTime.fromMicrosecondsSinceEpoch(row['updated']).toString().substring(0,16)),
            onTap: () => Navigator.pop(ctx, row['id']),
          ),
      ])),
    );
    if (next != null && mounted) setState(() => load(next));
  }

  Future<void> settings() async {
    await showDialog<void>(context: context, builder: (ctx) => StatefulBuilder(
      builder: (_, update) => AlertDialog(
        title: const Text('Asetukset'),
        scrollable: true,
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          SwitchListTile(
            title: const Text('Näytä pakkaustiedot'), value: showPacks,
            onChanged: (on) {
              db.setSetting('packs', on ? '1' : '0');
              update(() {});
            },
          ),
          if (Platform.isWindows || Platform.isAndroid)
            ListTile(
              leading: const Icon(Icons.save_alt),
              title: const Text('Varmuuskopiointi'),
              onTap: () async {
                final result = await showDialog<String>(
                  context: ctx, barrierDismissible: false,
                  builder: (_) => BackupDialog(db),
                );
                if (result != null && ctx.mounted && mounted) {
                  Navigator.pop(ctx);
                  setState(() => load(db.current));
                  message(result);
                }
              },
            ),
          const Text('Omat tuotevalinnat'),
          if (db.preferences.isEmpty) const Text('Ei muistettuja valintoja'),
          for (final pair in db.preferences.entries)
            ListTile(
              title: Text(pair.key),
              subtitle: Text(db.catalogue.resolve(pair.value)?.name ?? 'Ei saatavilla – valitse uusi tuote'),
              onTap: () async {
                final current = db.preferred(pair.key);
                final choice = await chooseProduct(ctx, db.catalogue, term: pair.key,
                    current: current, preferred: current, editing: true);
                if (choice != null && ctx.mounted) {
                  update(() => db.rememberProduct(pair.key, choice.product.id));
                }
              },
              trailing: IconButton(tooltip: 'Unohda valinta', icon: const Icon(Icons.delete_outline),
                onPressed: () => update(() => db.forgetProduct(pair.key))),
            ),
          if (Platform.isWindows || Platform.isAndroid) ...[
            ListTile(
              title: const Text('Tuo tuoteluettelo (JSON)'),
              subtitle: Text('${db.catalogue.count} aktiivista tuotetta'),
              leading: const Icon(Icons.file_upload_outlined),
              onTap: () async {
                if (await pickCatalogue(ctx, db.catalogue) && ctx.mounted) {
                  Navigator.pop(ctx);
                  message('Tuoteluettelo päivitetty.');
                }
              },
            ),
            ListTile(
              title: Text(Platform.isAndroid ? 'Jaa tuoteluettelo' : 'Vie tuoteluettelo (JSON)'),
              subtitle: const Text('Kaikki tuotteet kuvineen. Ei henkilökohtaisia valintoja.'),
              leading: const Icon(Icons.ios_share),
              onTap: () async {
                String? result;
                try {
                  result = await exportCatalogue(db.catalogue);
                } on FormatException catch (error) {
                  result = error.message;
                } catch (_) {
                  result = 'Vienti epäonnistui. Valitse uusi nimi ja tarkista levytila.';
                }
                if (result != null && ctx.mounted) {
                  Navigator.pop(ctx);
                  message(result);
                }
              },
            ),
            const Text('Muistetut kirjoitusasut'),
            for (final pair in db.spellings.entries)
              ListTile(
                title: Text(pair.value),
                subtitle: Text(pair.key),
                trailing: IconButton(
                  tooltip: 'Unohda korjaus',
                  icon: const Icon(Icons.delete_outline),
                  onPressed: () => update(() => db.forget(pair.key)),
                ),
              ),
          ],
          const Text('Listat ja kuvat tallennetaan tälle laitteelle. Ostoslinkki sisältää valitut tuotteet ja määrät.'),
        ]),
        actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Sulje'))],
      ),
    ));
    if (mounted) setState(() {});
  }

  Future<void> attach(XFile file, int target) async {
    final bytes = await file.readAsBytes();
    final image = await decodeImageFromList(bytes);
    image.dispose();
    db.photo(target, bytes);
    if (mounted && target == id) {
      setState(() => photo = bytes);
      if (Platform.isWindows) await reviewPhoto();
    }
  }

  Future<void> reviewPhoto() async {
    final target = id;
    final bytes = photo!;
    final templates = db.templates.values.toList();
    final results = recognize(bytes, db.spellings, db.preferred, templates);
    final result = await showDialog<Reviewed>(
      context: context,
      barrierDismissible: false,
      builder: (_) => Review(templates: templates, preferred: db.preferred, catalogue: db.catalogue, photo: bytes, results: results),
    );
    if (!mounted || id != target || result == null) return;
    final updated = [...items];
    for (final row in result.entries) {
      final i = updated.indexWhere((e) => row.id != null && e.id == row.id);
      if (i < 0) {
        updated.add(row);
      } else {
        final n = updated[i].count + row.count;
        if (n > 999) {
          message('Liian suuri yhteismäärä. Tuotteita ei lisätty.');
          return;
        }
        updated[i] = Entry(row.name, n, row.id);
      }
    }
    final copies = [...groups, ...result.groups];
    if (checkoutItems(updated, copies).any((e) => e.count > 999)) {
      message('Yhdistetty määrä ylittää 999 kappaletta. Mitään ei lisätty.');
      return;
    }
    try {
      db.saveReview(id, title, updated, result.corrections, result.choices, copies);
      setState(() {
        items = updated;
        groups = copies;
      });
    } catch (_) {
      message('Listan ja korjausten tallennus epäonnistui.');
    }
  }

  Future<void> recover() async {
    final target = id;
    try {
      final result = await ImagePicker().retrieveLostData();
      final file = result.files?.firstOrNull;
      if (file != null) await attach(file, target);
    } catch (_) {
      message('Kuvan palautus epäonnistui.');
    }
  }

  Future<void> pick(ImageSource source) async {
    final target = id;
    try {
      final file = await ImagePicker().pickImage(source: source, maxWidth: 3000);
      if (file != null) await attach(file, target);
    } catch (_) {
      message('Kuvan avaaminen epäonnistui. Kokeile JPG- tai PNG-kuvaa.');
    }
  }

  void viewPhoto() {
    showDialog<void>(context: context, builder: (ctx) => Dialog.fullscreen(
      child: Stack(fit: StackFit.expand, children: [
        InteractiveViewer(maxScale: 8, child: Image.memory(photo!, fit: BoxFit.contain)),
        Positioned(top: 14, right: 14, child: IconButton.filled(
          tooltip: 'Sulje', onPressed: () => Navigator.pop(ctx), icon: const Icon(Icons.close),
        )),
      ]),
    ));
  }

  Future<void> review() async {
    final combined = checkoutItems(items, groups);
    if (combined.any((e) => e.count > 999)) {
      message('Yhdistetty tuotemäärä ylittää 999 kappaletta. Pienennä määriä.');
      return;
    }
    final matched = combined.where((e) => db.catalogue.resolve(e.id) != null).toList();
    final missing = combined.where((e) => db.catalogue.resolve(e.id) == null).toList();
    final url = matched.isEmpty ? null : shoppingLink(matched, db.catalogue);
    final open = await showDialog<bool>(context: context, builder: (ctx) => AlertDialog(
      title: const Text('Tarkista ostoslista'),
      scrollable: true,
      content: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        for (final e in matched) Text('${e.count} × ${db.catalogue.resolve(e.id)!.name} · ${db.catalogue.resolve(e.id)!.pack}'),
        if (matched.any((e) => e.id == products[1].id || e.id == '100000779'))
          const Padding(padding: EdgeInsets.only(top: 12), child: Text('Banaanit siirtyvät kappaleina. Tarkista paino ostoskorissa.')),
        if (missing.isNotEmpty) ...[
          const SizedBox(height: 16),
          const Text('Eivät siirry linkillä', style: TextStyle(fontWeight: FontWeight.bold, color: Color(0xff994019))),
          for (final e in missing) Text('${e.count} × ${e.name}'),
          const Text('Lisää nämä itse S-kaupoissa.'),
        ],
        const SizedBox(height: 16),
        Text(url == null ? 'Valitse ensin tuote valikoimasta.' : 'Tarkista saatavuus ja lisää tuotteet itse ostoskoriin S-kaupoissa.'),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Takaisin')),
        if (url != null) ...[
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Kopioi linkki')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Avaa S-kaupat')),
        ],
      ],
    ));
    if (url == null || open == null) return;
    try {
      if (!open) {
        await Clipboard.setData(ClipboardData(text: url.toString()));
        message('Linkki kopioitu');
      } else if (!await launchUrl(url, mode: LaunchMode.externalApplication)) {
        message('Avaaminen epäonnistui. Kopioi linkki selaimeen.');
      }
    } catch (_) {
      message('Toiminto epäonnistui. Yritä uudelleen.');
    }
  }

  Widget section(String text) => Padding(
    padding: const EdgeInsets.only(top: 18, bottom: 10),
    child: Text(text, style: const TextStyle(fontSize: 17, color: pine, fontWeight: FontWeight.w700)),
  );

  Widget tools() => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
    section('Käsinkirjoitettu lista'),
    if (photo != null)
      InkWell(onTap: viewPhoto, child: ClipRRect(
        borderRadius: BorderRadius.circular(14),
        child: Image.memory(photo!, height: 175, fit: BoxFit.cover),
      )),
    Wrap(spacing: 6, children: [
      TextButton.icon(onPressed: () => pick(ImageSource.gallery),
        icon: const Icon(Icons.photo_outlined), label: Text(photo == null ? 'Valitse kuva' : 'Vaihda kuva')),
      if (Platform.isAndroid) TextButton.icon(onPressed: () => pick(ImageSource.camera),
        icon: const Icon(Icons.camera_alt_outlined), label: const Text('Ota kuva')),
      if (photo != null) IconButton(tooltip: 'Poista kuva', icon: const Icon(Icons.delete_outline),
        onPressed: () {
          db.photo(id, null);
          setState(() => photo = null);
        }),
    ]),
    if (Platform.isWindows && photo != null)
      OutlinedButton(onPressed: reviewPhoto, child: const Text('Tunnista tuotteet'))
    else
      Text(Platform.isWindows ? 'Valitse kuva tunnistusta varten.' : 'Lisää tuotteet käsin.'),
    section('S-kauppojen valikoima'),
    const Text('Valitse tuote linkkiä varten. Uusi painallus kasvattaa määrää.'),
    const SizedBox(height: 8),
    OutlinedButton(onPressed: () async {
      final target = id;
      final product = await chooseProduct(context, db.catalogue);
      if (mounted && target == id && product != null) {
        add(Entry(product.rememberTerm ?? product.product.name, product.count, product.product.id),
            product.rememberTerm);
      }
    }, child: const Text('Selaa tuoteluetteloa')),
    for (final p in db.catalogue.page(0, 5)) Card(
      margin: const EdgeInsets.symmetric(vertical: 3), elevation: 0, color: Colors.white,
      child: ListTile(
        leading: ProductImage(db.catalogue, p),
        title: Text(p.name), subtitle: Text(p.pack), trailing: const Icon(Icons.add_circle_outline, color: pine),
        onTap: () => add(Entry.product(p)),
      ),
    ),
  ]);

  void submit(String value) {
    final text = value.trim();
    if (text.isEmpty) return;
    add(Entry(text, 1, db.preferred(text)?.id));
    input.clear();
  }

  Future<void> replaceProduct(int i) async {
    final target = id;
    final old = items[i];
    final choice = await chooseProduct(context, db.catalogue,
        term: old.name, preferred: db.preferred(old.name), current: db.catalogue.resolve(old.id), count: old.count);
    if (!mounted || target != id || choice == null || i >= items.length || items[i] != old) return;
    final next = [...items]..removeAt(i);
    final index = next.indexWhere((e) => e.id == choice.product.id);
    if (index < 0) {
      next.insert(i, Entry(old.name, choice.count, choice.product.id));
    } else {
      final total = next[index].count + choice.count;
      if (total > 999) {
        message('Yhteismäärä ylittää 999 kappaletta.');
        return;
      }
      next[index] = Entry(next[index].name, total, choice.product.id);
    }
    save(next, null, {
      if (choice.rememberTerm != null) choice.rememberTerm!: choice.product.id,
    });
  }

  Widget line(int i) {
    final entry = items[i];
    final p = db.catalogue.resolve(entry.id);
    return Container(
      key: ValueKey('row-$i'),
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.fromLTRB(14, 8, 4, 8),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
      child: Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, children: [
        InkWell(key: ValueKey('change-$i'), onTap: () => replaceProduct(i),
          child: SizedBox(width: 190, child: Row(children: [
            if (p != null) ...[ProductImage(db.catalogue, p), const SizedBox(width: 6)],
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(p?.name ?? entry.name, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16)),
          if (p == null) const Text('Vain omalla listalla', style: TextStyle(color: Color(0xff994019)))
          else if (showPacks) Text(p.pack, style: const TextStyle(color: pine)),
          if (p != null && db.preferred(entry.name)?.id == p.id)
            Text('★ ${entry.name}', style: const TextStyle(color: pine)),
          const Text('Valitse tuote ›', style: TextStyle(color: pine, fontSize: 12)),
        ])),
          ]))),
        Row(mainAxisSize: MainAxisSize.min, children: [
          if (p == null) IconButton(tooltip: 'Muokkaa tuotetta', icon: const Icon(Icons.edit_outlined), onPressed: () async {
            final name = await ask('Muokkaa tuotetta', entry.name);
            if (name != null && mounted) save([...items]..[i] = Entry(name, entry.count, db.preferred(name)?.id));
          }),
          IconButton(tooltip: 'Vähennä', onPressed: entry.count == 1 ? null : () => quantity(i, entry.count - 1), icon: const Icon(Icons.remove)),
          Text('${entry.count} kpl'),
          IconButton(tooltip: 'Lisää yksi', onPressed: entry.count >= 999 ? null : () => quantity(i, entry.count + 1), icon: const Icon(Icons.add)),
          IconButton(tooltip: 'Poista tuote', onPressed: () => save([...items]..removeAt(i)), icon: const Icon(Icons.close)),
        ]),
      ]),
    );
  }

  void saveGroups(List<ShoppingGroup> next) {
    try {
      db.saveGroups(id, next);
      setState(() => groups = next);
    } catch (_) {
      message('Ryhmien tallennus epäonnistui.');
    }
  }

  Future<void> openGroups() async {
    final target = id;
    final group = await groupLibrary(context, db);
    if (mounted && target == id && group != null) saveGroups([...groups, group]);
  }

  Widget groupCard(int i) {
    final group = groups[i];
    void multiply(int n) => saveGroups([...groups]..[i] = group.multiply(n));
    return Card(child: ExpansionTile(
      initiallyExpanded: true,
      title: Text('${group.icon}  ${group.name}'),
      subtitle: Wrap(crossAxisAlignment: WrapCrossAlignment.center, children: [
        IconButton(tooltip: 'Vähennä ryhmiä', icon: const Icon(Icons.remove),
          onPressed: group.batches == 1 ? null : () => multiply(group.batches - 1)),
        Text('${group.batches} ×'),
        IconButton(tooltip: 'Lisää ryhmiä', icon: const Icon(Icons.add),
          onPressed: group.parts.any((e) => (group.batches + 1) * e.count > 999)
              ? null : () => multiply(group.batches + 1)),
        IconButton(tooltip: 'Muokkaa listan ryhmää', icon: const Icon(Icons.edit_outlined),
          onPressed: () async {
            final target = id;
            final changed = await editGroup(context, db, initial: group, copy: true);
            if (mounted && target == id && changed != null) saveGroups([...groups]..[i] = changed);
          }),
        IconButton(tooltip: 'Poista ryhmä listalta', icon: const Icon(Icons.close),
          onPressed: () => saveGroups([...groups]..removeAt(i))),
      ]),
      children: [
        for (final entry in group.totals)
          ListTile(dense: true, title: Text(db.catalogue.resolve(entry.id)?.name ?? entry.name),
            subtitle: Text(db.catalogue.resolve(entry.id)?.pack ?? 'Vain omalla listalla'),
            trailing: Text('${entry.count} kpl')),
      ],
    ));
  }

  Widget editor() => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
    section('Tuotteet (${checkoutItems(items, groups).length})'),
    TextField(
      controller: input, onSubmitted: submit, maxLength: 80,
      decoration: InputDecoration(
        labelText: 'Oma tuote', counterText: '', filled: true, fillColor: Colors.white,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
        suffixIcon: IconButton(tooltip: 'Lisää oma tuote', onPressed: () => submit(input.text), icon: const Icon(Icons.add)),
      ),
    ),
    const Padding(padding: EdgeInsets.symmetric(vertical: 10), child: Text('Omat tuotteet eivät siirry S-kauppoihin.')),
    OutlinedButton.icon(onPressed: openGroups, icon: const Icon(Icons.restaurant_menu),
      label: const Text('Omat ryhmät')),
    for (var i = 0; i < groups.length; i++) groupCard(i),
    for (var i = 0; i < items.length; i++) line(i),
    if (items.isEmpty && groups.isEmpty) OutlinedButton.icon(
      onPressed: () => save([for (final p in products) Entry.product(p, p.name == 'Tomaattimurska' ? 2 : 1)]),
      icon: const Icon(Icons.playlist_add), label: const Text('Lisää viisi esimerkkituotetta'),
    ),
  ]);

  @override
  Widget build(BuildContext context) {
    final wide = MediaQuery.sizeOf(context).width >= 840;
    return Scaffold(
      appBar: AppBar(
        leading: IconButton(tooltip: 'Aiemmat ostoslistat', onPressed: history, icon: const Icon(Icons.history)),
        title: const Text('Ostoslista'),
        actions: [
          IconButton(tooltip: 'Uusi ostoslista', onPressed: newList, icon: const Icon(Icons.add_circle_outline)),
          IconButton(tooltip: 'Asetukset', onPressed: settings, icon: const Icon(Icons.settings_outlined)),
        ],
      ),
      body: Align(alignment: Alignment.topCenter, child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 1050),
        child: ListView(key: ValueKey(id), padding: const EdgeInsets.fromLTRB(18, 12, 18, 28), children: [
          Container(padding: const EdgeInsets.all(20), decoration: BoxDecoration(color: pine, borderRadius: BorderRadius.circular(22)),
            child: Row(children: [
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('OMA LISTA', style: TextStyle(color: Color(0xffc7efae), letterSpacing: 2, fontWeight: FontWeight.bold)),
                Text(title, style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700, color: Colors.white)),
              ])),
              IconButton(tooltip: 'Nimeä lista', color: Colors.white, icon: const Icon(Icons.edit_outlined), onPressed: () async {
                final name = await ask('Nimeä lista', title);
                if (name != null && mounted) save(items, name);
              }),
            ]),
          ),
          if (wide) Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(flex: 3, child: editor()), const SizedBox(width: 24), Expanded(flex: 2, child: tools()),
          ]) else ...[editor(), tools()],
        ]),
      )),
      bottomNavigationBar: SafeArea(child: Padding(padding: const EdgeInsets.all(12),
        child: Center(heightFactor: 1, child: FilledButton.icon(
          style: FilledButton.styleFrom(minimumSize: const Size(260, 50)),
          onPressed: items.isEmpty && groups.isEmpty ? null : review, icon: const Icon(Icons.shopping_basket_outlined),
          label: const Text('Siirry S-kauppaan'),
        )),
      )),
    );
  }
}
