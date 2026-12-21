import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'package:sqlite3/sqlite3.dart';

typedef Product = ({String name,String pack,String id});
const products=<Product>[
(name:'Kevytmaito',pack:'Xtra UHT · 1 l',id:'110880850'),
(name:'Banaani',pack:'Coop · kappaleittain',id:'110854467'),
(name:'Jauheliha',pack:'Kotimaista nauta 17 % · 400 g',id:'100717437'),
(name:'Tomaattimurska',pack:'Coop Polpa fine · 400 g',id:'111210842'),
(name:'Makaroni',pack:'Myllyn Paras · 400 g',id:'100000646'),
];

class Entry {
 final String name;
 final int count;
 final String? id;
 const Entry(this.name,this.count,[this.id]);
 factory Entry.product(Product p,[int count=1])=>Entry(p.name,count,p.id);
 Product? get product=>products.where((p)=>p.id==id).firstOrNull;
 Map<String,dynamic> toJson()=>{'name':name,'count':count,'id':id};
 factory Entry.fromJson(Map<String,dynamic> m)=>Entry(m['name'],m['count'],m['id']);
}

Uri shoppingLink(Iterable<Entry> items){
 final amounts=<String,int>{};
 for(final item in items){
 final p=item.product;
 if(p==null) continue;
 if(item.count<1) throw ArgumentError('Invalid quantity');
 amounts[p.id]=(amounts[p.id]??0)+item.count;
 }
 if(amounts.isEmpty) throw ArgumentError('No matched items');
 final data=amounts.entries.map((e)=>'id=${e.key}_${e.value}_KPL').join('&');
 final payload=base64Encode(ZLibEncoder(raw:true).convert(utf8.encode(data)));
 return Uri.parse('https://www.s-kaupat.fi/ostoskoriin/${Uri.encodeComponent(payload)}?title=Ostoslista');
}

class Lists {
 final Database db;
 Lists(String path):db=sqlite3.open(path){
 db.execute('CREATE TABLE IF NOT EXISTS lists(id INTEGER PRIMARY KEY, title TEXT NOT NULL, items TEXT NOT NULL, photo BLOB, updated INTEGER NOT NULL)');
 db.execute('CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)');
 db.execute('CREATE TABLE IF NOT EXISTS spellings(source TEXT PRIMARY KEY, replacement TEXT NOT NULL)');
 if(all.isEmpty) create('Ostoslista');
 }
 Map<String,String> get spellings => {
   for (final row in db.select('SELECT * FROM spellings ORDER BY source'))
     row['source'] as String: row['replacement'] as String,
 };

 void forget(String key) => db.execute('DELETE FROM spellings WHERE source=?', [key]);

 void saveReview(int id, String title, List<Entry> items, Map<String,String> changes) {
   db.execute('BEGIN');
   try {
     save(id, title, items);
     for (final change in changes.entries) {
       db.execute('INSERT OR REPLACE INTO spellings VALUES(?,?)', [change.key, change.value]);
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
 void close()=>db.close();
}
