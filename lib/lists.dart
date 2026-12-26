import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:sqlite3/sqlite3.dart';

import 'package:path/path.dart' as paths;
import 'catalogue.dart';
export 'catalogue.dart';

class Entry {
 final String name;
 final int count;
 final String? id;
 final int? used;
 final String? measure;
 const Entry(this.name,this.count,[this.id,this.used,this.measure]);
 bool linked(Catalogue catalogue) {
   if (catalogue.resolve(id)==null) return false;
   if (used==null) return true;
   final m = catalogue.info(id!);
   return m['net']!=null && m['measure']==measure && m['food']!=false;
 }
 String quantity(int batches) => used==null ? '${count*batches} kpl' : '${used!*batches} $measure';
 factory Entry.product(Product p,[int count=1])=>Entry(p.name,count,p.id);
 Product? get product=>products.where((p)=>p.id==id).firstOrNull;
 Map<String,dynamic> toJson()=>{'name':name,'count':count,'id':id,'used':?used,'measure':?measure};
 factory Entry.fromJson(Map<String,dynamic> m)=>Entry(m['name'],m['count'],m['id'],m['used'],m['measure']);
}

Uri shoppingLink(Iterable<Entry> items, [Catalogue? catalogue]){
 final amounts=<String,int>{};
 for(final item in items){
 final p=catalogue == null ? item.product : catalogue.resolve(item.id);
 if(p==null) throw ArgumentError('Unresolved or unsupported product');
 if(item.count<1) throw ArgumentError('Invalid quantity');
 amounts[p.id]=(amounts[p.id]??0)+item.count;
 if(amounts[p.id]!>999) throw ArgumentError('Invalid total');
 }
 if(amounts.isEmpty) throw ArgumentError('No matched items');
 final data=amounts.entries.map((e)=>'id=${e.key}_${e.value}_KPL').join('&');
 final payload=base64Encode(ZLibEncoder(raw:true).convert(utf8.encode(data)));
 return Uri.parse('https://www.s-kaupat.fi/ostoskoriin/${Uri.encodeComponent(payload)}?title=Ostoslista');
}

class ShoppingGroup {
  final String icon;
  final String name;
  final List<Entry> parts;
  final int batches;
  final int servings;
  // Preserve the richer browser draft across backup exchange and multiplication.
  // Native ingredient edits construct a fresh group and invalidate this snapshot.
  final String? recipeSnapshot;

  ShoppingGroup(this.icon, this.name, Iterable<Entry> entries, [this.batches = 1, this.servings = 1, this.recipeSnapshot])
      : parts = List.unmodifiable(entries) {
    if (servings<1 || servings>999 || name.trim().isEmpty || parts.isEmpty || batches < 1 || batches > 999 ||
        parts.any((e) => e.count < 1 || e.count * batches > 999)) {
      throw ArgumentError('Invalid group');
    }
  }

  bool linked(Catalogue catalogue) => parts.every((e) => e.linked(catalogue));
  ShoppingGroup multiply(int n) => ShoppingGroup(icon, name, parts, n, servings, recipeSnapshot);
  List<Entry> get totals => [
    for (final e in parts) Entry(e.name, e.count * batches, e.id),
  ];
  Map<String, dynamic> toJson() => {
    'icon': icon, 'name': name, 'parts': parts, 'batches': batches, 'servings':servings, 'recipeV1':?recipeSnapshot,
  };
  factory ShoppingGroup.fromJson(Map<String, dynamic> data) => ShoppingGroup(
      data['icon'], data['name'],
      (data['parts'] as List).map((e) => Entry.fromJson(e)), data['batches'],data['servings'] ?? 1, data['recipeV1']);
}

