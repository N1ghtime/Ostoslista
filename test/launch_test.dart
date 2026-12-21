import 'package:flutter_test/flutter_test.dart';
import 'package:ostoslista/main.dart';

void main() {
  testWidgets('shows the project name on launch', (tester) async {
    await tester.pumpWidget(const MainApp());
    expect(find.text('Ostoslista'), findsOneWidget);
  });
}
