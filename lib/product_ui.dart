import 'package:material_ui/material_ui.dart';
import 'catalogue.dart';

String euro(int cents) => '${(cents/100).toStringAsFixed(2).replaceAll('.', ',')} €';
String number(num n) => n.toStringAsFixed(2).replaceFirst(RegExp(r'\.?0+$'), '').replaceAll('.', ',');
String country(String id) =>
    '${String.fromCharCodes(id.codeUnits.map((n) => 0x1f1e6+n-65))} ${countries[id] ?? id}';

String originLabel(Data m) {
  final list = (m['origins'] as List? ?? []).cast<String>();
  final labels = list.map(country).join(', ');
  if (m['variable'] == true) return labels.isEmpty ? 'Vaihtelee' : 'Vaihtelee · $labels';
  return list.isEmpty ? 'Alkuperä tuntematon' : labels;
}

String unitPrice(Data m, Data price) {
  if (price['unitCents'] != null) return "${euro(price['unitCents'])}/${price['basis']}";
  if (m['net'] == null) return 'Vertailuhinta puuttuu';
  return "${euro((price['cents'] * 1000 / m['net']).round())}/${m['measure']=='g'?'kg':'l'}";
}

const nutritionNames = {
  'kcal':'Energia (kcal)','kJ':'Energia (kJ)','protein':'Proteiini','carbohydrate':'Hiilihydraatit',
  'sugars':'Sokerit','fat':'Rasva','saturates':'Tyydyttyneet rasvat','fibre':'Kuitu','salt':'Suola',
};

class Facts extends StatelessWidget {
  const Facts(this.catalogue,this.product,{super.key,this.full=false});
  final Catalogue catalogue;
  final Product product;
  final bool full;

  @override
  Widget build(BuildContext context) {
    final m = catalogue.info(product.id);
    final store = catalogue.store;
    final p = catalogue.price(product.id,store);
    final Data? n = m['nutrition'];
    final offer = currentSale(p,DateTime.now());
    final labels = [
      originLabel(m),
      if (m['organic']==true) 'Luomu',
      for(final String c in m['claims'] ?? []) full ? '$c · ${claims[c]}' : c,
    ];
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (full || m.isNotEmpty) Text(labels.join('  ·  '), style: const TextStyle(fontSize:13)),
      if (p != null) ...[
        if (p['available']==false) const Text('Ei saatavilla'),
        if (offer) Text("Tarjous · ${p['terms']}",style: const TextStyle(
            color: Color(0xff923018),fontWeight: FontWeight.w700)),
        Text("${euro(p['cents'])}  ·  ${unitPrice(m,p)}",
            style: const TextStyle(fontWeight: FontWeight.w600)),
        Text("$store · ${(p['observed'] as String).substring(0,10)}", style: const TextStyle(fontSize:12)),
        if (full && p['terms'] != null)
          Text("Kampanja · ${p['from']} – ${p['until']} · ${p['terms']}"),
      ] else if (full || store != null) const Text('Hintatieto puuttuu'),
      if (full) ...[
        const Divider(),
        for (final k in ['manufactured','ingredientOrigins'])
          if (m[k]!=null) Text("${k=='manufactured'?'Valmistusmaa':'Ainesosien alkuperä'} · "
            "${(m[k] as List).cast<String>().map(country).join(', ')}"),
        if (m['declarationSource']!=null) Text("Lähde · ${m['declarationSource']}"),
        const Text('Tarkista aina pakkauksen tiedot.'),
        if (n != null) ...[
          const Divider(),
          Text("100 ${n['basis']} · ${n['state']=='prepared'?'valmistettuna':'sellaisenaan'}",
            style: const TextStyle(fontWeight: FontWeight.bold)),
          for(final k in nutrients)
            Text("${nutritionNames[k]}  ${n[k]==null?'–':number(n[k])}${k.startsWith('k')?'':' g'}"),
        ] else if (m['food'] != false) const Text('Ravintoarvot puuttuvat.'),
        Text('SOK ${product.id}'),
      ],
    ]);
  }
}

class DetailsButton extends StatelessWidget {
  const DetailsButton(this.catalogue,this.product,{super.key});
  final Catalogue catalogue;
  final Product product;
  @override
  Widget build(BuildContext context) => IconButton(
    tooltip:'Tuotetiedot',icon:const Icon(Icons.info_outline),
    onPressed: () => showDialog<void>(context:context,builder:(ctx) => AlertDialog(
      scrollable:true,title:Text(product.name),
      content: Column(crossAxisAlignment:CrossAxisAlignment.start,children:[
        Text(product.pack),Facts(catalogue,product,full:true),
      ]),
      actions:[TextButton(onPressed:()=>Navigator.pop(ctx),child:const Text('Sulje'))],
    )));
}
