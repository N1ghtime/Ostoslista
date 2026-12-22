import 'dart:io';
import 'package:file_selector_platform_interface/file_selector_platform_interface.dart';
import 'package:material_ui/material_ui.dart';
import 'backup.dart';
import 'lists.dart';

Future<File?> _destination() async {
  final stamp = DateTime.now().toIso8601String().substring(0, 19).replaceAll(':', '-');
  final location = await FileSelectorPlatform.instance.getSaveLocation(
    acceptedTypeGroups: [const XTypeGroup(label: 'Ostoslista', extensions: ['ostoslista'])],
    options: SaveDialogOptions(suggestedName: 'Ostoslista-$stamp.ostoslista'),
  );
  if (location == null) return null;
  final path = location.path;
  return File(path.toLowerCase().endsWith('.ostoslista') ? path : '$path.ostoslista');
}

class BackupDialog extends StatefulWidget {
  const BackupDialog(this.lists, {super.key});
  final Lists lists;

  @override
  State<BackupDialog> createState() => _BackupDialogState();
}

class _BackupDialogState extends State<BackupDialog> {
  bool history = false;
  bool photos = false;
  bool busy = false;
  String? status;

  Future<void> save() async {
    if (busy) return;
    setState(() {
      busy = true;
      status = null;
    });
    String? message;
    try {
      final file = await _destination();
      if (file == null || !mounted) return;
      await exportBackup(widget.lists, file, BackupOptions(history: history, photos: photos));
      message = 'Varmuuskopio tallennettu ja tarkistettu.\n${file.path}';
    } on BackupExists {
      message = 'Tiedosto on jo olemassa. Valitse uusi nimi.';
    } catch (_) {
      message = 'Vienti epäonnistui. Tarkista levytila ja kirjoitusoikeudet.';
    } finally {
      if (mounted) {
        setState(() {
          busy = false;
          status = message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final db = widget.lists;
    final photoCount = db.db.select('SELECT count(*) AS n FROM lists WHERE photo IS NOT NULL').single['n'];
    return PopScope(canPop: !busy, child: AlertDialog(
      title: const Text('Varmuuskopiointi'),
      scrollable: true,
      content: SizedBox(width: 440, child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min, children: [
          const Text('Asetukset ja omat tiedot sisältyvät aina.'),
          const SizedBox(height: 8),
          Text('Ryhmäpohjat (${db.templates.length}) · Tuotevalinnat (${db.preferences.length}) · '
              'Kirjoitusasut (${db.spellings.length})'),
          CheckboxListTile(
            key: const Key('backup-history'), value: history,
            title: Text('Ostoslistat (${db.all.length})'),
            subtitle: const Text('Nykyinen lista ja aiemmat listat ryhmineen'),
            onChanged: busy ? null : (v) => setState(() { history = v!; status = null; }),
          ),
          CheckboxListTile(
            key: const Key('backup-photos'), value: photos,
            title: Text('Valokuvat ($photoCount)'),
            subtitle: const Text('Alkuperäiset kuvat voivat sisältää sijaintitietoja.'),
            onChanged: busy ? null : (v) => setState(() { photos = v!; status = null; }),
          ),
          const Text('Tiedostoa ei salata. Säilytä se turvallisessa paikassa. '
              'Tuoteluettelo ei sisälly varmuuskopioon.'),
          if (busy) const LinearProgressIndicator(),
          if (status != null) SelectableText(status!),
        ],
      )),
      actions: [
        TextButton(onPressed: busy ? null : () => Navigator.pop(context), child: const Text('Sulje')),
        FilledButton(onPressed: busy ? null : save, child: const Text('Vie tiedot')),
      ],
    ));
  }
}
