import 'package:material_ui/material_ui.dart';
import 'catalogue_ui.dart';
import 'lists.dart';
import 'product_ui.dart';

Future<ShoppingGroup?> editGroup(BuildContext context, Lists db,
    {ShoppingGroup? initial, bool copy = false}) =>
    showDialog<ShoppingGroup>(context: context, barrierDismissible: false,
      builder: (_) => _GroupEditor(db, initial, copy));

class _GroupEditor extends StatefulWidget {
  const _GroupEditor(this.db, this.initial, this.copy);
  final Lists db;
  final ShoppingGroup? initial;
  final bool copy;

  @override
  State<_GroupEditor> createState() => _GroupEditorState();
}

class _GroupEditorState extends State<_GroupEditor> {
  late final name = TextEditingController(text: widget.initial?.name);
  late String icon = widget.initial?.icon ?? '🍝';
  late final parts = <Entry>[...?widget.initial?.parts];
  int get batches => widget.initial?.batches ?? 1;
  String? error;

  @override
  void dispose() {
    name.dispose();
    super.dispose();
  }

  void put(Entry item, [int? index]) {
    final updated = [...parts];
    if (index != null) updated.removeAt(index);
    final existing = updated.indexWhere((e) => item.id != null && item.id == e.id);
    final count = item.count + (existing < 0 ? 0 : updated[existing].count);
    setState(() {
      if (existing >= 0 && updated[existing].used != null) {
        error = 'Muuta ainesosan määrää suoraan.';
        return;
      }
      if (count * batches > 999) {
        error = 'Tuotteen kokonaismäärä voi olla enintään 999.';
        return;
      }
      error = null;
      if (existing < 0) {
        updated.insert(index ?? updated.length, item);
      } else {
        updated[existing] = Entry(item.name, count, item.id);
      }
      parts..clear()..addAll(updated);
    });
  }

  Future<void> pick(int index) async {
    final old = parts[index];
    final choice = await chooseProduct(context, widget.db.catalogue,
      term: old.name, current: widget.db.catalogue.resolve(old.id),
      count: old.count, allowRemember: false);
    if (mounted && choice != null) {
      final m = widget.db.catalogue.info(choice.product.id);
      if (old.used != null && m['measure']==old.measure && m['food']!=false) {
        final num net = m['net'];
        final entry = Entry(choice.product.name,(old.used!/net).ceil(),choice.product.id,old.used,old.measure);
        if (parts.asMap().entries.any((p) => p.key!=index && p.value.id==entry.id) ||
            entry.count*batches>999) {
          setState(()=>error='Tarkista ainesosan määrä ja päällekkäiset tuotteet.');
          return;
        }
        setState(()=>parts[index]=entry);
      } else {
        put(Entry.product(choice.product, choice.count), index);
      }
    }
  }

  Future<void> browse() => addProducts(context, widget.db.catalogue, AddSession(() => parts, (next) {
    setState(() {
      parts..clear()..addAll(next);
      error = null;
    });
  }, multiplier: batches, category: true, preferred: widget.db.preferred));

  late int servings = widget.initial?.servings ?? 1;

  Future<void> changeUse(int index, Data m) async {
    final part = parts[index];
    final num net = m['net'];
    final unit = m['measure'];
    var text = part.used?.toString() ?? '';
    final amount = await showDialog<int>(context:context,builder:(ctx) => StatefulBuilder(
      builder:(_, update) {
        final n = int.tryParse(text);
        return AlertDialog(title: Text('Käytettävä määrä ($unit)'),scrollable:true,
          content: Column(mainAxisSize:MainAxisSize.min,children:[
            Text('Yksi pakkaus · $net $unit. Anna yhden ryhmän määrä.'),
            TextFormField(autofocus:true,keyboardType:TextInputType.number,
              key:const Key('use-amount'),initialValue:text,maxLength:9,
              onChanged:(s)=>update(()=>text=s.trim()),
              decoration:InputDecoration(suffixText:unit)),
            if (n!=null && n>0) Text('Ostettava ${(n*batches/net).ceil()} kpl ennen yhdistämistä'),
          ]),
          actions:[
            TextButton(onPressed:()=>Navigator.pop(ctx),child:const Text('Peruuta')),
            if (part.used!=null)
              TextButton(onPressed:()=>Navigator.pop(ctx,0),child:const Text('Käytä pakkauksia')),
            FilledButton(onPressed:n==null || n<1 || n>100000000 || (n/net).ceil()*batches>999 ?
              null : ()=>Navigator.pop(ctx,n),child:const Text('Tallenna määrä')),
          ]);
      }));
    if (amount==null || !mounted) return;
    setState(() {
      parts[index] = amount==0 ? Entry(part.name,part.count,part.id) :
        Entry(part.name,(amount/net).ceil(),part.id,amount,unit);
    });
  }