class Nutrition {
  final values = <String,double>{};
  final coverage = <String,int>{};
  int foods = 0;
  Nutrition(ShoppingGroup group,Catalogue catalogue) {
    for(final e in group.parts) {
      final m = e.id == null ? <String,dynamic>{} : catalogue.info(e.id!);
      if (m['food']==false) continue;
      foods++;
      final Data? n = m['nutrition'];
      if (n==null || n['state']!='asSold' || n['basis']!=m['measure'] ||
          m['net']==null || !e.linked(catalogue)) {
        continue;
      }
      final num amount = e.used ?? (m['net'] * e.count);
      for (final k in nutrients) {
        final num? value = n[k];
        if (value==null) continue;
        values[k] = (values[k] ?? 0) + amount*group.batches*value/100;
        coverage[k] = (coverage[k] ?? 0)+1;
      }
    }
  }
}

// Pool recipe amounts before rounding. Explicit pack counts stay additive.
List<Entry> checkoutItems(List<Entry> items, List<ShoppingGroup> groups,[Catalogue? catalogue]) {
  final result = <Entry>[];
  final indices = <String,int>{};
  final amounts = <String,int>{};
  void add(Entry entry) {
    final key = entry.id;
    final index = indices[key];
    if (key == null || index == null) {
      if (key != null) indices[key] = result.length;
      result.add(entry);
    } else {
      final old = result[index];
      result[index] = Entry(old.name, old.count + entry.count, key);
    }
  }
  for(final e in items) {
    add(e);
  }
  for(final group in groups) {
    for (final e in group.parts) {
      if (e.used == null) {
        add(Entry(e.name,e.count * group.batches,e.id));
      } else if (catalogue == null || !e.linked(catalogue)) {
        add(Entry(e.name,e.count * group.batches));
      } else {
        amounts[e.id!] = (amounts[e.id!] ?? 0)+e.used!*group.batches;
      }
    }
  }
  for(final pair in amounts.entries) {
    final num net = catalogue!.info(pair.key)['net'];
    add(Entry.product(catalogue.resolve(pair.key)!, (pair.value/net).ceil()));
  }
  return result;
}

class Lists {
 final Database db;
 final Catalogue catalogue;
 Lists(String path):catalogue=Catalogue(path == ':memory:' ? path :
     paths.join(paths.dirname(path), 'catalogue.db')),db=sqlite3.open(path){
 db.execute('CREATE TABLE IF NOT EXISTS lists(id INTEGER PRIMARY KEY, title TEXT NOT NULL, items TEXT NOT NULL, photo BLOB, updated INTEGER NOT NULL)');
 db.execute('CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)');
 db.execute('CREATE TABLE IF NOT EXISTS spellings(source TEXT PRIMARY KEY, replacement TEXT NOT NULL)');
 db.execute('CREATE TABLE IF NOT EXISTS preferences(term TEXT PRIMARY KEY, sok_id TEXT NOT NULL)');
 db.execute('CREATE TABLE IF NOT EXISTS group_templates(id INTEGER PRIMARY KEY, body TEXT NOT NULL)');
 db.execute('CREATE TABLE IF NOT EXISTS list_groups(list_id INTEGER PRIMARY KEY REFERENCES lists(id) ON DELETE CASCADE, body TEXT NOT NULL)');
 catalogue.onStore = (value) => setSetting('store',value);
 refreshStore();
 if(all.isEmpty) create('Ostoslista');
 }
 void refreshStore() {
   final saved = getSetting('store');
   final stores = catalogue.stores;
   catalogue.store = stores.contains(saved) ? saved : stores.length == 1 ? stores.first : null;
 }

 Map<int,ShoppingGroup> get templates => {
   for (final row in db.select('SELECT * FROM group_templates ORDER BY id'))
     row['id'] as int: ShoppingGroup.fromJson(jsonDecode(row['body'])),
 };

 void saveTemplate(ShoppingGroup group, [int? key]) {
   final body = jsonEncode(group.multiply(1));
   if (key == null) {
     db.execute('INSERT INTO group_templates(body) VALUES(?)', [body]);
   } else {
     db.execute('UPDATE group_templates SET body=? WHERE id=?', [body,key]);
   }
 }

 void deleteTemplate(int key) => db.execute('DELETE FROM group_templates WHERE id=?', [key]);

 List<ShoppingGroup> groups(int id) {
   final row = db.select('SELECT body FROM list_groups WHERE list_id=?', [id]).firstOrNull;
   if (row == null) return [];
   return (jsonDecode(row['body']) as List).map((e) => ShoppingGroup.fromJson(e)).toList();
 }

