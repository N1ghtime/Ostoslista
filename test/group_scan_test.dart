import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/lists.dart';
import 'package:ostoslista/review.dart';

void main() {
  final meal = ShoppingGroup('🍝', 'Makaronilaatikko', [Entry.product(products.last, 2)]);
  test('matches a complete group name, normalized or corrected, with quantities', () {
    final row = Suggestion('2x MAKARONI-LAATIKKO', 'Makaronilaatikko', '1', false)
      ..matchGroups([meal], []);
    expect(row.include, isTrue);
    expect(row.group, meal);
    expect(row.amount, '2');
    row.amount = '500';
    expect(row.valid, isFalse);
    final corrected = Suggestion('lasagne 3', 'lasagne', '3', false)
      ..apply({'lasagne':'Makaronilaatikko'})
      ..matchGroups([meal], []);
    expect(corrected.group, meal);
    expect(corrected.amount, '3');
    final variant = Suggestion('makaroni laatko', 'typo', '2', false)
      ..matchGroups([meal], ['Makaronilaatikko 2x']);
    expect(variant.group, meal);
  });

  test('near names, duplicate templates and product conflicts need review', () {
    final near = Suggestion('makaronilaatiko', 'makaronilaatiko', '1', false)
      ..matchGroups([meal], []);
    expect(near.candidates, [meal]);
    expect(near.group, isNull);
    expect(near.include, isFalse);
    final row = Suggestion(meal.name, meal.name, '1', true)
      ..matchGroups([meal, meal.multiply(1)], []);
    expect(row.candidates, hasLength(2));
    expect(row.group, isNull);
    expect(row.include, isFalse);
    final conflict = Suggestion(meal.name, meal.name, '1', true)
      ..product = products.first
      ..matchGroups([meal], []);
    expect(conflict.group, isNull);
    expect(conflict.include, isFalse);
    expect(conflict.product, products.first);
  });
}