  Widget part(int i) {
    final e = parts[i];
    final product = widget.db.catalogue.resolve(e.id);
    final m = product==null ? <String,dynamic>{} : widget.db.catalogue.info(product.id);
    return Card(child: Padding(padding: const EdgeInsets.all(8), child: Wrap(
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        TextButton(onPressed: () => pick(i), child: SizedBox(width: 174, child: Column(
          crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(product?.name ?? e.name),
            Text(product?.pack ?? 'Korjaa tuotteen linkitys', style: const TextStyle(fontSize: 12)),
          ]))),
        if (m['net']!=null && m['food']!=false)
          TextButton(onPressed:()=>changeUse(i,m),child:Text(e.used==null?'Käytä osa':e.quantity(1))),
        if (e.used==null) ...[
        IconButton(tooltip: 'Vähennä ryhmän tuotetta', icon: const Icon(Icons.remove),
          onPressed: e.count == 1 ? null : () => put(Entry(e.name, e.count - 1, e.id), i)),
        Text('${e.count} kpl'),
        IconButton(tooltip: 'Lisää ryhmän tuotetta', icon: const Icon(Icons.add),
          onPressed: (e.count + 1) * batches > 999 ? null : () => put(Entry(e.name, e.count + 1, e.id), i)),
        ],
        IconButton(tooltip: 'Poista ryhmästä', icon: const Icon(Icons.close),
          onPressed: () => setState(() { parts.removeAt(i); error = null; })),
        if (batches > 1) Text('Yhteensä ${e.quantity(batches)}'),
      ],
    )));
  }

  @override
  Widget build(BuildContext context) => Dialog.fullscreen(child: Scaffold(
    appBar: AppBar(leading: const CloseButton(), title: Text(widget.copy
        ? 'Muokkaa listan ryhmää' : widget.initial == null ? 'Luo ryhmä' : 'Muokkaa ryhmäpohjaa')),
    body: Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 620),
      child: ListView(padding: const EdgeInsets.all(16), children: [
        if (widget.copy) const Text('Muutokset koskevat vain tätä listaa.'),
        Wrap(children: [
          for (final symbol in ['🍝','🍲','🌮','🥛','🥗','🍎','👶','🧹','🏕️','🛒','🐾','⭐'])
            ChoiceChip(label: Text(symbol, style: const TextStyle(fontSize: 22)),
              selected: symbol == icon, onSelected: (_) => setState(() => icon = symbol)),
        ]),
        TextField(key: const Key('group-name'), controller: name, maxLength: 60,
          onChanged: (_) => setState(() {}),
          decoration: const InputDecoration(labelText: 'Ryhmän nimi')),
        Wrap(crossAxisAlignment:WrapCrossAlignment.center,children:[
          const Text('Annoksia / ryhmä'),
          IconButton(tooltip:'Vähennä annoksia',onPressed:servings<=1?null:()=>setState(()=>servings--),
            icon:const Icon(Icons.remove)),
          Text('$servings'),
          IconButton(tooltip:'Lisää annoksia',onPressed:servings>=999?null:()=>setState(()=>servings++),
            icon:const Icon(Icons.add)),
        ]),
        Text('Tuotteet / ryhmä · $batches ×', style: Theme.of(context).textTheme.titleMedium),
        Wrap(spacing: 8, children: [
          FilledButton.tonal(onPressed: browse, child: const Text('Lisää valikoimasta')),
        ]),
        if (parts.any((e) => !e.linked(widget.db.catalogue)))
          const Text('Valitse puuttuville tuotteille korvaaja ennen tallennusta.'),
        if (error != null) Text(error!),
        for (var i = 0; i < parts.length; i++) part(i),
        if (parts.isNotEmpty)
          MealSummary(ShoppingGroup(icon,'Arvio',parts,batches,servings),widget.db.catalogue),
      ]))),
    bottomNavigationBar: SafeArea(child: Padding(padding: const EdgeInsets.all(12),
      child: FilledButton(onPressed: name.text.trim().isEmpty || parts.isEmpty ||
          parts.any((e) => !e.linked(widget.db.catalogue)) ? null :
        () => Navigator.pop(context, ShoppingGroup(icon, name.text.trim(), parts, batches, servings)),
        child: Text(widget.copy ? 'Tallenna listalle' : 'Tallenna ryhmäpohja')))),
  ));
}


