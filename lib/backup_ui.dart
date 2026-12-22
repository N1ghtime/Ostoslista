import 'dart:io';
import 'package:file_selector_platform_interface/file_selector_platform_interface.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart' show MethodChannel;
import 'package:path_provider/path_provider.dart';
import 'restore.dart';
import 'backup.dart';
import 'lists.dart';

const _channel = MethodChannel('ostoslista/backups');

Future<File?> _destination() async {
  if (Platform.isAndroid) {
    final path = await _channel.invokeMethod<String>('directory');
    return File('$path/Ostoslista-${DateTime.now().microsecondsSinceEpoch}.ostoslista');
  }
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
  bool previewing = false;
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
      if (Platform.isAndroid) {
        await _channel.invokeMethod<void>('share', file.path);
        message = 'Jakoikkuna avattu.';
      } else {
        message = 'Varmuuskopio tallennettu ja tarkistettu.\n${file.path}';
      }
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

  Future<void> restore(bool automatic) async {
    setState(() { busy = true; status = null; });
    File? temporary;
    RestorePlan? plan;
    try {
      final recovery = Directory('${(await getApplicationSupportDirectory()).path}/recovery');
      File? file;
      if (automatic) {
        final files = await recovery.exists()
            ? recovery.listSync().whereType<File>().where((f) => f.path.endsWith('.ostoslista')).toList()
            : <File>[];
        files.sort((a,b) => b.path.compareTo(a.path));
        if (files.isEmpty) {
          status = 'Ei turvakopioita.';
          return;
        }
        if (!mounted) return;
        file = await showDialog<File>(context: context, builder: (ctx) => SimpleDialog(
          title: const Text('Valitse turvakopio'),
          children: [for (final f in files) SimpleDialogOption(
            onPressed: () => Navigator.pop(ctx, f), child: Text(f.lastModifiedSync().toString()),
          )],
        ));
      } else if (Platform.isAndroid) {
        final path = await _channel.invokeMethod<String>('pick');
        if (path != null) file = temporary = File(path);
      } else {
        final picked = await FileSelectorPlatform.instance.openFile(
          acceptedTypeGroups: [const XTypeGroup(label: 'Ostoslista', extensions: ['ostoslista'])],
        );
        if (picked != null) file = File(picked.path);
      }
      if (file == null) return;
      final data = await RestorePlan.read(file);
      plan = data;
      if (!mounted) return;
      setState(() => previewing = true);
      final choice = await preview(data);
      if (mounted) setState(() => previewing = false);
      if (choice == null || !mounted) return;
      final safety = await data.apply(widget.lists, replace: choice.replace,
          incoming: choice.incoming, recovery: recovery);
      if (mounted) {
        Navigator.pop(context, safety == null ? 'Tiedot yhdistetty.' : 'Tiedot tuotu. Turvakopio tallennettu.');
      }
    } on FormatException {
      status = 'Varmuuskopio on virheellinen, liian suuri tai versiota ei tueta.';
    } catch (_) {
      status = 'Tuonti epäonnistui. Tarkista tiedosto, turvakopio ja levytila.';
    } finally {
      if (mounted) setState(() => busy = false);
      try {
        await plan?.dispose();
      } on FileSystemException { /* System cache */ }
      try {
        await temporary?.delete();
      } on FileSystemException { /* System cache */ }
    }
  }

  Future<({bool replace, bool incoming})?> preview(RestorePlan data) {
    var replace = false;
    var incoming = false;
    final conflicts = data.conflicts(widget.lists);
    return showDialog<({bool replace, bool incoming})>(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, update) => AlertDialog(
        title: const Text('Tarkista tuonti'),
        scrollable: true,
        content: SizedBox(width: 440, child: Column(
          mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Ryhmäpohjat ${data.templates.length} · Tuotevalinnat ${data.preferences.length} · '
                'Kirjoitusasut ${data.spellings.length} · Listat ${data.lists.length} · Kuvat ${data.photos.length}'),
            SwitchListTile(title: const Text('Korvaa nykyiset tiedot'), value: replace,
              onChanged: (v) => update(() => replace = v)),
            Text(replace ? 'Nykyiset asetukset, ryhmäpohjat, tuotevalinnat ja kirjoitusasut poistetaan.'
                : 'Uudet tiedot lisätään.'),
            Text(data.history
                ? (replace ? 'Kaikki nykyiset listat ja niiden kuvat poistetaan, vaikka tiedostossa ei olisi kuvia.'
                    : 'Listat lisätään erillisinä kopioina myös toistuvassa tuonnissa.')
                : 'Nykyiset listat ja kuvat säilyvät. Tuodut kuvat saavat omat listat.'),
            if (conflicts.isNotEmpty) ...[
              Text('Päällekkäisyydet (${conflicts.length})'),
              ExpansionTile(title: const Text('Näytä tiedot'),
                children: [SelectableText(conflicts.join('\n'))]),
              if (!replace) SwitchListTile(
                title: Text(incoming ? 'Suosi tiedoston arvoja' : 'Säilytä paikalliset arvot'),
                value: incoming, onChanged: (v) => update(() => incoming = v)),
            ],
            if (replace || incoming)
              const Text('Ensin tallennetaan paikallinen salaamaton turvakopio kaikista tiedoista kuvineen.'),
          ],
        )),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Peruuta')),
          FilledButton(onPressed: () => Navigator.pop(ctx, (replace: replace, incoming: incoming && !replace)),
            child: Text(replace ? 'Korvaa' : 'Yhdistä')),
        ],
      )),
    );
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
          const Divider(),
          TextButton(onPressed: busy ? null : () => restore(false), child: const Text('Tuo tiedosto')),
          TextButton(onPressed: busy ? null : () => restore(true), child: const Text('Palauta turvakopio')),
          if (busy && !previewing) const LinearProgressIndicator(),
          if (status != null) SelectableText(status!),
        ],
      )),
      actions: [
        TextButton(onPressed: busy ? null : () => Navigator.pop(context), child: const Text('Sulje')),
        FilledButton(onPressed: busy ? null : save, child: Text(Platform.isAndroid ? 'Jaa tiedosto' : 'Vie tiedot')),
      ],
    ));
  }
}