 void saveGroups(int id, List<ShoppingGroup> groups) {
   db.execute('BEGIN');
   try {
     db.execute('INSERT OR REPLACE INTO list_groups VALUES(?,?)', [id,jsonEncode(groups)]);
     db.execute('UPDATE lists SET updated=? WHERE id=?', [now,id]);
     db.execute('COMMIT');
   } catch (_) {
     db.execute('ROLLBACK');
     rethrow;
   }
 }

 Map<String,String> get spellings => {
   for (final row in db.select('SELECT * FROM spellings ORDER BY source'))
     row['source'] as String: row['replacement'] as String,
 };

 void forget(String key) => db.execute('DELETE FROM spellings WHERE source=?', [key]);

 String _key(String term) => term.trim().toLowerCase().replaceAll(RegExp(r'\s+'), ' ');

 Map<String,String> get preferences => {
   for (final row in db.select('SELECT * FROM preferences ORDER BY term'))
     row['term'] as String: row['sok_id'] as String,
 };

 Product? preferred(String term) {
   final row = db.select('SELECT sok_id FROM preferences WHERE term=?', [_key(term)]).firstOrNull;
   return catalogue.resolve(row?['sok_id'] as String?);
 }

 void rememberProduct(String term, String productId) {
   final key = _key(term);
   if (key.isEmpty || catalogue.resolve(productId) == null) {
     throw ArgumentError('Invalid preference');
   }
   db.execute('INSERT OR REPLACE INTO preferences VALUES(?,?)', [key,productId]);
 }

 void forgetProduct(String term) =>
     db.execute('DELETE FROM preferences WHERE term=?', [_key(term)]);

 void saveReview(int id, String title, List<Entry> items, Map<String,String> changes,
     [Map<String,String> choices = const {}, List<ShoppingGroup>? copies]) {
   db.execute('BEGIN');
   try {
     save(id, title, items);
     if (copies != null) {
       db.execute('INSERT OR REPLACE INTO list_groups VALUES(?,?)', [id,jsonEncode(copies)]);
     }
     for (final change in changes.entries) {
       db.execute('INSERT OR REPLACE INTO spellings VALUES(?,?)', [change.key, change.value]);
     }
     for (final choice in choices.entries) {
       rememberProduct(choice.key, choice.value);
     }
     db.execute('COMMIT');
   } catch (_) {
     db.execute('ROLLBACK');
     rethrow;
   }
 }

 ResultSet get all=>db.select('SELECT id,title,updated FROM lists ORDER BY updated DESC,id DESC');
 String? getSetting(String key)=>db.select('SELECT value FROM settings WHERE key=?',[key]).firstOrNull?['value'];
 void setSetting(String key,String value)=>db.execute('INSERT OR REPLACE INTO settings VALUES(?,?)',[key,value]);
 int get current=>int.tryParse(getSetting('current')??'')??all.first['id'];
 void select(int id)=>setSetting('current',id.toString());
 int create(String title){
 db.execute('INSERT INTO lists(title,items,updated) VALUES(?,?,?)',[title,'[]',now]);
 final id=db.lastInsertRowId;
 select(id);
 return id;
 }
 int get now=>DateTime.now().microsecondsSinceEpoch;
 ({String title,List<Entry> items,Uint8List? photo}) read(int id){
 final row=db.select('SELECT * FROM lists WHERE id=?',[id]).single;
 return (title:row['title'] as String,items:(jsonDecode(row['items']) as List).map((e)=>Entry.fromJson(e)).toList(),photo:row['photo'] as Uint8List?);
 }
 void save(int id,String title,List<Entry> items)=>db.execute('UPDATE lists SET title=?,items=?,updated=? WHERE id=?',[title,jsonEncode(items),now,id]);
 void photo(int id,Uint8List? bytes)=>db.execute('UPDATE lists SET photo=?,updated=? WHERE id=?',[bytes,now,id]);
 void close(){ catalogue.close(); db.close(); }
}