Future<ShoppingGroup?> groupLibrary(BuildContext context, Lists db) =>
    showDialog<ShoppingGroup>(context: context, builder: (ctx) => StatefulBuilder(
      builder: (_, update) {
        Future<void> edit([int? key, ShoppingGroup? group]) async {
          final result = await editGroup(ctx, db, initial: group);
          if (ctx.mounted && result != null) update(() => db.saveTemplate(result, key));
        }

        Future<void> remove(int key, ShoppingGroup group) async {
          final confirmed = await showDialog<bool>(context: ctx, builder: (dialog) =>
            AlertDialog(title: Text('Poista ryhmäpohja ${group.name}?'),
              content: const Text('Ostoslistojen ryhmät säilyvät.'),
              actions: [
                TextButton(onPressed: () => Navigator.pop(dialog), child: const Text('Peruuta')),
                FilledButton(onPressed: () => Navigator.pop(dialog, true), child: const Text('Poista')),
              ]));
          if (ctx.mounted && confirmed == true) update(() => db.deleteTemplate(key));
        }

        final templates = db.templates;
        return AlertDialog(
          title: const Text('Omat ryhmät'),
          content: SizedBox(width: 520, height: 350, child: templates.isEmpty
            ? const Center(child: Text('Luo ryhmä esimerkiksi aterialle tai kodin perustarvikkeille.'))
            : ListView(children: [
                for (final pair in templates.entries)
                  Card(child: Padding(padding: const EdgeInsets.all(10), child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('${pair.value.icon}  ${pair.value.name}', style: Theme.of(ctx).textTheme.titleMedium),
                      Text('${pair.value.parts.length} tuotetta'),
                      Wrap(children: [
                        if (pair.value.linked(db.catalogue))
                          FilledButton.tonal(onPressed: () => Navigator.pop(ctx, pair.value.multiply(1)),
                            child: const Text('Lisää listalle'))
                        else
                          TextButton(onPressed: () => edit(pair.key, pair.value), child: const Text('Korjaa tuotteet')),
                        IconButton(tooltip: 'Muokkaa ryhmäpohjaa', icon: const Icon(Icons.edit_outlined),
                          onPressed: () => edit(pair.key, pair.value)),
                        IconButton(tooltip: 'Poista ryhmäpohja', icon: const Icon(Icons.delete_outline),
                          onPressed: () => remove(pair.key, pair.value)),
                      ]),
                    ],
                  ))),
              ])),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Sulje')),
            FilledButton(onPressed: () => edit(), child: const Text('Luo ryhmä')),
          ],
        );
      },
    ));

class MealSummary extends StatelessWidget {
  const MealSummary(this.group,this.catalogue,{super.key});
  final ShoppingGroup group;
  final Catalogue catalogue;

  @override
  Widget build(BuildContext context) {
    final stats = Nutrition(group,catalogue);
    if (stats.foods==0) return const SizedBox.shrink();
    final servings = group.servings*group.batches;
    if (stats.values.isEmpty) {
      return const Padding(
      padding: EdgeInsets.all(8), child: Text('Ravintoarvio puuttuu. Tarkista tuotteiden tiedot.'));
    }
    return ExpansionTile(
      title: Text('Ravintoarvio · $servings annosta'),
      subtitle: const Text('Tunnetut määrät · yhteensä ja annosta kohti'),
      children: [
        for (final k in nutrients)
          ListTile(dense:true,
            title:Text('${nutritionNames[k]} · ${stats.coverage[k] ?? 0}/${stats.foods}'),
            subtitle:Text(stats.values[k]==null ? 'Ei tietoa' :
              "${number(stats.values[k]!)} / ${number(stats.values[k]!/servings)}${k.startsWith('k')?'':' g'}")),
        const Text('Osittainen arvio, jos kaikille aineksille ei ole vertailukelpoisia tietoja.'),
      ],
    );
  }
}
