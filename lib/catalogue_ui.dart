import 'package:file_selector_platform_interface/file_selector_platform_interface.dart';
import 'package:material_ui/material_ui.dart';
import 'catalogue.dart';

Future<Product?> chooseProduct(BuildContext context, Catalogue catalogue) {
  var offset = 0;
  const size = 20;
  return showDialog<Product>(context: context, builder: (ctx) => StatefulBuilder(
    builder: (_, update) {
      final rows = catalogue.page(offset, size + 1);
      return AlertDialog(
        title: const Text('Valitse kauppatuote'),
        content: SizedBox(width: 440, height: 360, child: rows.isEmpty
            ? const Text('Ei kappaletuotteita.')
            : ListView(key: ValueKey(offset), children: [
                for (final p in rows.take(size))
                  ListTile(title: Text(p.name), subtitle: Text(p.pack),
                    onTap: () => Navigator.pop(ctx, p)),
              ])),
        actions: [
          IconButton(tooltip: 'Edellinen', icon: const Icon(Icons.chevron_left),
            onPressed: offset == 0 ? null : () => update(() => offset -= size)),
          Text('${1 + offset ~/ size}'),
          IconButton(tooltip: 'Seuraava', icon: const Icon(Icons.chevron_right),
            onPressed: rows.length <= size ? null : () => update(() => offset += size)),
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Sulje')),
        ],
      );
    },
  ));
}

Future<bool> confirmImport(BuildContext context, Catalogue catalogue, String text) async {
  final batch = ImportBatch.parse(text);
  final updates = catalogue.existing(batch);
  final approved = await showDialog<bool>(context: context, builder: (ctx) => AlertDialog(
    title: const Text('Tuo tuoteluettelo'),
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

Future<bool> pickCatalogue(BuildContext context, Catalogue catalogue) async {
  try {
    final file = await FileSelectorPlatform.instance.openFile(
      acceptedTypeGroups: [const XTypeGroup(label: 'JSON', extensions: ['json'])]);
    if (file == null) return false;
    if (await file.length() > 32 * 1024 * 1024) {
      throw const FormatException('Tiedosto on yli 32 Mt.');
    }
    final text = await file.readAsString();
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
